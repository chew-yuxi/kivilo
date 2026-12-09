import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockFindManyTenancy,
  mockFindManyProperty,
  mockActsAsAgent,
  mockStandalonePropertyScope,
} = vi.hoisted(() => ({
  mockFindManyTenancy: vi.fn(),
  mockFindManyProperty: vi.fn(),
  mockActsAsAgent: vi.fn((actorId: string) => ({ tenancyScope: actorId })),
  mockStandalonePropertyScope: vi.fn((actorId: string) => ({ standaloneScope: actorId })),
}))

vi.mock('@/lib/db', () => ({
  db: {
    tenancy: {
      findMany: mockFindManyTenancy,
    },
    property: {
      findMany: mockFindManyProperty,
    },
  },
}))

vi.mock('@/lib/auth', () => ({
  actsAsAgent: mockActsAsAgent,
  standalonePropertyScope: mockStandalonePropertyScope,
}))

import { contactSuggestions } from '@/lib/contacts'

describe('contactSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('merges tenancy contacts with pre-lease standalone property landlords in scope', async () => {
    mockFindManyTenancy.mockResolvedValue([
      {
        landlord: { id: 'p-1', name: 'Owner Tan', email: 'owner@example.com' },
        tenant: { id: 'p-2', name: 'Tenant Lim', email: 'tenant@example.com' },
      },
    ])
    mockFindManyProperty.mockResolvedValue([
      {
        landlord: { id: 'p-2', name: 'Tenant Lim', email: 'tenant@example.com' },
      },
      {
        landlord: { id: 'p-3', name: 'Prelease Landlord', email: 'prelease@example.com' },
      },
      {
        landlord: null,
      },
    ])

    const contacts = await contactSuggestions('agent-1')

    expect(mockActsAsAgent).toHaveBeenCalledWith('agent-1')
    expect(mockStandalonePropertyScope).toHaveBeenCalledWith('agent-1')
    expect(mockFindManyProperty).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { standaloneScope: 'agent-1' },
            { landlordId: { not: null } },
          ],
        },
      }),
    )
    expect(contacts).toEqual([
      {
        name: 'Owner Tan',
        email: 'owner@example.com',
        roles: ['LANDLORD'],
      },
      {
        name: 'Tenant Lim',
        email: 'tenant@example.com',
        roles: ['TENANT', 'LANDLORD'],
      },
      {
        name: 'Prelease Landlord',
        email: 'prelease@example.com',
        roles: ['LANDLORD'],
      },
    ])
  })
})
