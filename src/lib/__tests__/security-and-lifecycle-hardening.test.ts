import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as errorsMod from '@/lib/errors'
import { redactSecrets } from '@/lib/errors'
import { pepEntries, type DilisenseCacheAdapter } from '@/lib/screening/dilisense'

const planMocks = vi.hoisted(() => ({
  agencyMembershipFindFirst: vi.fn(),
  agencyMembershipFindMany: vi.fn(),
  subscriptionFindUnique: vi.fn(),
  propertyCount: vi.fn(),
  propertyFindFirst: vi.fn(),
  executeRaw: vi.fn(),
}))

const mockPlanTx = {
  agencyMembership: {
    findFirst: (...args: unknown[]) => planMocks.agencyMembershipFindFirst(...args),
    findMany: (...args: unknown[]) => planMocks.agencyMembershipFindMany(...args),
  },
  subscription: {
    findUnique: (...args: unknown[]) => planMocks.subscriptionFindUnique(...args),
  },
  property: {
    count: (...args: unknown[]) => planMocks.propertyCount(...args),
    findFirst: (...args: unknown[]) => planMocks.propertyFindFirst(...args),
  },
  $executeRaw: (...args: unknown[]) => planMocks.executeRaw(...args),
}

import { assertCanAddProperty, workspacePlan } from '@/lib/plan'
import type { Prisma } from '@/generated/prisma'

describe('redactSecrets hardening', () => {
  it('redacts R2/S3 SigV4 query parameters, NRIC/FIN, Bearer tokens, x-api-key, and API keys', () => {
    const r2Url =
      'https://bucket.r2.cloudflarestorage.com/obj.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
      '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20261218%2Fauto%2Fs3%2Faws4_request' +
      '&X-Amz-Security-Token=FwoGZXIvYXdzEBY&X-Amz-Signature=deadbeef1234567890'
    const redactedUrl = redactSecrets(`PUT failed: ${r2Url}`)
    expect(redactedUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256')
    expect(redactedUrl).toContain('X-Amz-Credential=:redacted')
    expect(redactedUrl).toContain('X-Amz-Security-Token=:redacted')
    expect(redactedUrl).toContain('X-Amz-Signature=:redacted')
    expect(redactedUrl).not.toContain('AKIAIOSFODNN7EXAMPLE')
    expect(redactedUrl).not.toContain('deadbeef1234567890')
    expect(redactedUrl).not.toContain('FwoGZXIvYXdzEBY')

    const pii = redactSecrets('Client NRIC S1234567A, FIN g7654321x, M0011223K, email test@example.com')
    expect(pii).toBe('Client NRIC :nric, FIN :nric, :nric, email :email')

    const creds = redactSecrets(
      'Headers: Authorization: Bearer opaque_secret_token.123, x-api-key: dilisense_key_999, ' +
        'keys re_1234567890abcdef sk_live_51AbCdEf1234567890 pk_test_99ZzYyXx12345678',
    )
    expect(creds).toContain('Authorization: Bearer :token')
    expect(creds).toContain('x-api-key: :redacted')
    expect(creds).not.toContain('opaque_secret_token')
    expect(creds).not.toContain('dilisense_key_999')
    expect(creds).not.toContain('re_1234567890abcdef')
    expect(creds).not.toContain('sk_live_51AbCdEf1234567890')
    expect(creds).not.toContain('pk_test_99ZzYyXx12345678')
  })
})

describe('DilisenseCache non-fatal write error handling', () => {
  const originalKey = process.env.DILISENSE_API_KEY

  afterEach(() => {
    if (originalKey === undefined) delete process.env.DILISENSE_API_KEY
    else process.env.DILISENSE_API_KEY = originalKey
    vi.restoreAllMocks()
  })

  it('returns live PEP entries and logs when cache.set fails transiently', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const errorSpy = vi.spyOn(errorsMod, 'recordServerError').mockResolvedValue()
    const failingCache: DilisenseCacheAdapter = {
      async get() {
        return null
      },
      async set() {
        throw new Error('simulated deadlock on DilisenseCache')
      },
    }
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-18T00:00:00.000Z',
        found_records: [
          {
            id: 'pep-99',
            source_type: 'PEP',
            pep_type: 'DOMESTIC',
            name: 'Lee Test Official',
            date_of_birth: ['1972-08-01'],
            citizenship: ['SG'],
            positions: ['Minister'],
          },
        ],
      }),
    }) as unknown as typeof fetch

    const result = await pepEntries('Lee Test Official', new Date('1972-08-01T00:00:00Z'), fetcher, {
      cache: failingCache,
    })

    expect(result.entries).toHaveLength(1)
    expect(result.entries[0].reference).toBe('Dilisense pep-99')
    expect(result.version.cached).toBe(false)
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ context: 'dilisense-cache-write' }),
    )
  })
})

describe('Free plan shared cap and sorted advisory locks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('enforces the agency owner shared Free cap even when an AGENT acts in a Free agency', async () => {
    planMocks.agencyMembershipFindFirst.mockResolvedValue({
      role: 'AGENT',
      agency: { name: 'Free Team', _count: { members: 2 } },
    })
    planMocks.subscriptionFindUnique.mockResolvedValue(null)
    planMocks.propertyCount
      .mockResolvedValueOnce(0) // workspaceActive in the Free Team is 0
      .mockResolvedValueOnce(2) // owner's combined Personal + Free Teams count is 2
    planMocks.agencyMembershipFindMany
      .mockResolvedValueOnce([{ stakeholder: { id: 'owner-1', teamId: null } }]) // active OWNERs of agency
      .mockResolvedValueOnce([{ agencyId: 'ag-free', agency: { subscription: null } }]) // owner's managed Free agencies

    const plan = await workspacePlan(
      { id: 'agent-member', teamId: null },
      'ag-free',
      mockPlanTx as unknown as Prisma.TransactionClient,
    )
    expect(plan.plan).toBe('FREE')
    expect(plan.active).toBe(2)
    expect(plan.limit).toBe(2)
  })

  it('acquires advisory locks in deterministic sorted order across agency and owner stakeholder keys', async () => {
    const acquiredKeys: string[] = []
    planMocks.executeRaw.mockImplementation(async (_strings: TemplateStringsArray, key: string) => {
      acquiredKeys.push(key)
      return 1
    })
    planMocks.agencyMembershipFindMany
      .mockResolvedValueOnce([{ stakeholderId: 'owner-z' }, { stakeholderId: 'owner-a' }]) // locks lookup
      .mockResolvedValueOnce([{ stakeholder: { id: 'owner-z', teamId: null } }]) // workspacePlan owners
      .mockResolvedValueOnce([]) // owner-z managed agencies
    planMocks.agencyMembershipFindFirst.mockResolvedValue({
      role: 'AGENT',
      agency: { name: 'Free Team', _count: { members: 3 } },
    })
    planMocks.subscriptionFindUnique.mockResolvedValue(null)
    planMocks.propertyCount.mockResolvedValue(0)

    await assertCanAddProperty(
      { id: 'agent-m', teamId: null },
      'ag-free',
      mockPlanTx as unknown as Prisma.TransactionClient,
    )

    expect(acquiredKeys).toEqual([
      'property-quota:agency:ag-free',
      'property-quota:stakeholder:agent-m',
      'property-quota:stakeholder:owner-a',
      'property-quota:stakeholder:owner-z',
    ])
  })
})
