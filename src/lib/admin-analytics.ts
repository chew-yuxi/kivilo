import { requireAdmin } from '@/lib/admin'
import { db } from '@/lib/db'
import type { Prisma } from '@/generated/prisma'

const INTERNAL_TEST_DOMAINS = ['@nottoosweetlabs.com'] as const
const INTERNAL_OWNER_BASE_EMAILS = ['ixuyixuy@gmail.com', 'yuxi.chew.94@gmail.com'] as const

function canonicalBaseEmail(email: string): string {
  const lower = email.trim().toLowerCase()
  const at = lower.indexOf('@')
  if (at <= 0) return lower
  const local = lower.slice(0, at)
  const domain = lower.slice(at + 1)
  const plus = local.indexOf('+')
  return `${plus >= 0 ? local.slice(0, plus) : local}@${domain}`
}

/// Identifies internal founder, QA, and Apple/Google store review accounts so weekly
/// product briefs reflect genuine agent usage instead of test noise.
export function isExcludedAnalyticsEmail(email: string | null | undefined): boolean {
  if (!email) return false
  const lower = email.trim().toLowerCase()
  if (INTERNAL_TEST_DOMAINS.some((suffix) => lower.endsWith(suffix))) return true
  const adminBases = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .map(canonicalBaseEmail)
  const excludedBases = new Set<string>([...INTERNAL_OWNER_BASE_EMAILS, ...adminBases])
  return excludedBases.has(canonicalBaseEmail(lower))
}

function excludedStakeholderWhere(): Prisma.StakeholderWhereInput {
  const bases = new Set<string>([
    ...INTERNAL_OWNER_BASE_EMAILS,
    ...(process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
      .map(canonicalBaseEmail),
  ])
  const orFilters: Prisma.StakeholderWhereInput[] = INTERNAL_TEST_DOMAINS.map((suffix) => ({
    email: { endsWith: suffix, mode: 'insensitive' },
  }))
  for (const base of bases) {
    const [local, domain] = base.split('@')
    if (!local || !domain) continue
    orFilters.push({ email: { equals: base, mode: 'insensitive' } })
    orFilters.push({
      AND: [
        { email: { startsWith: `${local}+`, mode: 'insensitive' } },
        { email: { endsWith: `@${domain}`, mode: 'insensitive' } },
      ],
    })
  }
  return { OR: orFilters }
}

export type AnonymizedReviewMetrics = {
  periodDays: number
  generatedAt: string
  excludedInternalAccounts?: number
  usage: {
    activeUsers7d: number
    activeUsers30d: number
    platformEvents7d: Record<string, number>
    actionEvents7d: Record<string, number>
  }
  funnel30d: {
    inspectionsCreated: number
    withCaptures: number
    reviewed: number
    sent: number
    completed: number
  }
  compliance30d?: {
    ceaAgreements30d: number
    ceaChecklists30d: number
    cddCases30d: number
    cddCompleted30d: number
  }
  marketing: {
    propertiesWithPhotos: number
    originalsTotal: number
    enhancedTotal: number
    stagedTotal: number
    stagedByStyle: Record<string, number>
    stagedByTier: Record<string, number>
    publishedListings: number
    listingViews30d: number
    listingEnquiries30d: number
  }
  support: {
    openCases: number
    pendingCases: number
    needsStaffReply: number
    resolved30d: number
    casesOpened30d: number
    aiResolved30d: number
    aiSelfServeRatePct: number
    handoffReasons30d: Record<string, number>
    recentSubjectsAnonymized: string[]
  }
  topErrors7d: Array<{
    source: string
    name: string
    count: number
  }>
}

function redactPotentialPii(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b[689]\d{7}\b/g, '[phone]')
    .replace(/\b\d{6}\b/g, '[postal]')
    .slice(0, 72)
}

export async function collectAnonymizedMetricsForReview(
  periodDays = 7,
  now = new Date(),
): Promise<AnonymizedReviewMetrics> {
  const sincePeriod = new Date(now.getTime() - periodDays * 86_400_000)
  const since30d = new Date(now.getTime() - 30 * 86_400_000)

  const excludedRows = await db.stakeholder.findMany({
    where: excludedStakeholderWhere(),
    select: { id: true },
  })
  const excludedIds = excludedRows.map((row) => row.id)
  const notExcludedUser = excludedIds.length > 0 ? { notIn: excludedIds } : undefined
  const notExcludedInspection: Prisma.InspectionWhereInput =
    excludedIds.length > 0
      ? {
          AND: [
            { OR: [{ conductedById: null }, { conductedById: { notIn: excludedIds } }] },
            { tenancy: { agentId: { notIn: excludedIds } } },
          ],
        }
      : {}
  const notExcludedMarketing: Prisma.MarketingAssetWhereInput =
    excludedIds.length > 0
      ? { OR: [{ uploadedById: null }, { uploadedById: { notIn: excludedIds } }] }
      : {}
  const notExcludedError: Prisma.ErrorEventWhereInput =
    excludedIds.length > 0
      ? { OR: [{ stakeholderId: null }, { stakeholderId: { notIn: excludedIds } }] }
      : {}
  const notExcludedProperty: Prisma.PropertyWhereInput =
    excludedIds.length > 0
      ? {
          trashedAt: null,
          AND: [
            { OR: [{ landlordId: null }, { landlordId: { notIn: excludedIds } }] },
            { tenancies: { none: { agentId: { in: excludedIds } } } },
          ],
        }
      : { trashedAt: null }

  const [
    usersPeriod,
    users30d,
    platforms7dRaw,
    actionEventsRaw,
    created30d,
    captured30d,
    reviewed30d,
    sent30d,
    completed30d,
    ceaAgreements30d,
    ceaChecklists30d,
    cddCases30d,
    cddCompleted30d,
    propsWithPhotos,
    variantsRaw,
    stylesRaw,
    tiersRaw,
    publishedListings,
    listingViews30d,
    listingEnquiries30d,
    openCases,
    pendingCases,
    needsStaffReply,
    resolved30d,
    casesOpened30d,
    aiResolved30d,
    handoffsRaw,
    recentCases,
    errors7dRaw,
  ] = await Promise.all([
    db.productEvent.findMany({
      where: { createdAt: { gte: sincePeriod }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
      distinct: ['stakeholderId'],
      select: { stakeholderId: true },
    }),
    db.productEvent.findMany({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
      distinct: ['stakeholderId'],
      select: { stakeholderId: true },
    }),
    db.productEvent.groupBy({
      by: ['source'],
      where: { createdAt: { gte: sincePeriod }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
      _count: true,
    }),
    db.productEvent.groupBy({
      by: ['name'],
      where: { createdAt: { gte: sincePeriod }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
      _count: true,
    }),
    db.inspection.count({ where: { createdAt: { gte: since30d }, ...notExcludedInspection } }),
    db.inspection.count({
      where: {
        createdAt: { gte: since30d },
        ...notExcludedInspection,
        rooms: { some: { captures: { some: {} } } },
      },
    }),
    db.inspection.count({
      where: {
        createdAt: { gte: since30d },
        ...notExcludedInspection,
        OR: [{ rooms: { some: { status: 'REVIEWED' } } }, { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } }],
      },
    }),
    db.inspection.count({
      where: {
        createdAt: { gte: since30d },
        ...notExcludedInspection,
        status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
      },
    }),
    db.inspection.count({
      where: { createdAt: { gte: since30d }, ...notExcludedInspection, status: 'COMPLETED' },
    }),
    db.ceaAgencyAgreement.count({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { agentId: notExcludedUser } : {}) },
    }),
    db.ceaRentalChecklist.count({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { agentId: notExcludedUser } : {}) },
    }),
    db.cddCase.count({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { agentId: notExcludedUser } : {}) },
    }),
    db.cddCase.count({
      where: {
        completedAt: { gte: since30d },
        status: 'COMPLETE',
        ...(notExcludedUser ? { agentId: notExcludedUser } : {}),
      },
    }),
    db.marketingAsset.findMany({
      where: { property: { trashedAt: null }, ...notExcludedMarketing },
      distinct: ['propertyId'],
      select: { propertyId: true },
    }),
    db.marketingAsset.groupBy({ by: ['variant'], where: notExcludedMarketing, _count: true }),
    db.marketingAsset.groupBy({
      by: ['stagingStyle'],
      where: { variant: 'STAGED', stagingStyle: { not: null }, ...notExcludedMarketing },
      _count: true,
    }),
    db.marketingAsset.groupBy({
      by: ['qualityTier'],
      where: { variant: 'STAGED', ...notExcludedMarketing },
      _count: true,
    }),
    db.propertyListing.count({ where: { published: true, property: notExcludedProperty } }),
    db.listingEvent.count({
      where: { createdAt: { gte: since30d }, kind: 'VIEW', listing: { property: notExcludedProperty } },
    }),
    db.listingEnquiry.count({
      where: { createdAt: { gte: since30d }, listing: { property: notExcludedProperty } },
    }),
    db.supportCase.count({
      where: { status: 'OPEN', ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
    }),
    db.supportCase.count({
      where: { status: 'PENDING', ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
    }),
    db.supportCase.count({
      where: {
        status: 'OPEN',
        assistantHandedOffAt: { not: null },
        ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}),
      },
    }),
    db.supportCase.count({
      where: { resolvedAt: { gte: since30d }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
    }),
    db.supportCase.count({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
    }),
    db.supportCase.count({
      where: {
        createdAt: { gte: since30d },
        assistantHandedOffAt: null,
        messages: { some: { author: 'ASSISTANT' } },
        ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}),
      },
    }),
    db.supportCase.groupBy({
      by: ['handoffReason'],
      where: {
        createdAt: { gte: since30d },
        handoffReason: { not: null },
        ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}),
      },
      _count: true,
    }),
    db.supportCase.findMany({
      where: { createdAt: { gte: since30d }, ...(notExcludedUser ? { stakeholderId: notExcludedUser } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { subject: true },
    }),
    db.errorEvent.groupBy({
      by: ['source', 'name'],
      where: { createdAt: { gte: sincePeriod }, ...notExcludedError },
      _count: true,
      orderBy: { _count: { id: 'desc' } },
      take: 8,
    }),
  ])

  const platformEvents7d: Record<string, number> = {}
  for (const row of platforms7dRaw) platformEvents7d[row.source] = row._count

  const actionEvents7d: Record<string, number> = {}
  for (const row of actionEventsRaw) actionEvents7d[row.name] = row._count

  const variantCount = (v: string) => variantsRaw.find((r) => r.variant === v)?._count ?? 0

  const stagedByStyle: Record<string, number> = {}
  for (const row of stylesRaw) {
    if (row.stagingStyle) stagedByStyle[row.stagingStyle] = row._count
  }

  const stagedByTier: Record<string, number> = {}
  for (const row of tiersRaw) {
    stagedByTier[row.qualityTier] = row._count
  }

  const handoffReasons30d: Record<string, number> = {}
  for (const row of handoffsRaw) {
    if (row.handoffReason) handoffReasons30d[row.handoffReason] = row._count
  }

  const aiSelfServeRatePct =
    casesOpened30d > 0 ? Math.round((aiResolved30d / casesOpened30d) * 100) : 100

  return {
    periodDays,
    generatedAt: now.toISOString(),
    excludedInternalAccounts: excludedIds.length,
    usage: {
      activeUsers7d: usersPeriod.length,
      activeUsers30d: users30d.length,
      platformEvents7d,
      actionEvents7d,
    },
    funnel30d: {
      inspectionsCreated: created30d,
      withCaptures: captured30d,
      reviewed: reviewed30d,
      sent: sent30d,
      completed: completed30d,
    },
    compliance30d: {
      ceaAgreements30d,
      ceaChecklists30d,
      cddCases30d,
      cddCompleted30d,
    },
    marketing: {
      propertiesWithPhotos: propsWithPhotos.length,
      originalsTotal: variantCount('ORIGINAL'),
      enhancedTotal: variantCount('ENHANCED'),
      stagedTotal: variantCount('STAGED'),
      stagedByStyle,
      stagedByTier,
      publishedListings,
      listingViews30d,
      listingEnquiries30d,
    },
    support: {
      openCases,
      pendingCases,
      needsStaffReply,
      resolved30d,
      casesOpened30d,
      aiResolved30d,
      aiSelfServeRatePct,
      handoffReasons30d,
      recentSubjectsAnonymized: recentCases.map((c) => redactPotentialPii(c.subject)),
    },
    topErrors7d: errors7dRaw.map((e) => ({
      source: e.source,
      name: e.name,
      count: e._count,
    })),
  }
}

export async function adminExpandedAnalytics(now = new Date()) {
  await requireAdmin()
  return collectAnonymizedMetricsForReview(7, now)
}
