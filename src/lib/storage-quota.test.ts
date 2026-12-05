import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  subscription: null as null | {
    status: string
    seats: number
    currentPeriodEnd: Date | null
    googlePlayPurchaseId: string | null
    applePurchaseId: string | null
  },
  captures: 0,
  documents: 0,
  floorPlans: 0,
  marketing: 0,
}))

vi.mock('@/lib/db', () => ({
  db: {
    subscription: { findUnique: vi.fn(async () => state.subscription) },
    capture: { aggregate: vi.fn(async () => ({ _sum: { sizeBytes: state.captures } })) },
    supportingDocumentFile: { aggregate: vi.fn(async () => ({ _sum: { byteSize: state.documents } })) },
    propertyFloorPlan: { aggregate: vi.fn(async () => ({ _sum: { byteSize: state.floorPlans } })) },
    marketingAsset: { aggregate: vi.fn(async () => ({ _sum: { sizeBytes: state.marketing } })) },
  },
}))

import { FREE_STORAGE_BYTES, PRO_STORAGE_BYTES_PER_SEAT } from '@/lib/plan-limits'
import { assertWithinStorageQuota, StorageQuotaError, workspaceStorageUsage } from '@/lib/storage-quota'

describe('workspace storage quota', () => {
  beforeEach(() => {
    state.subscription = null
    state.captures = 0
    state.documents = 0
    state.floorPlans = 0
    state.marketing = 0
  })

  it('aggregates all four media buckets against Free 1 GB and Pro 50 GB per seat limits', async () => {
    state.captures = 400 * 1024 * 1024
    state.documents = 200 * 1024 * 1024
    state.floorPlans = 100 * 1024 * 1024
    state.marketing = 350 * 1024 * 1024

    const free = await workspaceStorageUsage({ id: 'agent-1', teamId: null }, null)
    expect(free.plan).toBe('FREE')
    expect(free.limitBytes).toBe(FREE_STORAGE_BYTES)
    expect(free.usedBytes).toBe(1050 * 1024 * 1024)
    expect(free.remainingBytes).toBe(0)

    const storageError = await assertWithinStorageQuota({ id: 'agent-1', teamId: null }, null).catch((err) => err)
    expect(storageError).toBeInstanceOf(StorageQuotaError)
    expect((storageError as Error).message).toContain('50 GB per seat')

    state.subscription = {
      status: 'active',
      seats: 2,
      currentPeriodEnd: new Date('2099-01-01T00:00:00Z'),
      googlePlayPurchaseId: null,
      applePurchaseId: null,
    }
    const pro = await workspaceStorageUsage({ id: 'agent-1', teamId: null }, 'agency-1')
    expect(pro.plan).toBe('PRO')
    expect(pro.seats).toBe(2)
    expect(PRO_STORAGE_BYTES_PER_SEAT).toBe(50 * 1024 * 1024 * 1024)
    expect(pro.limitBytes).toBe(2 * PRO_STORAGE_BYTES_PER_SEAT)
    await expect(
      assertWithinStorageQuota({ id: 'agent-1', teamId: null }, 'agency-1'),
    ).resolves.toMatchObject({ plan: 'PRO', seats: 2 })
  })
})
