import { afterAll, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db'
import {
  deleteFloorPlan,
  listPropertyFloorPlans,
  saveFloorPlanPins,
  updateFloorPlan,
} from '@/lib/floor-plans'
import {
  preparePriorConditionReport,
  priorConditionReportSummary,
  supportingDocumentsWorkspace,
} from '@/lib/supporting-documents'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/storage', async (actual) => {
  const real = await actual<typeof import('@/lib/storage')>()
  return {
    ...real,
    createDownloadUrls: vi.fn(async (paths: string[]) =>
      new Map(paths.map((path) => [path, `https://signed.example/${path}`])),
    ),
  }
})

describe('floor plans and prior condition report integration', () => {
  const createdPropertyIds: string[] = []
  const createdStakeholderIds: string[] = []

  async function seedDeal(tag: string) {
    const agent = await db.stakeholder.create({ data: { name: `FP Agent ${tag}` } })
    const otherAgent = await db.stakeholder.create({ data: { name: `FP Other ${tag}` } })
    const landlord = await db.stakeholder.create({ data: { name: `FP Landlord ${tag}` } })
    const tenant = await db.stakeholder.create({ data: { name: `FP Tenant ${tag}` } })
    createdStakeholderIds.push(agent.id, otherAgent.id, landlord.id, tenant.id)

    const property = await db.property.create({
      data: { line1: `18 Floor Plan Rd ${tag}`, postalCode: '229747', type: 'PRIVATE_NON_LANDED' },
    })
    createdPropertyIds.push(property.id)

    const tenancy = await db.tenancy.create({
      data: {
        propertyId: property.id,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: agent.id,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2028-01-01'),
        monthlyRent: '4500',
        deposit: '9000',
      },
    })
    return { agent, otherAgent, landlord, tenant, property, tenancy }
  }

  afterAll(async () => {
    if (createdPropertyIds.length) {
      await db.storagePurge.deleteMany({ where: { path: { startsWith: 'floor-plans/' } } })
      await db.property.deleteMany({ where: { id: { in: createdPropertyIds } } })
    }
    if (createdStakeholderIds.length) {
      await db.stakeholder.deleteMany({ where: { id: { in: createdStakeholderIds } } })
    }
    await db.$disconnect()
  })

  it('enforces RLS on PropertyFloorPlan and FloorPlanPin tables', async () => {
    const [roleCheck] = await db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'anon') AS "exists"
    `
    if (!roleCheck?.exists) return
    const tables = await db.$queryRaw<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT relname, relrowsecurity
      FROM pg_class
      WHERE relname IN ('PropertyFloorPlan', 'FloorPlanPin')
      ORDER BY relname
    `
    expect(tables).toEqual([
      { relname: 'FloorPlanPin', relrowsecurity: true },
      { relname: 'PropertyFloorPlan', relrowsecurity: true },
    ])
  })

  it('authorizes floor plan reads/writes strictly and schedules StoragePurge + PropertyEvent on delete', async () => {
    const { agent, otherAgent, property } = await seedDeal('auth-1')
    const plan = await db.propertyFloorPlan.create({
      data: {
        propertyId: property.id,
        label: 'Level 1',
        sortOrder: 0,
        storagePath: `floor-plans/${property.id}/test-plan-1.png`,
        posterPath: `floor-plans/${property.id}/test-plan-1.png.poster.webp`,
        mimeType: 'image/png',
        byteSize: 4096,
        width: 800,
        height: 600,
        source: 'UPLOAD',
        uploadedById: agent.id,
        submittedAt: new Date(),
      },
    })

    // Authorized agent reads, updates, saves pins
    const listed = await listPropertyFloorPlans(property.id, agent.id)
    expect(listed.canEdit).toBe(true)
    expect(listed.floorPlans).toHaveLength(1)

    await updateFloorPlan(property.id, plan.id, agent.id, { label: 'Ground Floor', areaSqm: 110 })
    const pinned = await saveFloorPlanPins(property.id, plan.id, agent.id, {
      pins: [{ x: 0.3, y: 0.4, label: 'LIVING / DINING' }],
    })
    expect(pinned.floorPlans[0].label).toBe('Ground Floor')
    expect(pinned.floorPlans[0].pins[0].roomKey).toBe('living room')

    // Unauthorized other agent receives uniform "Property not found"
    await expect(listPropertyFloorPlans(property.id, otherAgent.id)).rejects.toThrow('Property not found')
    await expect(saveFloorPlanPins(property.id, plan.id, otherAgent.id, { pins: [] })).rejects.toThrow('Property not found')
    await expect(deleteFloorPlan(property.id, plan.id, otherAgent.id)).rejects.toThrow('Property not found')

    // Authorized delete removes row, queues StoragePurge for original + poster, and logs PropertyEvent
    const afterDelete = await deleteFloorPlan(property.id, plan.id, agent.id)
    expect(afterDelete.floorPlans).toHaveLength(0)

    const purges = await db.storagePurge.findMany({
      where: { path: { in: [plan.storagePath, plan.posterPath!] } },
    })
    expect(purges).toHaveLength(2)

    const events = await db.propertyEvent.findMany({
      where: { propertyId: property.id },
      orderBy: { createdAt: 'asc' },
    })
    expect(events.map((e) => e.kind)).toEqual([
      'FLOOR_PLAN_UPDATED',
      'FLOOR_PLAN_PINS_UPDATED',
      'FLOOR_PLAN_DELETED',
    ])
  })

  it('allows only full tenancy agents to prepare PRIOR_CONDITION_REPORT while landlord/tenant can read it', async () => {
    const { agent, otherAgent, landlord, tenant, tenancy } = await seedDeal('prior-1')

    // Tenant, landlord, and unrelated agent cannot prepare/upload the prior condition report
    await expect(preparePriorConditionReport(tenancy.id, tenant.id)).rejects.toThrow('Tenancy not found')
    await expect(preparePriorConditionReport(tenancy.id, landlord.id)).rejects.toThrow('Tenancy not found')
    await expect(preparePriorConditionReport(tenancy.id, otherAgent.id)).rejects.toThrow('Tenancy not found')

    // Full tenancy agent prepares the unique slot idempotently
    const ws1 = await preparePriorConditionReport(tenancy.id, agent.id)
    const ws2 = await preparePriorConditionReport(tenancy.id, agent.id)
    expect(ws1.priorConditionReport.requestId).toBeTruthy()
    expect(ws2.priorConditionReport.requestId).toBe(ws1.priorConditionReport.requestId)
    expect(ws1.priorConditionReport.canUpload).toBe(true)

    // Tenant and landlord see the slot as read-only (`canUpload: false`)
    const tenantWs = await supportingDocumentsWorkspace(tenancy.id, tenant.id)
    expect(tenantWs.priorConditionReport.requestId).toBe(ws1.priorConditionReport.requestId)
    expect(tenantWs.priorConditionReport.canUpload).toBe(false)

    const landlordSummary = await priorConditionReportSummary(tenancy.id, landlord.id)
    expect(landlordSummary?.canUpload).toBe(false)
    expect(await priorConditionReportSummary(tenancy.id, otherAgent.id)).toBeNull()
  })
})
