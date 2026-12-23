import { afterAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { db } from '@/lib/db'
import { createStandaloneProperty } from '@/lib/properties'
import { propertyOverview, propertyWork, startableProperties } from '@/lib/property-work'
import {
  getPropertyListingWorkspace,
  getPublicListing,
  getStudioOverview,
  recordListingEvent,
  submitListingEnquiry,
  upsertPropertyListing,
} from '@/lib/listings'
import { stageMarketingAsset } from '@/lib/marketing-media'
import { FREE_MONTHLY_STAGINGS } from '@/lib/plan-limits'
import { recallOrReopenInspection } from '@/lib/actions'

let activeAgent: { id: string; email: string } | null = null

vi.mock('@/lib/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth')>()
  return {
    ...actual,
    requireAgent: async () => {
      if (!activeAgent) throw new Error('No test agent')
      return db.stakeholder.findUniqueOrThrow({ where: { id: activeAgent.id } })
    },
    currentStakeholder: async () => {
      if (!activeAgent) return null
      return db.stakeholder.findUniqueOrThrow({ where: { id: activeAgent.id } })
    },
  }
})

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))

vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>()
  const sampleJpg = sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 210, g: 210, b: 210 } },
  }).jpeg().toBuffer()
  return {
    ...actual,
    createDownloadUrl: async (path: string) => `https://example.test/signed/${path}`,
    createDownloadUrls: async (paths: string[]) =>
      new Map(paths.map((p) => [p, `https://example.test/signed/${p}`])),
    downloadCapture: async () => new Uint8Array(await sampleJpg),
    uploadBytes: async () => {},
  }
})

const createdStakeholders: string[] = []
const createdProperties: string[] = []

async function makeAgent(tag: string) {
  const email = `pf-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@kivilo.test`
  const row = await db.stakeholder.create({
    data: { name: `Agent ${tag}`, email, country: 'SG' },
  })
  createdStakeholders.push(row.id)
  return row
}

afterAll(async () => {
  if (createdProperties.length) {
    await db.property.deleteMany({ where: { id: { in: createdProperties } } })
  }
  if (createdStakeholders.length) {
    await db.notification.deleteMany({ where: { recipientId: { in: createdStakeholders } } })
    await db.stakeholder.deleteMany({ where: { id: { in: createdStakeholders } } })
  }
})

describe('property-first, trackable listings, staging cap, and recall/reopen', () => {
  it('supports pre-lease property creation, isolation, studio overview, and trackable listing analytics', async () => {
    const owner = await makeAgent('owner')
    const outsider = await makeAgent('outsider')

    const prop = await createStandaloneProperty(owner.id, {
      line1: '10 Marina Boulevard',
      unit: '#22-01',
      postalCode: '018983',
      propertyType: 'PRIVATE_NON_LANDED',
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: 1450,
    })
    createdProperties.push(prop.id)

    const ownerWork = await propertyWork(owner.id)
    const found = ownerWork.find((p) => p.id === prop.id)
    expect(found).toBeDefined()
    expect(found?.stage).toBe('PRE_LEASE')
    expect(found?.stageLabel).toBe('Ready to lease')

    const outsiderWork = await propertyWork(outsider.id)
    expect(outsiderWork.find((p) => p.id === prop.id)).toBeUndefined()
    await expect(propertyOverview(prop.id, outsider.id)).rejects.toThrow('Property not found')

    const overview = await propertyOverview(prop.id, owner.id)
    expect(overview.terms).toHaveLength(0)
    expect(overview.canOpenMarketing).toBe(true)

    const startable = await startableProperties(owner.id)
    expect(startable.some((p) => p.id === prop.id)).toBe(true)

    // Add a marketing photo directly and publish a listing
    const asset = await db.marketingAsset.create({
      data: {
        propertyId: prop.id,
        uploadedById: owner.id,
        roomLabel: 'Living room',
        variant: 'STAGED',
        stagingStyle: 'MODERN_CONDO',
        storagePath: `marketing/${prop.id}/test-staged.jpg`,
        mimeType: 'image/jpeg',
      },
    })

    // Missing CEA registration / agency licence / owner authority is blocked on publish
    await expect(
      upsertPropertyListing(prop.id, owner.id, {
        published: true,
        listingType: 'RENT',
        title: 'Marina Bay Residences 3-Bed',
        askingPrice: 8500,
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1450,
        furnishing: 'FULLY_FURNISHED',
        whatsappNumber: '+65 9123 4567',
        description: 'Panoramic sea view.',
      }),
    ).rejects.toThrow(/CEA registration/i)

    const saved = await upsertPropertyListing(prop.id, owner.id, {
      published: true,
      listingType: 'RENT',
      title: 'Marina Bay Residences 3-Bed',
      askingPrice: 8500,
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: 1450,
      furnishing: 'FULLY_FURNISHED',
      whatsappNumber: '+65 9123 4567',
      agentName: 'Owner Agent',
      agentCea: 'R012345A',
      agencyName: 'PropNex Realty Pte Ltd',
      agencyLicence: 'L3008022J',
      confirmExternalAuthority: true,
      description: 'Panoramic sea view.',
    })
    expect(saved.listing.published).toBe(true)
    const slug = saved.listing.slug!
    expect(slug).not.toContain('28-05')

    const pub = await getPublicListing(slug)
    expect(pub).not.toBeNull()
    expect(pub?.address).not.toContain('#28-05')
    expect(pub?.photos).toHaveLength(1)
    expect(pub?.photos[0].isVirtuallyStaged).toBe(true)

    await recordListingEvent(slug, { kind: 'VIEW', source: 'propertyguru' }, { ip: '1.1.1.1', userAgent: 'ua1' })
    await recordListingEvent(slug, { kind: 'VIEW', source: 'propertyguru' }, { ip: '1.1.1.1', userAgent: 'ua1' })
    await recordListingEvent(slug, { kind: 'VIEW', source: 'propnex' }, { ip: '2.2.2.2', userAgent: 'ua2' })
    await recordListingEvent(slug, { kind: 'WHATSAPP_CLICK', source: 'propnex' }, { ip: '2.2.2.2', userAgent: 'ua2' })
    await recordListingEvent(slug, { kind: 'PHOTO_CLICK', source: 'propertyguru', assetId: asset.id })

    await submitListingEnquiry(slug, {
      name: 'Wei Ming',
      contact: '+65 8888 1234',
      message: 'Can view tomorrow?',
      source: 'propnex',
    })

    const workspace = await getPropertyListingWorkspace(prop.id, owner.id)
    expect(workspace.analytics.totalViews).toBe(2)
    expect(workspace.analytics.uniqueVisitors).toBe(2)
    expect(workspace.analytics.whatsappClicks).toBe(1)
    expect(workspace.analytics.enquiriesCount).toBe(1)
    const pgRow = workspace.analytics.bySource.find((r) => r.source === 'propertyguru')
    const pnRow = workspace.analytics.bySource.find((r) => r.source === 'propnex')
    expect(pgRow?.views).toBe(1)
    expect(pgRow?.uniqueVisitors).toBe(1)
    expect(pnRow?.enquiries).toBe(1)

    const studio = await getStudioOverview(owner.id)
    const card = studio.properties.find((p) => p.id === prop.id)
    expect(card?.stagedCount).toBe(1)
    expect(card?.listing?.views).toBe(2)
    expect(card?.listing?.enquiries).toBe(1)
  })

  it('enforces the monthly free virtual staging cap', async () => {
    const agent = await makeAgent('quota')
    const prop = await createStandaloneProperty(agent.id, {
      line1: '20 Orchard Turn',
      postalCode: '238801',
      propertyType: 'PRIVATE_NON_LANDED',
    })
    createdProperties.push(prop.id)

    const orig = await db.marketingAsset.create({
      data: {
        propertyId: prop.id,
        uploadedById: agent.id,
        roomLabel: 'Bedroom',
        variant: 'ORIGINAL',
        storagePath: `marketing/${prop.id}/orig.jpg`,
        mimeType: 'image/jpeg',
      },
    })
    const fakeJpg = new Uint8Array(
      await sharp({
        create: { width: 16, height: 16, channels: 3, background: { r: 200, g: 200, b: 200 } },
      }).jpeg().toBuffer(),
    )
    const fakeTransport = async () => ({ bytes: fakeJpg, mimeType: 'image/jpeg' })

    // Every free staging credit succeeds
    for (let i = 0; i < FREE_MONTHLY_STAGINGS; i += 1) {
      await stageMarketingAsset(prop.id, orig.id, agent.id, { style: 'MODERN_CONDO' }, { transport: fakeTransport })
    }

    // The next staging hits the Free cap
    await expect(
      stageMarketingAsset(prop.id, orig.id, agent.id, { style: 'JAPANDI' }, { transport: fakeTransport }),
    ).rejects.toThrow(/free staging credit/)
  })

  it('recalls an unsigned check-in and reopens a 0-signature finished check-out', async () => {
    const agent = await makeAgent('recall')
    const landlord = await makeAgent('landlord')
    const tenant = await makeAgent('tenant')
    activeAgent = { id: agent.id, email: agent.email! }

    const property = await db.property.create({
      data: {
        line1: '55 Cairnhill Road',
        postalCode: '229666',
        type: 'PRIVATE_NON_LANDED',
        createdById: agent.id,
      },
    })
    createdProperties.push(property.id)

    const tenancy = await db.tenancy.create({
      data: {
        propertyId: property.id,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: agent.id,
        startDate: new Date('2026-01-01T00:00:00Z'),
        endDate: new Date('2027-01-01T00:00:00Z'),
        monthlyRent: 5000,
        deposit: 5000,
      },
    })

    const checkIn = await db.inspection.create({
      data: {
        tenancyId: tenancy.id,
        kind: 'CHECK_IN',
        status: 'AWAITING_SIGNATURE',
        signingRound: 0,
        conductedById: agent.id,
      },
    })

    // Recall unsigned check-in
    await recallOrReopenInspection(checkIn.id, 0)
    const afterCheckInRecall = await db.inspection.findUniqueOrThrow({ where: { id: checkIn.id } })
    expect(afterCheckInRecall.status).toBe('REVIEW')
    expect(afterCheckInRecall.signingRound).toBe(1)

    // Reopen 0-signature finished check-out
    const checkOut = await db.inspection.create({
      data: {
        tenancyId: tenancy.id,
        kind: 'CHECK_OUT',
        status: 'COMPLETED',
        signingClosedByAgent: true,
        signingRound: 0,
        conductedById: agent.id,
      },
    })
    await recallOrReopenInspection(checkOut.id, 0)
    const afterReopen = await db.inspection.findUniqueOrThrow({ where: { id: checkOut.id } })
    expect(afterReopen.status).toBe('REVIEW')
    expect(afterReopen.signingClosedByAgent).toBe(false)
    expect(afterReopen.signingRound).toBe(1)

    // Once signed, cannot reopen
    await db.inspection.update({ where: { id: checkOut.id }, data: { status: 'COMPLETED' } })
    await db.signature.create({
      data: {
        inspectionId: checkOut.id,
        stakeholderId: landlord.id,
        imageData: 'data:image/png;base64,iVBORw0KGgo=',
      },
    })
    await expect(recallOrReopenInspection(checkOut.id, 1)).rejects.toThrow(/already signed/)
  })
})
