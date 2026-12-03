import { requireAdmin } from '@/lib/admin'
import { db } from '@/lib/db'

export type AnonymizedReviewMetrics = {
  periodDays: number
  generatedAt: string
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
      where: { createdAt: { gte: sincePeriod } },
      distinct: ['stakeholderId'],
      select: { stakeholderId: true },
    }),
    db.productEvent.findMany({
      where: { createdAt: { gte: since30d } },
      distinct: ['stakeholderId'],
      select: { stakeholderId: true },
    }),
    db.productEvent.groupBy({
      by: ['source'],
      where: { createdAt: { gte: sincePeriod } },
      _count: true,
    }),
    db.productEvent.groupBy({
      by: ['name'],
      where: { createdAt: { gte: sincePeriod } },
      _count: true,
    }),
    db.inspection.count({ where: { createdAt: { gte: since30d } } }),
    db.inspection.count({
      where: { createdAt: { gte: since30d }, rooms: { some: { captures: { some: {} } } } },
    }),
    db.inspection.count({
      where: {
        createdAt: { gte: since30d },
        OR: [{ rooms: { some: { status: 'REVIEWED' } } }, { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } }],
      },
    }),
    db.inspection.count({
      where: { createdAt: { gte: since30d }, status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } },
    }),
    db.inspection.count({ where: { createdAt: { gte: since30d }, status: 'COMPLETED' } }),
    db.marketingAsset.findMany({
      where: { property: { trashedAt: null } },
      distinct: ['propertyId'],
      select: { propertyId: true },
    }),
    db.marketingAsset.groupBy({ by: ['variant'], _count: true }),
    db.marketingAsset.groupBy({
      by: ['stagingStyle'],
      where: { variant: 'STAGED', stagingStyle: { not: null } },
      _count: true,
    }),
    db.marketingAsset.groupBy({
      by: ['qualityTier'],
      where: { variant: 'STAGED' },
      _count: true,
    }),
    db.propertyListing.count({ where: { published: true, property: { trashedAt: null } } }),
    db.listingEvent.count({ where: { createdAt: { gte: since30d }, kind: 'VIEW' } }),
    db.listingEnquiry.count({ where: { createdAt: { gte: since30d } } }),
    db.supportCase.count({ where: { status: 'OPEN' } }),
    db.supportCase.count({ where: { status: 'PENDING' } }),
    db.supportCase.count({
      where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    }),
    db.supportCase.count({ where: { resolvedAt: { gte: since30d } } }),
    db.supportCase.count({ where: { createdAt: { gte: since30d } } }),
    db.supportCase.count({
      where: {
        createdAt: { gte: since30d },
        assistantHandedOffAt: null,
        messages: { some: { author: 'ASSISTANT' } },
      },
    }),
    db.supportCase.groupBy({
      by: ['handoffReason'],
      where: { createdAt: { gte: since30d }, handoffReason: { not: null } },
      _count: true,
    }),
    db.supportCase.findMany({
      where: { createdAt: { gte: since30d } },
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: { subject: true },
    }),
    db.errorEvent.groupBy({
      by: ['source', 'name'],
      where: { createdAt: { gte: sincePeriod } },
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
