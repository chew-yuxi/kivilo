import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db'
import { contactSuggestions } from '@/lib/contacts'
import { listTenancies } from '@/lib/maintenance'
import { listOwnedProperties } from '@/lib/owned-properties'
import {
  createStandaloneProperty,
  invitePropertyLandlord,
  invitePropertyTenant,
} from '@/lib/properties'
import { propertyOverview } from '@/lib/property-work'
import { createOngoingTenancy } from '@/lib/tenancies'

const { mockSendLandlordInvite, mockSendTenantInvite } = vi.hoisted(() => ({
  mockSendLandlordInvite: vi.fn(),
  mockSendTenantInvite: vi.fn(),
}))

vi.mock('@/lib/email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/email')>()
  return {
    ...actual,
    sendLandlordInvite: mockSendLandlordInvite,
    sendTenantInvite: mockSendTenantInvite,
  }
})

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

const createdStakeholders: string[] = []
const createdProperties: string[] = []

async function makeAgent(tag: string) {
  const email = `invite-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@kivilo.test`
  const row = await db.stakeholder.create({
    data: { name: `Agent ${tag}`, email, country: 'SG' },
  })
  createdStakeholders.push(row.id)
  return row
}

afterAll(async () => {
  if (createdProperties.length) {
    await db.propertyEvent.deleteMany({ where: { propertyId: { in: createdProperties } } })
    await db.tenancy.deleteMany({ where: { propertyId: { in: createdProperties } } })
    await db.property.deleteMany({ where: { id: { in: createdProperties } } })
  }
  if (createdStakeholders.length) {
    await db.notification.deleteMany({ where: { recipientId: { in: createdStakeholders } } })
    await db.stakeholder.deleteMany({ where: { id: { in: createdStakeholders } } })
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  mockSendLandlordInvite.mockResolvedValue(undefined)
  mockSendTenantInvite.mockResolvedValue(undefined)
})

describe('pre-lease landlord, ongoing tenancy, contacts, and party invites', () => {
  it('connects pre-lease landlord ownership, contacts, cooldown-protected invites, and ongoing tenancy homes in Postgres', async () => {
    const agent = await makeAgent('main')
    const outsider = await makeAgent('outsider')
    const uniq = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const landlordEmail = `owner-${uniq}@kivilo.test`
    const tenantEmail = `tenant-${uniq}@kivilo.test`

    const prop = await createStandaloneProperty(agent.id, {
      line1: '88 Stevens Road',
      unit: '#04-02',
      postalCode: '257869',
      propertyType: 'PRIVATE_NON_LANDED',
      landlordName: 'Owner Lim',
      landlordEmail,
    })
    createdProperties.push(prop.id)
    if (prop.landlordId) createdStakeholders.push(prop.landlordId)

    // Pre-lease property appears in landlord's Homes I own and agent's contacts, never outsider's.
    const ownedPreLease = await listOwnedProperties(prop.landlordId!)
    expect(ownedPreLease.some((item) => item.id === prop.id)).toBe(true)

    const agentContacts = await contactSuggestions(agent.id)
    expect(agentContacts).toContainEqual({
      name: 'Owner Lim',
      email: landlordEmail,
      roles: ['LANDLORD'],
    })
    expect(await contactSuggestions(outsider.id)).not.toContainEqual(
      expect.objectContaining({ email: landlordEmail }),
    )

    // Landlord invite works on pre-lease property, updates overview, and enforces 5-minute cooldown.
    const firstLandlordInvite = await invitePropertyLandlord(prop.id, agent.id)
    expect(firstLandlordInvite.sentTo).toBe(landlordEmail)
    expect(mockSendLandlordInvite).toHaveBeenCalledTimes(1)

    await expect(invitePropertyLandlord(prop.id, agent.id)).rejects.toThrow(
      'An invite was just sent. Wait a few minutes before sending another.',
    )
    await expect(invitePropertyLandlord(prop.id, outsider.id)).rejects.toThrow('Property not found')
    await expect(invitePropertyTenant(prop.id, agent.id)).rejects.toThrow('Property not found')

    const preLeaseOverview = await propertyOverview(prop.id, agent.id)
    expect(preLeaseOverview.canInviteLandlord).toBe(true)
    expect(preLeaseOverview.landlordInvitedAt).toBe(firstLandlordInvite.invitedAt)
    expect(preLeaseOverview.canInviteTenant).toBe(false)
    expect(preLeaseOverview.tenantInvitedAt).toBeNull()

    // Create ongoing tenancy without check-in; landlord shifts from pre-lease owned list to landlord tenancies.
    const tenancy = await createOngoingTenancy(prop.id, agent.id, {
      sameLandlord: true,
      tenantName: 'Tenant Ong',
      tenantEmail,
      startDate: '2026-12-01',
      endDate: '2027-11-30',
      monthlyRent: '4200',
      deposit: '8400',
    })
    const createdTenancy = await db.tenancy.findUniqueOrThrow({
      where: { id: tenancy.id },
      select: { tenantId: true },
    })
    createdStakeholders.push(createdTenancy.tenantId)

    expect((await listOwnedProperties(prop.landlordId!)).some((item) => item.id === prop.id)).toBe(false)
    const landlordHomes = await listTenancies(prop.landlordId!, { party: 'LANDLORD' })
    expect(landlordHomes.some((row) => row.id === tenancy.id && row.inspections === 0)).toBe(true)
    const tenantHomes = await listTenancies(createdTenancy.tenantId, { party: 'TENANT' })
    expect(tenantHomes.some((row) => row.id === tenancy.id && row.inspections === 0)).toBe(true)

    // Tenant invite works now, enforces cooldown, and surfaces on overview.
    const firstTenantInvite = await invitePropertyTenant(prop.id, agent.id)
    expect(firstTenantInvite.sentTo).toBe(tenantEmail)
    expect(mockSendTenantInvite).toHaveBeenCalledTimes(1)
    await expect(invitePropertyTenant(prop.id, agent.id)).rejects.toThrow(
      'An invite was just sent. Wait a few minutes before sending another.',
    )
    await expect(invitePropertyTenant(prop.id, outsider.id)).rejects.toThrow('Property not found')

    const ongoingOverview = await propertyOverview(prop.id, agent.id)
    expect(ongoingOverview.canInviteTenant).toBe(true)
    expect(ongoingOverview.tenantName).toBe('Tenant Ong')
    expect(ongoingOverview.tenantEmail).toBe(tenantEmail)
    expect(ongoingOverview.tenantInvitedAt).toBe(firstTenantInvite.invitedAt)
  })
})
