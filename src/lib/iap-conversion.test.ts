import { Environment } from '@apple/app-store-server-library'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRO_PRICE_SGD_PER_SEAT } from '@/lib/plan-limits'

const {
  mockAccountAcquisitionUpdateMany,
  mockAppleRead,
  mockPlayGetSubscription,
  mockPlayAcknowledge,
  mockDb,
  mockTx,
} = vi.hoisted(() => {
  const mockAccountAcquisitionUpdateMany = vi.fn(async () => ({ count: 1 }))
  const mockAppleRead = vi.fn()
  const mockPlayGetSubscription = vi.fn()
  const mockPlayAcknowledge = vi.fn(async () => undefined)

  const mockTx = {
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 0),
    appleBillingAccount: { findUniqueOrThrow: vi.fn() },
    applePurchase: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(),
      update: vi.fn(async () => ({})),
    },
    googlePlayBillingAccount: { findUniqueOrThrow: vi.fn() },
    googlePlayPurchase: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(),
      update: vi.fn(async () => ({})),
    },
    subscription: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async () => ({})),
    },
    stakeholder: { findUniqueOrThrow: vi.fn() },
    accountAcquisition: { updateMany: mockAccountAcquisitionUpdateMany },
    errorEvent: { createMany: vi.fn(async () => ({ count: 0 })) },
  }

  const mockDb = {
    appleBillingAccount: { findUnique: vi.fn() },
    googlePlayBillingAccount: { findUnique: vi.fn() },
    googlePlayPurchase: { update: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  }

  return {
    mockAccountAcquisitionUpdateMany,
    mockAppleRead,
    mockPlayGetSubscription,
    mockPlayAcknowledge,
    mockDb,
    mockTx,
  }
})

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/apple-store', () => ({
  appleBillingOpen: () => true,
  readAppleSubscription: mockAppleRead,
  verifyAppleTransaction: vi.fn(),
}))
vi.mock('@/lib/google-play', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/google-play')>()),
  googlePlay: () => ({
    getSubscription: mockPlayGetSubscription,
    acknowledgeSubscription: mockPlayAcknowledge,
    cancelSubscription: vi.fn(),
    revokeSubscription: vi.fn(),
  }),
  playBillingOpen: () => true,
}))
vi.mock('@/lib/plan', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/plan')>()),
  resolveBillingWorkspace: vi.fn(async (agent: { id: string }) => ({
    kind: 'stakeholder',
    id: agent.id,
    workspaceKey: `stakeholder:${agent.id}`,
    lockKey: `billing:stakeholder:${agent.id}`,
    where: { stakeholderId: agent.id },
    canManage: true,
    seatsNeeded: 1,
    teamName: null,
  })),
}))

import { reconcileApplePurchase } from '@/lib/apple-billing'
import { reconcilePlayPurchase } from '@/lib/play-billing'

const future = () => new Date(Date.now() + 30 * 86_400_000)

beforeEach(() => {
  vi.clearAllMocks()
  mockAccountAcquisitionUpdateMany.mockResolvedValue({ count: 1 })
  mockTx.applePurchase.findUnique.mockResolvedValue(null)
  mockTx.googlePlayPurchase.findUnique.mockResolvedValue(null)
  mockTx.subscription.findUnique.mockResolvedValue(null)
})

describe('native IAP AccountAcquisition conversion tracking', () => {
  it('stamps AccountAcquisition.firstPaidAt on live Production Apple purchases and skips Sandbox', async () => {
    const binding = {
      id: 'apple-acct-1',
      workspaceKey: 'stakeholder:agent-1',
      stakeholderId: 'agent-1',
      retirementStartedAt: null,
    }
    mockDb.appleBillingAccount.findUnique.mockResolvedValue(binding)
    mockTx.appleBillingAccount.findUniqueOrThrow.mockResolvedValue(binding)
    mockTx.stakeholder.findUniqueOrThrow.mockResolvedValue({ id: 'agent-1', teamId: null })
    mockTx.applePurchase.upsert.mockResolvedValue({
      id: 'ap-row-1',
      grantedAt: null,
      rejectedAt: null,
    })

    // Sandbox does not stamp AccountAcquisition.
    mockAppleRead.mockResolvedValue({
      product: { productId: 'kivilo_pro_monthly', seats: 1, kind: 'personal' },
      accountId: binding.id,
      originalTransactionId: 'orig-sandbox',
      transactionId: 'tx-sandbox',
      environment: Environment.SANDBOX,
      state: 'APPLE_ACTIVE',
      expiresAt: future(),
      autoRenewing: true,
    })
    await expect(reconcileApplePurchase('orig-sandbox', Environment.SANDBOX, 'agent-1')).resolves.toEqual({ verified: true })
    expect(mockAccountAcquisitionUpdateMany).not.toHaveBeenCalled()

    // Production stamps AccountAcquisition idempotently.
    mockAppleRead.mockResolvedValue({
      product: { productId: 'kivilo_pro_monthly', seats: 1, kind: 'personal' },
      accountId: binding.id,
      originalTransactionId: 'orig-prod',
      transactionId: 'tx-prod',
      environment: Environment.PRODUCTION,
      state: 'APPLE_ACTIVE',
      expiresAt: future(),
      autoRenewing: true,
    })
    await expect(reconcileApplePurchase('orig-prod', Environment.PRODUCTION, 'agent-1')).resolves.toEqual({ verified: true })
    expect(mockAccountAcquisitionUpdateMany).toHaveBeenCalledTimes(1)
    expect(mockAccountAcquisitionUpdateMany).toHaveBeenCalledWith({
      where: {
        stakeholderId: 'agent-1',
        OR: [{ firstPaidAt: null }, { firstPaidAt: { gt: expect.any(Date) } }],
        verifiedAt: { lte: expect.any(Date) },
      },
      data: {
        firstPaidAt: expect.any(Date),
        firstPaidInvoiceId: 'apple:orig-prod',
        firstPaidAmount: PRO_PRICE_SGD_PER_SEAT * 100,
        firstPaidCurrency: 'sgd',
      },
    })

    // Missing AccountAcquisition row (count: 0) never blocks verification.
    mockAccountAcquisitionUpdateMany.mockResolvedValueOnce({ count: 0 })
    await expect(reconcileApplePurchase('orig-prod', Environment.PRODUCTION, 'agent-1')).resolves.toEqual({ verified: true })
  })

  it('stamps AccountAcquisition.firstPaidAt on real Play purchases and skips test purchases', async () => {
    const binding = {
      id: 'play-acct-1',
      workspaceKey: 'stakeholder:agent-2',
      stakeholderId: 'agent-2',
      retirementStartedAt: null,
    }
    mockDb.googlePlayBillingAccount.findUnique.mockResolvedValue(binding)
    mockTx.googlePlayBillingAccount.findUniqueOrThrow.mockResolvedValue(binding)
    mockTx.stakeholder.findUniqueOrThrow.mockResolvedValue({ id: 'agent-2', teamId: null })
    mockTx.googlePlayPurchase.upsert.mockResolvedValue({
      id: 'gp-row-1',
      productId: 'kivilo_pro',
      state: 'SUBSCRIPTION_STATE_ACTIVE',
      grantedAt: null,
      rejectedAt: null,
      replacedById: null,
      acknowledged: false,
    })

    const baseResource = {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: binding.id },
      lineItems: [{
        productId: 'kivilo_pro',
        expiryTime: future().toISOString(),
        offerDetails: { basePlanId: 'monthly' },
        autoRenewingPlan: { autoRenewEnabled: true },
      }],
    }

    // Test purchase does not stamp AccountAcquisition.
    mockPlayGetSubscription.mockResolvedValue({ ...baseResource, testPurchase: {} })
    await expect(reconcilePlayPurchase('tok-test', 'agent-2')).resolves.toMatchObject({
      workspaceKey: 'stakeholder:agent-2',
    })
    expect(mockAccountAcquisitionUpdateMany).not.toHaveBeenCalled()

    // Real production Play purchase stamps AccountAcquisition idempotently.
    mockPlayGetSubscription.mockResolvedValue(baseResource)
    await expect(reconcilePlayPurchase('tok-prod', 'agent-2')).resolves.toMatchObject({
      workspaceKey: 'stakeholder:agent-2',
    })
    expect(mockAccountAcquisitionUpdateMany).toHaveBeenCalledTimes(1)
    expect(mockAccountAcquisitionUpdateMany).toHaveBeenCalledWith({
      where: {
        stakeholderId: 'agent-2',
        OR: [{ firstPaidAt: null }, { firstPaidAt: { gt: expect.any(Date) } }],
        verifiedAt: { lte: expect.any(Date) },
      },
      data: {
        firstPaidAt: expect.any(Date),
        firstPaidInvoiceId: 'google_play:gp-row-1',
        firstPaidAmount: PRO_PRICE_SGD_PER_SEAT * 100,
        firstPaidCurrency: 'sgd',
      },
    })

    // Missing AccountAcquisition row (count: 0) never blocks verification.
    mockAccountAcquisitionUpdateMany.mockResolvedValueOnce({ count: 0 })
    await expect(reconcilePlayPurchase('tok-prod', 'agent-2')).resolves.toMatchObject({
      workspaceKey: 'stakeholder:agent-2',
    })
  })
})
