import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db'
import {
  deleteMarketingAsset,
  enhanceMarketingAsset,
  listMarketingAssets,
  registerMarketingAsset,
  requestMarketingUpload,
  stageMarketingAsset,
} from '@/lib/marketing-media'
import { enqueueMarketingStagingBatch } from '@/lib/marketing-staging-jobs'
import { MarketingMediaError } from '@/lib/marketing-media-errors'

const storageObjects = new Map<string, { bytes: Uint8Array; contentType: string }>()

vi.mock('@/lib/storage', () => ({
  CAPTURE_BUCKET: 'captures',
  createUploadUrl: vi.fn(async (path: string) => ({
    signedUrl: `https://storage.local/upload/${path}`,
    token: 'tok',
  })),
  captureExists: vi.fn(async (path: string) => storageObjects.has(path)),
  downloadCapture: vi.fn(async (path: string) => {
    const entry = storageObjects.get(path)
    if (!entry) throw new Error(`Missing object ${path}`)
    return entry.bytes
  }),
  uploadBytes: vi.fn(async (path: string, bytes: Uint8Array, contentType: string) => {
    storageObjects.set(path, { bytes, contentType })
    return path
  }),
  createDownloadUrls: vi.fn(async (paths: string[]) => {
    const map = new Map<string, string>()
    for (const p of paths) map.set(p, `https://storage.local/signed/${p}`)
    return map
  }),
  captureInfo: vi.fn(async (path: string) => {
    const entry = storageObjects.get(path)
    return entry ? { size: entry.bytes.length, contentType: entry.contentType } : null
  }),
  removeCaptures: vi.fn(async (paths: string[]) => {
    for (const p of paths) storageObjects.delete(p)
  }),
}))

async function sampleJpeg(r = 70, g = 70, b = 70) {
  const buf = await sharp({
    create: { width: 320, height: 240, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 88 })
    .toBuffer()
  return new Uint8Array(buf)
}

async function seedPropertyWithTenancy() {
  const suffix = randomUUID().slice(0, 8)
  const [agent, outsider, landlord, tenant] = await Promise.all([
    db.stakeholder.create({ data: { name: 'Lead Agent', email: `mkt-agent-${suffix}@test.local` } }),
    db.stakeholder.create({ data: { name: 'Other Agent', email: `mkt-other-${suffix}@test.local` } }),
    db.stakeholder.create({ data: { name: 'Landlord', email: `mkt-ll-${suffix}@test.local` } }),
    db.stakeholder.create({ data: { name: 'Tenant', email: `mkt-tn-${suffix}@test.local` } }),
  ])
  const property = await db.property.create({
    data: {
      line1: `10 Marketing Way ${suffix}`,
      unit: '#05-01',
      postalCode: '018956',
      type: 'PRIVATE_NON_LANDED',
    },
  })
  const tenancy = await db.tenancy.create({
    data: {
      propertyId: property.id,
      landlordId: landlord.id,
      tenantId: tenant.id,
      agentId: agent.id,
      startDate: new Date('2026-01-01T00:00:00Z'),
      endDate: new Date('2027-12-31T00:00:00Z'),
      monthlyRent: 4200,
      deposit: 8400,
    },
  })
  return { agent, outsider, landlord, tenant, property, tenancy }
}

const cleanupIds: { properties: string[]; agencies: string[]; stakeholders: string[] } = {
  properties: [],
  agencies: [],
  stakeholders: [],
}

beforeEach(() => {
  storageObjects.clear()
})

afterAll(async () => {
  if (cleanupIds.properties.length) {
    await db.storagePurge.deleteMany({
      where: { path: { startsWith: 'marketing/' } },
    })
    await db.property.deleteMany({ where: { id: { in: cleanupIds.properties } } })
  }
  if (cleanupIds.agencies.length) {
    await db.subscription.deleteMany({ where: { agencyId: { in: cleanupIds.agencies } } })
    await db.agency.deleteMany({ where: { id: { in: cleanupIds.agencies } } })
  }
  if (cleanupIds.stakeholders.length) {
    await db.stagingCreditLedger.deleteMany({
      where: { stakeholderId: { in: cleanupIds.stakeholders } },
    })
    await db.stakeholder.deleteMany({ where: { id: { in: cleanupIds.stakeholders } } })
  }
  await db.$disconnect()
})

describe('marketing media integration', () => {
  it('enables RLS and denies anon/authenticated privileges on MarketingAsset', async () => {
    const [roleCheck] = await db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'anon') AS "exists"
    `
    if (!roleCheck?.exists) return
    const [row] = await db.$queryRaw<{
      rlsEnabled: boolean
      anonPriv: boolean
      authPriv: boolean
    }[]>`
      SELECT c.relrowsecurity AS "rlsEnabled",
        has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') AS "anonPriv",
        has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') AS "authPriv"
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'MarketingAsset'
    `
    expect(row).toEqual({ rlsEnabled: true, anonPriv: false, authPriv: false })

    for (const role of ['anon', 'authenticated'] as const) {
      await expect(
        db.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`)
          return tx.$executeRawUnsafe('SELECT "id" FROM public."MarketingAsset" LIMIT 0')
        }),
      ).rejects.toThrow(/permission denied for (?:table MarketingAsset|schema public)/)
    }
  })

  it('enforces authorization boundaries with uniform not found errors', async () => {
    const { agent, outsider, landlord, tenant, property } = await seedPropertyWithTenancy()
    cleanupIds.properties.push(property.id)
    cleanupIds.stakeholders.push(agent.id, outsider.id, landlord.id, tenant.id)

    const allowed = await listMarketingAssets(property.id, agent.id)
    expect(allowed.propertyId).toBe(property.id)
    expect(allowed.assets).toEqual([])

    for (const deniedId of [outsider.id, landlord.id, tenant.id]) {
      await expect(listMarketingAssets(property.id, deniedId)).rejects.toThrow('Property not found')
      await expect(
        requestMarketingUpload(property.id, deniedId, { mimeType: 'image/jpeg' }),
      ).rejects.toThrow('Property not found')
    }
  })

  it('registers uploaded photos, runs HDR enhance, runs mocked staging with rate limit, and purges on delete', async () => {
    const { agent, property } = await seedPropertyWithTenancy()
    cleanupIds.properties.push(property.id)
    cleanupIds.stakeholders.push(agent.id)

    // 1. Upload & register original
    const upload = await requestMarketingUpload(property.id, agent.id, {
      mimeType: 'image/jpeg',
      roomLabel: 'Living room',
    })
    const originalBytes = await sampleJpeg(60, 60, 60)
    storageObjects.set(upload.storagePath, { bytes: originalBytes, contentType: 'image/jpeg' })

    const registered = await registerMarketingAsset(property.id, agent.id, {
      assetId: upload.assetId,
      storagePath: upload.storagePath,
      mimeType: 'image/jpeg',
      roomLabel: 'Living room',
    })
    expect(registered.variant).toBe('ORIGINAL')
    expect(registered.width).toBe(320)
    expect(registered.height).toBe(240)
    expect(registered.posterUrl).toContain('.poster.webp')

    // 2. Deterministic HDR enhancement
    const enhanced = await enhanceMarketingAsset(property.id, registered.id, agent.id)
    expect(enhanced.variant).toBe('ENHANCED')
    expect(enhanced.sourceAssetId).toBe(registered.id)
    expect(enhanced.roomLabel).toBe('Living room')

    // 3. Virtual staging disabled when GEMINI_API_KEY is unset and no transport provided
    const previousKey = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      await expect(
        stageMarketingAsset(property.id, registered.id, agent.id, { style: 'JAPANDI' }),
      ).rejects.toMatchObject({
        code: 'staging_unavailable',
        message: 'Virtual staging is not enabled on this server yet.',
      })
    } finally {
      if (previousKey !== undefined) process.env.GEMINI_API_KEY = previousKey
    }

    // 4. Virtual staging with mocked transport (never calls live Gemini API)
    const stagedBytes = await sampleJpeg(180, 175, 165)
    // A failed render is refunded but still counts toward the hourly limit below.
    await expect(
      stageMarketingAsset(property.id, registered.id, agent.id, { style: 'JAPANDI' }, {
        transport: async () => {
          throw new MarketingMediaError('staging_failed', 'Render failed')
        },
        hourlyLimit: 2,
      }),
    ).rejects.toMatchObject({ code: 'staging_failed' })
    expect(await db.stagingCreditLedger.count({
      where: { stakeholderId: agent.id, status: 'REFUNDED' },
    })).toBe(1)

    const staged = await stageMarketingAsset(
      property.id,
      registered.id,
      agent.id,
      { style: 'JAPANDI' },
      {
        transport: async ({ prompt, style }) => {
          expect(style).toBe('JAPANDI')
          expect(prompt).toContain('CRITICAL GEOMETRY, DIMENSION & SCALE LOCK')
          return { bytes: stagedBytes, mimeType: 'image/jpeg' }
        },
        hourlyLimit: 2,
      },
    )
    expect(staged.variant).toBe('STAGED')
    expect(staged.stagingStyle).toBe('JAPANDI')
    expect(staged.sourceAssetId).toBe(registered.id)

    // 5. Hourly per-agent rate limit enforced, counting the refunded attempt
    await expect(
      stageMarketingAsset(
        property.id,
        registered.id,
        agent.id,
        { style: 'MINIMALIST' },
        {
          transport: async () => ({ bytes: stagedBytes, mimeType: 'image/jpeg' }),
          hourlyLimit: 2,
        },
      ),
    ).rejects.toMatchObject({ code: 'staging_rate_limited' })

    // 6. Delete creates StoragePurge tombstones and PropertyEvent
    await deleteMarketingAsset(property.id, staged.id, agent.id)
    const purges = await db.storagePurge.findMany({
      where: { path: { contains: staged.id } },
    })
    expect(purges.length).toBe(2)

    const events = await db.propertyEvent.findMany({
      where: { propertyId: property.id },
      orderBy: { createdAt: 'asc' },
    })
    expect(events.map((e) => e.kind)).toEqual([
      'MARKETING_PHOTO_ADDED',
      'MARKETING_PHOTO_ENHANCED',
      'MARKETING_PHOTO_STAGED',
      'MARKETING_PHOTO_DELETED',
    ])
  })

  it('deduplicates concurrent team staging batches via partial unique index without double-charging and exposes Tenancy FK indexes', async () => {
    const suffix = randomUUID().slice(0, 8)
    const [agentA, agentB] = await Promise.all([
      db.stakeholder.create({ data: { name: 'Team Owner', email: `mkt-owner-${suffix}@test.local` } }),
      db.stakeholder.create({ data: { name: 'Team Agent', email: `mkt-member-${suffix}@test.local` } }),
    ])
    cleanupIds.stakeholders.push(agentA.id, agentB.id)

    const agency = await db.agency.create({
      data: {
        name: `Staging Team ${suffix}`,
        members: {
          create: [
            { stakeholderId: agentA.id, role: 'OWNER', status: 'ACTIVE' },
            { stakeholderId: agentB.id, role: 'MANAGER', status: 'ACTIVE' },
          ],
        },
      },
    })
    cleanupIds.agencies.push(agency.id)

    await db.subscription.create({
      data: {
        agencyId: agency.id,
        managedById: agentA.id,
        plan: 'PRO',
        seats: 2,
        status: 'active',
        stripeSubscriptionId: `sub_test_${suffix}`,
      },
    })

    const property = await db.property.create({
      data: {
        line1: `88 Concierge Way ${suffix}`,
        postalCode: '018956',
        type: 'PRIVATE_NON_LANDED',
        agencyId: agency.id,
        createdById: agentA.id,
      },
    })
    cleanupIds.properties.push(property.id)

    const upload = await requestMarketingUpload(property.id, agentA.id, {
      mimeType: 'image/jpeg',
      roomLabel: 'Living room',
    })
    const originalBytes = await sampleJpeg(90, 95, 100)
    storageObjects.set(upload.storagePath, { bytes: originalBytes, contentType: 'image/jpeg' })
    const registered = await registerMarketingAsset(property.id, agentA.id, {
      assetId: upload.assetId,
      storagePath: upload.storagePath,
      mimeType: 'image/jpeg',
      roomLabel: 'Living room',
    })

    const [resA, resB] = await Promise.all([
      enqueueMarketingStagingBatch(
        property.id,
        agentA.id,
        { items: [{ assetId: registered.id, style: 'JAPANDI' }], quality: 'STANDARD' },
        { allowWithoutApiKey: true },
      ),
      enqueueMarketingStagingBatch(
        property.id,
        agentB.id,
        { items: [{ assetId: registered.id, style: 'JAPANDI' }], quality: 'STANDARD' },
        { allowWithoutApiKey: true },
      ),
    ])

    expect(resA.jobs).toHaveLength(1)
    expect(resB.jobs).toHaveLength(1)
    expect(resA.jobs[0].id).toBe(resB.jobs[0].id)
    expect(resA.skippedDuplicateCount + resB.skippedDuplicateCount).toBe(1)

    const [jobCount, ledgerCount, indexRows] = await Promise.all([
      db.marketingStagingJob.count({ where: { sourceAssetId: registered.id } }),
      db.stagingCreditLedger.count({ where: { stagingJob: { sourceAssetId: registered.id } } }),
      db.$queryRaw<{ indexname: string }[]>`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN (
            'MarketingStagingJob_one_active_per_variant',
            'Tenancy_agentId_idx',
            'Tenancy_landlordId_idx',
            'Tenancy_tenantId_idx'
          )
        ORDER BY indexname
      `,
    ])
    expect(jobCount).toBe(1)
    expect(ledgerCount).toBe(1)
    expect(indexRows.map((row) => row.indexname)).toEqual([
      'MarketingStagingJob_one_active_per_variant',
      'Tenancy_agentId_idx',
      'Tenancy_landlordId_idx',
      'Tenancy_tenantId_idx',
    ])
  })
})
