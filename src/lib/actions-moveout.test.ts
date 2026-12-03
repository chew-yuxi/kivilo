import { afterEach, describe, expect, it, vi } from 'vitest'

const inspectionFindUniqueMock = vi.fn()
const txInspectionFindFirstMock = vi.fn()
const txPropertyFindFirstMock = vi.fn()
const txInspectionCreateMock = vi.fn()
const createMoveOutRoomMock = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    inspection: {
      findUnique: (...args: unknown[]) => inspectionFindUniqueMock(...args),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: vi.fn(),
        $queryRaw: vi.fn(),
        inspection: {
          findFirst: (...args: unknown[]) => txInspectionFindFirstMock(...args),
          create: (...args: unknown[]) => txInspectionCreateMock(...args),
        },
        property: {
          findFirst: (...args: unknown[]) => txPropertyFindFirstMock(...args),
        },
      }),
    ),
  },
}))

vi.mock('@/lib/auth', () => ({
  requireAgent: vi.fn(async () => ({ id: 'agent-1', name: 'Agent', email: 'a@example.com' })),
  requireStakeholder: vi.fn(),
  authorizeInspection: vi.fn(),
  authorizeOwnSignature: vi.fn(),
  authorizeRoom: vi.fn(),
  inspectionScope: vi.fn(() => ({})),
  managedTenancies: vi.fn(() => ({})),
  standalonePropertyScope: vi.fn(() => ({})),
  tenancyScope: vi.fn(() => ({})),
}))

vi.mock('@/lib/plan', () => ({
  canRecordTenancyVideo: vi.fn(),
  assertCanAddProperty: vi.fn(async () => undefined),
}))

vi.mock('@/lib/move-out', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/move-out')>()
  return {
    ...actual,
    createMoveOutRoom: (...args: unknown[]) => createMoveOutRoomMock(...args),
  }
})

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn() }))

import { createInspection } from '@/lib/actions'

describe('createInspection moveOut on pre-lease properties', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  const baseInput = {
    clientId: '11111111-1111-4111-8111-111111111111',
    propertyId: 'prop-1',
    line1: '',
    unit: null,
    postalCode: '',
    propertyType: 'PRIVATE_NON_LANDED' as const,
    landlordName: 'Tan Wei Ming',
    landlordEmail: null,
    tenantName: 'Priya Raman',
    tenantEmail: null,
    startDate: '2025-01-01',
    endDate: '2026-12-31',
    monthlyRent: '',
    deposit: '',
    preservesBlankAmounts: true,
    moveOut: {
      issues: [],
      noIssues: true,
    },
  }

  it('allows moveOut walkthrough on a pre-lease propertyId with 0 tenancies', async () => {
    inspectionFindUniqueMock.mockResolvedValue(null)
    txInspectionFindFirstMock.mockResolvedValue(null)
    txPropertyFindFirstMock.mockResolvedValue({ agencyId: null, tenancies: [] })
    txInspectionCreateMock.mockResolvedValue({ id: 'insp-new', tenancyId: 'ten-new' })

    const id = await createInspection(baseInput)
    expect(id).toBe('insp-new')
    expect(txInspectionCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'CHECK_OUT',
          standaloneMoveOut: true,
          tenancy: {
            create: expect.objectContaining({
              property: { connect: { id: 'prop-1' } },
            }),
          },
        }),
      }),
    )
    expect(createMoveOutRoomMock).toHaveBeenCalledTimes(1)
  })

  it('refuses moveOut walkthrough on a propertyId that already has a tenancy', async () => {
    inspectionFindUniqueMock.mockResolvedValue(null)
    txInspectionFindFirstMock.mockResolvedValue(null)
    txPropertyFindFirstMock.mockResolvedValue({
      agencyId: null,
      tenancies: [{ agencyId: null, landlordId: 'll-1', landlord: { email: null } }],
    })

    await expect(createInspection(baseInput)).rejects.toThrow(
      'Select the tenancy for this check-out',
    )
    expect(txInspectionCreateMock).not.toHaveBeenCalled()
  })
})
