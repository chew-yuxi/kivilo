import { recordedAmount } from '@/lib/tenancy-amounts'
import { db } from '@/lib/db'
import { actsAsAgent, agentTenancies, inspectionScope, leadTenancies, managedStandalonePropertyScope, managedTenancies, standalonePropertyScope, supportingDocumentTenancies } from '@/lib/auth'
import { inspectionWorkScope, tenancyWorkScope, type InspectionWorkFilters } from '@/lib/inspection-work'
import { listTenancies } from '@/lib/maintenance'
import { manageableProperty, propertyState } from '@/lib/property-management'
import { propertyLabel } from '@/lib/format'
import { currency } from '@/lib/country'
import { createDownloadUrl } from '@/lib/storage'
import { previousRoomNames } from '@/lib/starter-rooms'
import { listPropertyFloorPlans } from '@/lib/floor-plans'
import { Prisma, type InspectionStatus } from '@/generated/prisma'

/// Where a property is, read from the newest tenancy the viewer can see. A renewal is a
/// new tenancy on the same property, so the card follows the work in front of the agent;
/// the property page lists every term.
export type PropertyStage =
  | 'PRE_LEASE'
  | 'CHECK_IN_IN_PROGRESS'
  | 'CHECK_IN_AWAITING'
  | 'RUNNING'
  | 'CHECK_OUT_DUE'
  | 'CHECK_OUT_IN_PROGRESS'
  | 'CHECK_OUT_AWAITING'
  | 'ENDED'

const stageLabels: Record<PropertyStage, string> = {
  PRE_LEASE: 'Ready to lease',
  CHECK_IN_IN_PROGRESS: 'Check-in in progress',
  CHECK_IN_AWAITING: 'Check-in awaiting signatures',
  RUNNING: 'Tenancy running',
  CHECK_OUT_DUE: 'Check-out due',
  CHECK_OUT_IN_PROGRESS: 'Check-out in progress',
  CHECK_OUT_AWAITING: 'Check-out awaiting signatures',
  ENDED: 'Ended',
}

export const CHECK_OUT_NOTICE_DAYS = 30

type Report = { id: string; kind: 'CHECK_IN' | 'CHECK_OUT'; status: InspectionStatus; createdAt: Date }

export function propertyStage(reports: Report[], endDate: Date, now = new Date()): {
  stage: PropertyStage
  next: Report | null
} {
  const newest = (kind: Report['kind']) => reports
    .filter((report) => report.kind === kind)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
  const checkOut = newest('CHECK_OUT')
  if (checkOut) {
    return {
      stage: checkOut.status === 'COMPLETED' ? 'ENDED'
        : checkOut.status === 'AWAITING_SIGNATURE' ? 'CHECK_OUT_AWAITING' : 'CHECK_OUT_IN_PROGRESS',
      next: checkOut,
    }
  }
  const checkIn = newest('CHECK_IN')
  if (checkIn && checkIn.status !== 'COMPLETED') {
    return { stage: checkIn.status === 'AWAITING_SIGNATURE' ? 'CHECK_IN_AWAITING' : 'CHECK_IN_IN_PROGRESS', next: checkIn }
  }
  const due = endDate.getTime() - now.getTime() <= CHECK_OUT_NOTICE_DAYS * 86_400_000
  return { stage: due ? 'CHECK_OUT_DUE' : 'RUNNING', next: checkIn }
}

const shortDate = new Intl.DateTimeFormat('en-SG', { dateStyle: 'medium', timeZone: 'Asia/Singapore' })

/// The card's line under the address: what is next and who it waits on, where the
/// stage label alone would be vague. Null where the stage label says it all.
export function propertyNextStep(
  stage: PropertyStage,
  input: {
    kind: 'CHECK_IN' | 'CHECK_OUT' | null
    rooms: { total: number; reviewed: number }
    unsigned: string[]
    endDate: Date
  },
  now = new Date(),
): string | null {
  const report = input.kind === 'CHECK_OUT' ? 'Check-out' : 'Check-in'
  switch (stage) {
    case 'CHECK_IN_IN_PROGRESS':
    case 'CHECK_OUT_IN_PROGRESS':
      return input.rooms.total === 0
        ? `${report} started, no rooms yet`
        : `${report}: ${input.rooms.reviewed} of ${input.rooms.total} rooms reviewed`
    case 'CHECK_IN_AWAITING':
    case 'CHECK_OUT_AWAITING':
      return input.unsigned.length === 0 ? null : `Waiting on ${input.unsigned.join(' and ')} to sign`
    case 'CHECK_OUT_DUE':
      return input.endDate < now
        ? `Lease ended ${shortDate.format(input.endDate)}, check-out not started`
        : `Check-out due by ${shortDate.format(input.endDate)}`
    default:
      return null
  }
}

export type PropertyWorkFilters = Omit<InspectionWorkFilters, 'state' | 'status'> & {
  state?: 'active' | 'archived' | 'trash'
}

/// One row per property the viewer works, built from the same inspection scope as the
/// work list, so nothing appears or disappears compared with it. Recently deleted uses
/// the management scope, which is the only way to reach a trashed property.
export async function propertyWork(actorId: string, filters: PropertyWorkFilters = {}, now = new Date()) {
  const { state = 'active', ...narrow } = filters
  const where: Prisma.InspectionWhereInput = state === 'trash'
    ? {
      tenancy: {
        property: { AND: [{ trashedAt: { not: null } }, manageableProperty(actorId)] },
        ...(narrow.agencyId ? { agencyId: narrow.agencyId } : {}),
        ...(narrow.personal ? { agencyId: null } : {}),
        ...(narrow.assigneeId ? { agentId: narrow.assigneeId } : {}),
      },
    }
    : inspectionWorkScope(actorId, { ...narrow, state })
  const tenancyWhere: Prisma.TenancyWhereInput = state === 'trash'
    ? {
      property: { AND: [{ trashedAt: { not: null } }, manageableProperty(actorId)] },
      ...(narrow.agencyId ? { agencyId: narrow.agencyId } : {}),
      ...(narrow.personal ? { agencyId: null } : {}),
      ...(narrow.assigneeId ? { agentId: narrow.assigneeId } : {}),
    }
    : tenancyWorkScope(actorId, { ...narrow, state })
  const standaloneWhere: Prisma.PropertyWhereInput = {
    ...(state === 'trash'
      ? { AND: [managedStandalonePropertyScope(actorId), { trashedAt: { not: null } }] }
      : {
          AND: [
            standalonePropertyScope(actorId),
            state === 'archived' ? { archivedAt: { not: null } } : { archivedAt: null },
          ],
        }),
    ...(narrow.agencyId ? { agencyId: narrow.agencyId } : {}),
    ...(narrow.personal ? { agencyId: null } : {}),
    ...(narrow.assigneeId ? { createdById: narrow.assigneeId } : {}),
    ...(state !== 'trash' && (narrow.mine ?? !narrow.agencyId) ? { createdById: actorId } : {}),
  }

  const tenancyCardSelect = {
    id: true, startDate: true, endDate: true, createdAt: true, updatedAt: true,
    property: true, landlordId: true, tenantId: true,
    landlord: { select: { name: true } },
    tenant: { select: { name: true } },
    agency: { select: { name: true } },
    agent: { select: { name: true } },
  } satisfies Prisma.TenancySelect

  const [inspections, visibleTenancies, standaloneProperties] = await Promise.all([
    db.inspection.findMany({
      where,
      select: {
        id: true, kind: true, status: true, createdAt: true, conductedAt: true,
        tenancy: { select: tenancyCardSelect },
      },
    }),
    db.tenancy.findMany({
      where: tenancyWhere,
      select: tenancyCardSelect,
    }),
    db.property.findMany({
      where: standaloneWhere,
      include: {
        agency: { select: { name: true } },
        createdBy: { select: { name: true } },
        landlord: { select: { name: true } },
        listing: { select: { slug: true, published: true, _count: { select: { events: { where: { kind: 'VIEW' } }, enquiries: true } } } },
        _count: { select: { marketingAssets: true } },
        marketingAssets: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
          take: 3,
          select: { id: true, variant: true, storagePath: true, posterPath: true },
        },
      },
    }),
  ])
  const allTenancyIds = [
    ...new Set([
      ...inspections.map((row) => row.tenancy.id),
      ...visibleTenancies.map((row) => row.id),
    ]),
  ]
  const card = await cardDetails(actorId, inspections, allTenancyIds)

  type TenancyCardRow = (typeof visibleTenancies)[number] | (typeof inspections)[number]['tenancy']
  const byProperty = new Map<string, { tenancies: Map<string, TenancyCardRow>; inspections: typeof inspections }>()
  const ensureProperty = (propertyId: string) => {
    let entry = byProperty.get(propertyId)
    if (!entry) {
      entry = { tenancies: new Map(), inspections: [] }
      byProperty.set(propertyId, entry)
    }
    return entry
  }
  for (const inspection of inspections) {
    const entry = ensureProperty(inspection.tenancy.property.id)
    entry.inspections.push(inspection)
    entry.tenancies.set(inspection.tenancy.id, inspection.tenancy)
  }
  for (const tenancy of visibleTenancies) {
    const entry = ensureProperty(tenancy.property.id)
    if (!entry.tenancies.has(tenancy.id)) entry.tenancies.set(tenancy.id, tenancy)
  }

  const inspectionPropertyIds = [...byProperty.keys()]
  const [tenancyListingRows, standaloneCoverEntries] = await Promise.all([
    inspectionPropertyIds.length === 0
      ? []
      : db.property.findMany({
          where: { id: { in: inspectionPropertyIds } },
          select: {
            id: true,
            listing: { select: { slug: true, published: true, _count: { select: { events: { where: { kind: 'VIEW' } }, enquiries: true } } } },
            _count: { select: { marketingAssets: true } },
            marketingAssets: {
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
              take: 3,
              select: { variant: true, storagePath: true, posterPath: true },
            },
          },
        }),
    Promise.all(standaloneProperties.map(async (property) => {
      const preferred =
        property.marketingAssets.find((a) => a.variant === 'STAGED')
        ?? property.marketingAssets.find((a) => a.variant === 'ENHANCED')
        ?? property.marketingAssets[0]
      const url = preferred ? await createDownloadUrl(preferred.posterPath ?? preferred.storagePath) : null
      return [property.id, url] as const
    })),
  ])
  const standaloneCovers = new Map(standaloneCoverEntries)
  const tenancyMarketingMeta = new Map(await Promise.all(tenancyListingRows.map(async (row) => {
    const preferred =
      row.marketingAssets.find((a) => a.variant === 'STAGED')
      ?? row.marketingAssets.find((a) => a.variant === 'ENHANCED')
      ?? row.marketingAssets[0]
    return [row.id, {
      marketingPhotoCount: row._count.marketingAssets,
      listingSlug: row.listing?.slug ?? null,
      listingPublished: row.listing?.published ?? false,
      listingViews: row.listing?._count.events ?? 0,
      listingEnquiries: row.listing?._count.enquiries ?? 0,
      fallbackCover: preferred ? await createDownloadUrl(preferred.posterPath ?? preferred.storagePath) : null,
    }] as const
  })))

  const tenancyCards = [...byProperty.values()].map((entry) => {
    const rows = entry.inspections
    const current = [...entry.tenancies.values()].sort((a, b) =>
      b.startDate.getTime() - a.startDate.getTime() || b.createdAt.getTime() - a.createdAt.getTime())[0]
    const reports = rows.filter((row) => row.tenancy.id === current.id)
    const { stage, next } = propertyStage(reports, current.endDate, now)
    const lastActivity = rows.length > 0
      ? rows.reduce((latest, row) => {
          const at = row.conductedAt ?? row.createdAt
          return at > latest ? at : latest
        }, rows[0].createdAt)
      : (current.updatedAt ?? current.createdAt)
    const newestFirst = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const covered = newestFirst.find((row) => row.kind === 'CHECK_IN' && card.covers.has(row.id))
      ?? newestFirst.find((row) => card.covers.has(row.id))
    const meta = tenancyMarketingMeta.get(current.property.id)
    return {
      id: current.property.id,
      address: propertyLabel(current.property),
      country: current.property.country,
      state: propertyState(current.property),
      trashExpiresAt: current.property.trashExpiresAt?.toISOString() ?? null,
      tenancyId: current.id as string | null,
      landlord: current.landlord.name,
      tenant: current.tenant.name,
      agencyName: current.agency?.name ?? null,
      leadAgentName: current.agent?.name ?? null,
      startDate: current.startDate.toISOString() as string | null,
      endDate: current.endDate.toISOString() as string | null,
      coverUrl: covered ? card.covers.get(covered.id)! : (meta?.fallbackCover ?? null),
      stage,
      stageLabel: stageLabels[stage],
      ...nextAndWaiting(card, current, reports, stage, next, now),
      nextInspectionId: next?.id ?? null,
      nextInspectionKind: next?.kind ?? null,
      reports: rows.length,
      tenancies: entry.tenancies.size,
      marketingPhotoCount: meta?.marketingPhotoCount ?? 0,
      listingSlug: meta?.listingSlug ?? null,
      listingPublished: meta?.listingPublished ?? false,
      listingViews: meta?.listingViews ?? 0,
      listingEnquiries: meta?.listingEnquiries ?? 0,
      lastActivityAt: lastActivity.toISOString(),
    }
  })

  const standaloneCards = standaloneProperties.map((property) => {
    const photos = property._count.marketingAssets
    const listingLive = property.listing?.published ?? false
    const views = property.listing?._count.events ?? 0
    const nextStep = listingLive
      ? `Listing live, ${views} ${views === 1 ? 'view' : 'views'}`
      : photos > 0
        ? `${photos} marketing ${photos === 1 ? 'photo' : 'photos'}, ready to publish`
        : 'Add marketing photos, tenancy, or check-in'
    return {
      id: property.id,
      address: propertyLabel(property),
      country: property.country,
      state: propertyState(property),
      trashExpiresAt: property.trashExpiresAt?.toISOString() ?? null,
      tenancyId: null as string | null,
      landlord: property.landlord?.name ?? '',
      tenant: '',
      agencyName: property.agency?.name ?? null,
      leadAgentName: property.createdBy?.name ?? null,
      startDate: null as string | null,
      endDate: null as string | null,
      coverUrl: standaloneCovers.get(property.id) ?? null,
      stage: 'PRE_LEASE' as PropertyStage,
      stageLabel: stageLabels.PRE_LEASE,
      nextStep,
      attention: { openRepairs: 0, pendingUpdates: 0, depositAnswersMissing: 0 },
      nextInspectionId: null as string | null,
      nextInspectionKind: null as 'CHECK_IN' | 'CHECK_OUT' | null,
      reports: 0,
      tenancies: 0,
      marketingPhotoCount: photos,
      listingSlug: property.listing?.slug ?? null,
      listingPublished: listingLive,
      listingViews: views,
      listingEnquiries: property.listing?._count.enquiries ?? 0,
      lastActivityAt: property.updatedAt.toISOString(),
    }
  })

  return [...tenancyCards, ...standaloneCards].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
}

type WorkRow = {
  id: string
  kind: 'CHECK_IN' | 'CHECK_OUT'
  status: InspectionStatus
  tenancy: { id: string }
}

/// What the cards show beyond the stage, fetched for every listed report at once. Each
/// read is limited to reports already in the viewer's scope, and repair counts to the
/// terms whose repairs the viewer may open.
async function cardDetails(actorId: string, rows: WorkRow[], extraTenancyIds: string[] = []) {
  const ids = rows.map((row) => row.id)
  const tenancyIds = [...new Set([...rows.map((row) => row.tenancy.id), ...extraTenancyIds])]
  const ofStatus = (...statuses: InspectionStatus[]) =>
    rows.filter((row) => statuses.includes(row.status)).map((row) => row.id)
  const completedCheckOuts = rows
    .filter((row) => row.kind === 'CHECK_OUT' && row.status === 'COMPLETED').map((row) => row.id)
  const [covers, rooms, signatures, openable, updates, versions] = await Promise.all([
    ids.length === 0 ? [] : db.$queryRaw<{ inspectionId: string; storagePath: string; posterPath: string | null }[]>`
      SELECT DISTINCT ON (r."inspectionId") r."inspectionId", c."storagePath", c."posterPath"
      FROM "Capture" c JOIN "Room" r ON r."id" = c."roomId"
      WHERE r."inspectionId" IN (${Prisma.join(ids)}) AND c."kind" = 'PHOTO'
      ORDER BY r."inspectionId", r."order", c."createdAt"`,
    db.room.groupBy({
      by: ['inspectionId', 'status'],
      where: { inspectionId: { in: ofStatus('DRAFT', 'CAPTURING', 'PROCESSING', 'REVIEW', 'FAILED') } },
      _count: { _all: true },
    }),
    db.signature.findMany({
      where: { inspectionId: { in: ofStatus('AWAITING_SIGNATURE') } },
      select: { inspectionId: true, stakeholderId: true },
    }),
    tenancyIds.length === 0 ? [] : listTenancies(actorId, { tenancyIds }),
    db.reportAddendum.groupBy({
      by: ['inspectionId'],
      where: { inspectionId: { in: ids }, publishedAt: { not: null }, acknowledgedAt: null, disputedAt: null },
      _count: { _all: true },
    }),
    completedCheckOuts.length === 0 ? [] : db.$queryRaw<{ id: string; inspectionId: string; hasDeposit: boolean }[]>`
      SELECT DISTINCT ON ("inspectionId") "id", "inspectionId", ("snapshot" ? 'deposit') AS "hasDeposit"
      FROM "AssessmentVersion" WHERE "inspectionId" IN (${Prisma.join(completedCheckOuts)})
      ORDER BY "inspectionId", "version" DESC`,
  ])
  const repairTenancies = tenancyIds.filter((id) => openable.some((tenancy) => tenancy.id === id))
  const [repairs, responses] = await Promise.all([
    db.maintenanceCase.groupBy({
      by: ['tenancyId'],
      where: { tenancyId: { in: repairTenancies }, status: { notIn: ['RESOLVED', 'CLOSED_NO_ACTION'] } },
      _count: { _all: true },
    }),
    db.assessmentResponse.findMany({
      where: { assessmentVersionId: { in: versions.filter((row) => row.hasDeposit).map((row) => row.id) } },
      select: { assessmentVersionId: true, stakeholderId: true },
    }),
  ])

  const roomCounts = new Map<string, { total: number; reviewed: number }>()
  for (const row of rooms) {
    const counts = roomCounts.get(row.inspectionId) ?? { total: 0, reviewed: 0 }
    counts.total += row._count._all
    if (row.status === 'REVIEWED') counts.reviewed += row._count._all
    roomCounts.set(row.inspectionId, counts)
  }
  const signed = new Map<string, Set<string>>()
  for (const row of signatures) signed.set(row.inspectionId, (signed.get(row.inspectionId) ?? new Set()).add(row.stakeholderId))
  // A version from before deposits were frozen has no statement to answer.
  const depositAnswers = new Map(versions.filter((row) => row.hasDeposit).map((row) => {
    const answered = new Set(responses.filter((each) => each.assessmentVersionId === row.id).map((each) => each.stakeholderId))
    return [row.inspectionId, (landlordId: string, tenantId: string) =>
      new Set([landlordId, tenantId].filter((id) => !answered.has(id))).size] as const
  }))

  return {
    covers: new Map(await Promise.all(covers.map(async (row) =>
      [row.inspectionId, await createDownloadUrl(row.posterPath ?? row.storagePath)] as const))),
    rooms: roomCounts,
    signatures: signed,
    openRepairs: new Map(repairs.map((row) => [row.tenancyId, row._count._all])),
    pendingUpdates: new Map(updates.map((row) => [row.inspectionId, row._count._all])),
    depositAnswers,
  }
}

/// Properties where this account may start a new tenancy: those whose tenancies it
/// manages (the lead, or an agency owner or manager), never through an old report
/// grant, and not archived or recently deleted. `createInspection` rechecks the same
/// rule under the property lock; this list is only what the picker offers.
export async function startableProperties(actorId: string) {
  const properties = await db.property.findMany({
    where: {
      trashedAt: null,
      archivedAt: null,
      OR: [
        { tenancies: { some: managedTenancies(actorId) } },
        standalonePropertyScope(actorId),
      ],
    },
    select: {
      id: true, line1: true, unit: true, postalCode: true, type: true, country: true,
      agency: { select: { id: true, name: true } },
      landlord: { select: { name: true, email: true } },
      tenancies: {
        where: managedTenancies(actorId),
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: {
          endDate: true,
          landlord: { select: { name: true, email: true } },
          tenant: { select: { name: true } },
          agency: { select: { id: true, name: true } },
          inspections: {
            where: { kind: 'CHECK_IN' },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { furnishingLevel: true },
          },
        },
      },
    },
  })
  const propertyIds = properties.map((property) => property.id)
  const [rooms, completedCheckOuts] = await Promise.all([
    previousRoomNames(db, propertyIds, actorId),
    propertyIds.length === 0
      ? []
      : db.inspection.findMany({
        where: {
          AND: [
            inspectionScope(actorId),
            { kind: 'CHECK_OUT', status: 'COMPLETED', tenancy: { propertyId: { in: propertyIds } } },
          ],
        },
        orderBy: [{ conductedAt: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          conductedAt: true,
          createdAt: true,
          tenancy: { select: { propertyId: true } },
          rooms: {
            select: {
              _count: { select: { captures: { where: { kind: 'PHOTO', processedAt: { not: null } } } } },
            },
          },
        },
      }),
  ])
  const latestCheckOutByProperty = new Map<string, { id: string; date: string; photoCount: number }>()
  for (const checkOut of completedCheckOuts) {
    const propertyId = checkOut.tenancy.propertyId
    if (latestCheckOutByProperty.has(propertyId)) continue
    const date = (checkOut.conductedAt ?? checkOut.createdAt).toISOString().slice(0, 10)
    const photoCount = checkOut.rooms.reduce((sum, room) => sum + room._count.captures, 0)
    latestCheckOutByProperty.set(propertyId, { id: checkOut.id, date, photoCount })
  }
  return properties.map((property) => {
    const latest = property.tenancies[0] ?? null
    const lastCheckOut = latestCheckOutByProperty.get(property.id) ?? null
    return {
      id: property.id,
      address: propertyLabel(property),
      propertyType: property.type,
      /// A new tenancy at this property is in its country and currency.
      country: property.country,
      currency: currency(property.country),
      agencyId: latest?.agency?.id ?? property.agency?.id ?? null,
      agencyName: latest?.agency?.name ?? property.agency?.name ?? null,
      lastTenant: latest?.tenant.name ?? '',
      /// Offered as the new tenancy's landlord; `sameLandlord` links exactly this person.
      lastLandlord: latest
        ? { name: latest.landlord.name, email: latest.landlord.email }
        : property.landlord
          ? { name: property.landlord.name, email: property.landlord.email }
          : null,
      lastEndDate: latest ? latest.endDate.toISOString().slice(0, 10) : '',
      furnishingLevel: latest?.inspections[0]?.furnishingLevel ?? null,
      rooms: rooms.get(property.id) ?? [],
      /// Additive metadata for starting an as-is check-in from the latest completed check-out.
      latestCompletedCheckOutId: lastCheckOut?.id ?? null,
      latestCompletedCheckOutDate: lastCheckOut?.date ?? null,
      latestCompletedCheckOutPhotoCount: lastCheckOut?.photoCount ?? 0,
    }
  }).sort((a, b) => a.address.localeCompare(b.address))
}

type CardDetails = Awaited<ReturnType<typeof cardDetails>>
type CurrentTerm = {
  id: string; endDate: Date; landlordId: string; tenantId: string
  landlord: { name: string }; tenant: { name: string }
}

/// The next step and what is waiting at a property, for its card and its page alike.
function nextAndWaiting(
  card: CardDetails,
  current: CurrentTerm,
  reports: WorkRow[],
  stage: PropertyStage,
  next: { id: string; kind: 'CHECK_IN' | 'CHECK_OUT' } | null,
  now: Date,
) {
  const signed = next ? card.signatures.get(next.id) ?? new Set<string>() : new Set<string>()
  const checkOut = reports.find((row) => row.kind === 'CHECK_OUT' && row.status === 'COMPLETED')
  return {
    nextStep: propertyNextStep(stage, {
      kind: next?.kind ?? null,
      rooms: next ? card.rooms.get(next.id) ?? { total: 0, reviewed: 0 } : { total: 0, reviewed: 0 },
      unsigned: [
        ...(signed.has(current.landlordId) ? [] : [current.landlord.name]),
        ...(signed.has(current.tenantId) || current.tenantId === current.landlordId ? [] : [current.tenant.name]),
      ],
      endDate: current.endDate,
    }, now),
    attention: {
      openRepairs: card.openRepairs.get(current.id) ?? 0,
      pendingUpdates: reports.reduce((sum, row) => sum + (card.pendingUpdates.get(row.id) ?? 0), 0),
      depositAnswersMissing: checkOut ? card.depositAnswers.get(checkOut.id)?.(current.landlordId, current.tenantId) ?? 0 : 0,
    },
  }
}

/// Everything at one address the viewer works: every term, newest first, with the
/// reports in each that they can open, and which linked screens they may open.
export async function propertyOverview(propertyId: string, actorId: string, now = new Date()) {
  const termSelect = {
    id: true, startDate: true, endDate: true, createdAt: true, monthlyRent: true, deposit: true, monthlyRentEntered: true, depositEntered: true,
    landlordId: true, tenantId: true,
    tenant: { select: { name: true, email: true } },
    landlord: { select: { name: true, email: true } },
    agency: { select: { name: true } },
    agent: { select: { name: true } },
  } satisfies Prisma.TenancySelect

  const [property, inspections, visibleTenancies, standaloneMatch, marketingCount, listingSummary, latestLandlordInvite, latestTenantInvite] = await Promise.all([
    db.property.findUnique({
      where: { id: propertyId },
      include: {
        agency: { select: { id: true, name: true } },
        landlord: { select: { id: true, name: true, email: true } },
      },
    }),
    db.inspection.findMany({
      where: {
        AND: [
          { tenancy: { propertyId } },
          {
            OR: [
              inspectionScope(actorId),
              { tenancy: { AND: [managedTenancies(actorId), { property: { trashedAt: null } }] } },
              { tenancy: { property: { trashedAt: { not: null }, AND: [manageableProperty(actorId)] } } },
            ],
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, kind: true, status: true, createdAt: true, conductedAt: true,
        tenancy: { select: termSelect },
      },
    }),
    db.tenancy.findMany({
      where: {
        propertyId,
        OR: [
          actsAsAgent(actorId),
          { AND: [managedTenancies(actorId), { property: { trashedAt: null } }] },
          { property: { trashedAt: { not: null }, AND: [manageableProperty(actorId)] } },
        ],
      },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      select: termSelect,
    }),
    db.property.findFirst({
      where: { id: propertyId, OR: [standalonePropertyScope(actorId), managedStandalonePropertyScope(actorId)] },
      select: { id: true },
    }),
    db.marketingAsset.count({ where: { propertyId } }),
    db.propertyListing.findUnique({
      where: { propertyId },
      select: {
        id: true,
        slug: true,
        published: true,
        listingType: true,
        askingPrice: true,
        _count: { select: { events: { where: { kind: 'VIEW' } }, enquiries: true } },
      },
    }),
    db.propertyEvent.findFirst({
      where: { propertyId, kind: 'LANDLORD_INVITED' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, detail: true },
    }),
    db.propertyEvent.findFirst({
      where: { propertyId, kind: 'TENANT_INVITED' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, detail: true },
    }),
  ])
  if (!property || (inspections.length === 0 && visibleTenancies.length === 0 && !standaloneMatch)) {
    throw new Error('Property not found')
  }

  const invitedEmail = typeof (latestLandlordInvite?.detail as { email?: unknown } | null)?.email === 'string'
    ? (latestLandlordInvite!.detail as { email: string }).email
    : null
  const invitedTenantEmail = typeof (latestTenantInvite?.detail as { email?: unknown } | null)?.email === 'string'
    ? (latestTenantInvite!.detail as { email: string }).email
    : null

  if (inspections.length === 0 && visibleTenancies.length === 0) {
    const floorPlanData = property.trashedAt
      ? { floorPlans: [], canEdit: false }
      : await listPropertyFloorPlans(propertyId, actorId).catch(() => ({ floorPlans: [], canEdit: false }))
    const listingLive = listingSummary?.published ?? false
    const views = listingSummary?._count.events ?? 0
    return {
      id: property.id,
      address: propertyLabel(property),
      line1: property.line1,
      unit: property.unit,
      postalCode: property.postalCode,
      propertyType: property.type,
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      areaSqft: property.areaSqft,
      agencyId: property.agencyId,
      agencyName: property.agency?.name ?? null,
      landlordId: property.landlord?.id ?? null,
      landlordName: property.landlord?.name ?? null,
      landlordEmail: property.landlord?.email ?? null,
      canInviteLandlord: !property.trashedAt && !property.archivedAt && Boolean(property.landlord?.email),
      landlordInvitedAt: property.landlord?.email && invitedEmail === property.landlord.email && latestLandlordInvite
        ? latestLandlordInvite.createdAt.toISOString()
        : null,
      tenantName: null,
      tenantEmail: null,
      canInviteTenant: false,
      tenantInvitedAt: null,
      country: property.country,
      currency: currency(property.country),
      state: propertyState(property),
      stage: 'PRE_LEASE' as PropertyStage,
      stageLabel: stageLabels.PRE_LEASE,
      nextStep: listingLive
        ? `Listing live, ${views} ${views === 1 ? 'view' : 'views'}`
        : marketingCount > 0
          ? `${marketingCount} marketing ${marketingCount === 1 ? 'photo' : 'photos'}, ready to publish`
          : 'Add marketing photos, tenancy, or check-in',
      attention: { openRepairs: 0, pendingUpdates: 0, depositAnswersMissing: 0 },
      nextInspectionId: null as string | null,
      nextInspectionKind: null as 'CHECK_IN' | 'CHECK_OUT' | null,
      floorPlans: floorPlanData.floorPlans,
      canEditFloorPlans: floorPlanData.canEdit,
      canOpenTimeline: false,
      canOpenMarketing: !property.trashedAt,
      canEditPropertyDetails: !property.trashedAt,
      propertyDetailsLockedReason: property.trashedAt ? 'Restore this property before editing its details.' : null,
      marketingPhotoCount: marketingCount,
      listing: listingSummary
        ? {
            id: listingSummary.id,
            slug: listingSummary.slug,
            published: listingSummary.published,
            listingType: listingSummary.listingType,
            askingPrice: listingSummary.askingPrice,
            views: listingSummary._count.events,
            enquiries: listingSummary._count.enquiries,
          }
        : null,
      terms: [],
    }
  }
  const propertyDetailsFrozen = await db.inspection.count({ where: {
    tenancy: { propertyId }, status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
  } }) > 0

  // Repairs, assets and the timeline are tenancy screens with their own rule
  // (`tenancyScope`, which keeps ended terms for their agents), so each term says
  // whether it can be opened rather than failing when tapped.
  const openable = new Map((await listTenancies(actorId, { propertyId })).map((row) => [row.id, row]))
  // Documents also exist before signing and after a term ends. Do not reuse the
  // running-tenancy permission used by repairs, or an exact inspection grant.
  const documentTenancies = new Set((await db.tenancy.findMany({
    where: { propertyId, AND: [supportingDocumentTenancies(actorId)] }, select: { id: true },
  })).map((tenancy) => tenancy.id))
  const editableTenancies = new Set((await db.tenancy.findMany({
    where: { propertyId, AND: [actsAsAgent(actorId)] }, select: { id: true },
  })).map((tenancy) => tenancy.id))
  // The same rule as createRenewal: a running term its lead or agency manager works, not yet renewed.
  const renewableTenancies = new Set((await db.tenancy.findMany({
    where: { propertyId, renewedAs: { is: null }, AND: [leadTenancies(actorId), agentTenancies(actorId, now)] },
    select: { id: true },
  })).map((tenancy) => tenancy.id))
  const terms = new Map<string, (typeof visibleTenancies)[number]>()
  for (const tenancy of visibleTenancies) terms.set(tenancy.id, tenancy)
  for (const inspection of inspections) {
    if (!terms.has(inspection.tenancy.id)) terms.set(inspection.tenancy.id, inspection.tenancy)
  }
  const ordered = [...terms.values()].sort((a, b) =>
    b.startDate.getTime() - a.startDate.getTime() || b.createdAt.getTime() - a.createdAt.getTime())
  const currentReports = inspections.filter((row) => row.tenancy.id === ordered[0].id)
  const { stage, next } = propertyStage(currentReports, ordered[0].endDate, now)
  const [card, floorPlanData, priorReportRows] = await Promise.all([
    cardDetails(actorId, currentReports, ordered.map((term) => term.id)),
    property.trashedAt
      ? { floorPlans: [], canEdit: false }
      : listPropertyFloorPlans(propertyId, actorId).catch(() => ({ floorPlans: [], canEdit: false })),
    documentTenancies.size === 0
      ? []
      : db.supportingDocumentRequest.findMany({
          where: { tenancyId: { in: [...documentTenancies] }, kind: 'PRIOR_CONDITION_REPORT' },
          select: { tenancyId: true, _count: { select: { files: { where: { submittedAt: { not: null } } } } } },
        }),
  ])
  const priorReportCounts = new Map(priorReportRows.map((row) => [row.tenancyId, row._count.files]))

  return {
    id: property.id,
    address: propertyLabel(property),
    line1: property.line1,
    unit: property.unit,
    postalCode: property.postalCode,
    propertyType: property.type,
    /// Never changes. Each term's rent and deposit are in its `currency`.
    country: property.country,
    currency: currency(property.country),
    state: propertyState(property),
    stage,
    stageLabel: stageLabels[stage],
    ...nextAndWaiting(card, ordered[0], currentReports, stage, next, now),
    nextInspectionId: next?.id ?? null,
    nextInspectionKind: next?.kind ?? null,
    floorPlans: floorPlanData.floorPlans,
    canEditFloorPlans: floorPlanData.canEdit,
    canOpenTimeline: openable.size > 0,
    canOpenMarketing: editableTenancies.size > 0 && !property.trashedAt,
    canEditPropertyDetails: !property.trashedAt && editableTenancies.has(ordered[0].id) && !propertyDetailsFrozen,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    areaSqft: property.areaSqft,
    agencyId: property.agencyId,
    agencyName: ordered[0].agency?.name ?? property.agency?.name ?? null,
    landlordId: ordered[0].landlordId,
    landlordName: ordered[0].landlord.name,
    landlordEmail: editableTenancies.has(ordered[0].id)
      ? ordered[0].landlord.email
      : null,
    canInviteLandlord: !property.trashedAt && !property.archivedAt && editableTenancies.has(ordered[0].id)
      && Boolean(ordered[0].landlord.email),
    landlordInvitedAt: editableTenancies.has(ordered[0].id)
      && Boolean(ordered[0].landlord.email)
      && invitedEmail === ordered[0].landlord.email
      && latestLandlordInvite
      ? latestLandlordInvite.createdAt.toISOString()
      : null,
    tenantName: ordered[0].tenant.name,
    tenantEmail: editableTenancies.has(ordered[0].id)
      ? ordered[0].tenant.email
      : null,
    canInviteTenant: !property.trashedAt && !property.archivedAt && editableTenancies.has(ordered[0].id)
      && Boolean(ordered[0].tenant.email),
    tenantInvitedAt: editableTenancies.has(ordered[0].id)
      && Boolean(ordered[0].tenant.email)
      && invitedTenantEmail === ordered[0].tenant.email
      && latestTenantInvite
      ? latestTenantInvite.createdAt.toISOString()
      : null,
    marketingPhotoCount: marketingCount,
    listing: listingSummary
      ? {
          id: listingSummary.id,
          slug: listingSummary.slug,
          published: listingSummary.published,
          listingType: listingSummary.listingType,
          askingPrice: listingSummary.askingPrice,
          views: listingSummary._count.events,
          enquiries: listingSummary._count.enquiries,
        }
      : null,
    propertyDetailsLockedReason: property.trashedAt
      ? 'Restore this property before editing its details.'
      : !editableTenancies.has(ordered[0].id)
        ? 'Only an agent working this tenancy can edit the property details.'
        : propertyDetailsFrozen ? 'Property details are fixed because a report was sent for signature.' : null,
    terms: ordered.map((term) => {
      const fullAccess = editableTenancies.has(term.id)
      const termReports = inspections.filter((row) => row.tenancy.id === term.id)
      const hasCheckIn = termReports.some((row) => row.kind === 'CHECK_IN')
      const hasCheckOut = termReports.some((row) => row.kind === 'CHECK_OUT')
      const detailsFrozen = termReports.some((inspection) =>
        inspection.status === 'AWAITING_SIGNATURE' || inspection.status === 'COMPLETED')
      return {
        tenancyId: term.id,
        canStartCheckIn: fullAccess && !property.archivedAt && !property.trashedAt && !hasCheckIn,
        canStartCheckOut: fullAccess && !property.archivedAt && !property.trashedAt && !hasCheckOut,
        canRenew: term.id === ordered[0].id && term.startDate <= now && !property.archivedAt && !property.trashedAt
          && renewableTenancies.has(term.id),
        startCheckOutFrom: fullAccess && !property.archivedAt && !property.trashedAt && !hasCheckOut
          ? termReports.find((row) => row.kind === 'CHECK_IN' && row.status === 'COMPLETED')?.id ?? null
          : null,
        startDate: term.startDate.toISOString(),
        endDate: term.endDate.toISOString(),
        tenant: term.tenant.name,
        landlord: term.landlord.name,
        landlordEmail: fullAccess ? term.landlord.email : null,
        tenantEmail: fullAccess ? term.tenant.email : null,
        monthlyRent: fullAccess ? recordedAmount(term.monthlyRent, term.monthlyRentEntered) ?? '' : null,
        deposit: fullAccess ? recordedAmount(term.deposit, term.depositEntered) ?? '' : null,
        canEditDetails: fullAccess && !detailsFrozen,
        detailsLockedReason: !fullAccess
          ? 'Only an agent working this tenancy can edit these details.'
          : detailsFrozen ? 'These details are fixed because a report was sent for signature.' : null,
        agencyName: term.agency?.name ?? null,
        leadAgentName: term.agent?.name ?? null,
        canOpenDocuments: documentTenancies.has(term.id),
        priorConditionReportCount: priorReportCounts.get(term.id) ?? 0,
        /// The same shape as GET /api/v1/tenancies, for the repairs and assets screen.
        tenancy: openable.get(term.id) ?? null,
        reports: termReports.map((row) => ({
          id: row.id,
          kind: row.kind,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          conductedAt: row.conductedAt?.toISOString() ?? null,
        })),
      }
    }),
  }
}
