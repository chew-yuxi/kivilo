import { db } from '@/lib/db'
import { inspectionScope, managedStandalonePropertyScope, managedTenancies, standalonePropertyScope, tenancyAccessScope } from '@/lib/auth'
import { propertyLabel } from '@/lib/format'
import type { Prisma } from '@/generated/prisma'

export type PropertyListState = 'active' | 'archived' | 'trash'
export const PROPERTY_TRASH_DAYS = 30

export { PropertyLifecycleError } from '@/lib/property-errors'

export const protectedPropertyHistory: Prisma.PropertyWhereInput = {
  OR: [
    { assets: { some: {} } },
    { ceaAgencyAgreements: { some: { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } } } },
    { ceaRentalChecklists: { some: { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } } } },
    {
      cddCases: {
        some: {
          OR: [
            { status: { in: ['COMPLETE', 'ESCALATED'] } },
            { particulars: { isNot: null } },
          ],
        },
      },
    },
    {
      tenancies: {
        some: {
          cddCases: {
            some: {
              OR: [
                { status: { in: ['COMPLETE', 'ESCALATED'] } },
                { particulars: { isNot: null } },
              ],
            },
          },
        },
      },
    },
    { tenancies: { some: { maintenanceCases: { some: {} } } } },
    { tenancies: { some: { supportingDocumentRequests: { some: { files: { some: { submittedAt: { not: null } } } } } } } },
    { tenancies: { some: { inspections: { some: { OR: [
      { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } },
      { signatures: { some: {} } },
      { shareToken: { not: null } },
      { sharedAt: { not: null } },
      { baselineId: { not: null } },
      { checkOut: { isNot: null } },
      { addenda: { some: {} } },
      { assessments: { some: {} } },
      { issuedReportFiles: { some: {} } },
      { reportEmails: { some: {} } },
    ] } } } } },
  ],
}

// Managing one term is never authority to remove another person's history at the
// same address. Pre-lease properties without tenancies use their creator or team managers.
export function manageableProperty(stakeholderId: string): Prisma.PropertyWhereInput {
  return { OR: [
    { tenancies: { some: {}, every: { OR: [
      { agencyId: null, agentId: stakeholderId },
      { agency: { members: { some: { stakeholderId, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } } } } },
    ] } } },
    managedStandalonePropertyScope(stakeholderId),
  ] }
}

function visibleProperty(stakeholderId: string): Prisma.PropertyWhereInput {
  return { OR: [
    { trashedAt: null, tenancies: { some: tenancyAccessScope(stakeholderId) } },
    standalonePropertyScope(stakeholderId),
    manageableProperty(stakeholderId),
  ] }
}

export function propertyState(property: { archivedAt: Date | null; trashedAt: Date | null }) {
  return property.trashedAt ? 'TRASHED' as const : property.archivedAt ? 'ARCHIVED' as const : 'ACTIVE' as const
}

export async function managedProperties(stakeholderId: string, state: PropertyListState = 'active') {
  const properties = await db.property.findMany({
    where: { AND: [visibleProperty(stakeholderId), state === 'trash'
      ? { trashedAt: { not: null } }
      : { trashedAt: null, archivedAt: state === 'archived' ? { not: null } : null }] },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    include: { tenancies: {
      where: { OR: [tenancyAccessScope(stakeholderId), managedTenancies(stakeholderId)] },
      select: { id: true, _count: { select: { inspections: { where: {
        OR: [inspectionScope(stakeholderId), { tenancy: managedTenancies(stakeholderId) }],
      } } } } },
    } },
  })
  const manageable = new Set((await db.property.findMany({
    where: { AND: [{ id: { in: properties.map(({ id }) => id) } }, manageableProperty(stakeholderId)] },
    select: { id: true },
  })).map(({ id }) => id))
  return { properties: properties.map((property) => ({
    id: property.id,
    label: propertyLabel(property),
    state: propertyState(property),
    archivedAt: property.archivedAt?.toISOString() ?? null,
    trashedAt: property.trashedAt?.toISOString() ?? null,
    trashExpiresAt: property.trashExpiresAt?.toISOString() ?? null,
    canManage: manageable.has(property.id),
    tenancyCount: property.tenancies.length,
    inspectionCount: property.tenancies.reduce((sum, tenancy) => sum + tenancy._count.inspections, 0),
  })) }
}

export async function propertyManagement(
  propertyId: string,
  stakeholderId: string,
  client: Prisma.TransactionClient = db,
) {
  const property = await client.property.findFirst({
    where: { AND: [{ id: propertyId }, visibleProperty(stakeholderId)] },
    include: {
      createdBy: { select: { id: true, name: true } },
      agency: { select: { name: true, members: {
        where: { status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } },
        select: { stakeholderId: true, stakeholder: { select: { name: true } } },
      } } },
      tenancies: {
      where: { OR: [tenancyAccessScope(stakeholderId), managedTenancies(stakeholderId)] },
      orderBy: { startDate: 'desc' },
      select: {
        id: true, agentId: true, agent: { select: { name: true } },
        agency: { select: { name: true, members: {
          where: { status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } },
          select: { stakeholderId: true, stakeholder: { select: { name: true } } },
        } } },
        inspections: {
          where: { OR: [inspectionScope(stakeholderId), { tenancy: managedTenancies(stakeholderId) }] },
          select: { id: true, kind: true, status: true, rooms: { select: { _count: { select: { captures: { where: { kind: 'PHOTO' } } } } } } },
        },
      },
    } },
  })
  if (!property) throw new Error('Property not found')
  const canManage = !!await client.property.findFirst({
    where: { AND: [{ id: propertyId }, manageableProperty(stakeholderId)] }, select: { id: true },
  })
  const hasHistory = canManage && !!await client.property.findFirst({
    where: { AND: [{ id: propertyId }, protectedPropertyHistory] }, select: { id: true },
  })
  const deleteBlockedReason = !canManage
    ? 'Only the personal lead or an agency manager responsible for every tenancy can manage this property.'
    : hasHistory
      ? 'This property has sent or signed reports, shared history, supporting documents, or repair records. Archive it to preserve those records.'
      : null
  // Who to ask when this viewer cannot manage it: each visible tenancy's personal lead,
  // or its team's owners and managers (or standalone creator/team managers before any tenancy).
  const askNames = canManage ? [] : [...new Set(
    property.tenancies.length > 0
      ? property.tenancies.flatMap((tenancy) => tenancy.agency
        ? tenancy.agency.members.filter((member) => member.stakeholderId !== stakeholderId).map((member) => member.stakeholder.name)
        : tenancy.agentId && tenancy.agentId !== stakeholderId && tenancy.agent ? [tenancy.agent.name] : [])
      : property.agency
        ? property.agency.members.filter((member) => member.stakeholderId !== stakeholderId).map((member) => member.stakeholder.name)
        : property.createdBy && property.createdBy.id !== stakeholderId ? [property.createdBy.name] : [],
  )]
  return {
    id: property.id,
    label: propertyLabel(property),
    state: propertyState(property),
    canManage,
    askNames,
    canDelete: canManage && !hasHistory,
    deleteBlockedReason,
    archivedAt: property.archivedAt?.toISOString() ?? null,
    trashedAt: property.trashedAt?.toISOString() ?? null,
    trashExpiresAt: property.trashExpiresAt?.toISOString() ?? null,
    confirmationLabel: propertyLabel(property),
    counts: {
      tenancies: property.tenancies.length,
      inspections: property.tenancies.reduce((sum, tenancy) => sum + tenancy.inspections.length, 0),
      photos: property.tenancies.reduce((sum, tenancy) => sum + tenancy.inspections.reduce((total, inspection) =>
        total + inspection.rooms.reduce((count, room) => count + room._count.captures, 0), 0), 0),
    },
    tenancies: property.tenancies.map((tenancy) => ({
      id: tenancy.id, leadAgentName: tenancy.agent?.name ?? null, agencyName: tenancy.agency?.name ?? null,
      inspections: tenancy.inspections.map(({ id, kind, status }) => ({ id, kind, status })),
    })),
  }
}

// All lifecycle changes take the same locks, in order: agency (FOR SHARE), property, tenancy, inspection.
export async function lockPropertyRecords(tx: Prisma.TransactionClient, propertyId: string) {
  const [propAgency, tenancyAgencies] = await Promise.all([
    tx.property.findUnique({ where: { id: propertyId }, select: { agencyId: true } }),
    tx.tenancy.findMany({
      where: { propertyId, agencyId: { not: null } },
      select: { agencyId: true },
      distinct: ['agencyId'],
    }),
  ])
  const agencyIds = [...new Set([
    ...(propAgency?.agencyId ? [propAgency.agencyId] : []),
    ...tenancyAgencies.map((tenancy) => tenancy.agencyId!),
  ])].sort()
  for (const agencyId of agencyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
  }
  await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "propertyId" = ${propertyId} ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`
    SELECT i."id" FROM "Inspection" i JOIN "Tenancy" t ON i."tenancyId" = t."id"
    WHERE t."propertyId" = ${propertyId} ORDER BY i."id" FOR UPDATE OF i
  `
}
