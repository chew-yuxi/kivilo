import { createHash, randomBytes } from 'node:crypto'
import type { Metadata } from 'next'
import { z } from 'zod'
import { db } from '@/lib/db'
import { marketingPropertyScope, stagingUsageForActor } from '@/lib/marketing-media'
import { propertyLabel } from '@/lib/format'
import { currency } from '@/lib/country'
import { getBranding } from '@/lib/branding'
import { listPropertyFloorPlans } from '@/lib/floor-plans'
import { createDownloadUrls } from '@/lib/storage'
import { recordEvent } from '@/lib/property-history'
import { scheduleNotificationDelivery } from '@/lib/notification-outbox'
import { activeNotificationRecipients } from '@/lib/notification-recipients'
import { createCobrokeToken, decodeCobrokeToken } from '@/lib/cobroke-token'
import type { Prisma } from '@/generated/prisma'

export type ListingChannelKind = 'share' | 'portal'

export type ListingChannelDef = {
  key: string
  label: string
  kind: ListingChannelKind
  portalUrl: string | null
  portalCta: string | null
}

const SHARED_SOCIAL_CHANNELS: readonly ListingChannelDef[] = [
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    kind: 'share',
    portalUrl: null,
    portalCta: null,
  },
  {
    key: 'cobroke',
    label: 'Co-broke (unbranded)',
    kind: 'share',
    portalUrl: null,
    portalCta: null,
  },
  {
    key: 'instagram',
    label: 'Instagram',
    kind: 'share',
    portalUrl: null,
    portalCta: null,
  },
  {
    key: 'facebook',
    label: 'Facebook',
    kind: 'share',
    portalUrl: null,
    portalCta: null,
  },
  {
    key: 'direct',
    label: 'Direct link',
    kind: 'share',
    portalUrl: null,
    portalCta: null,
  },
]

export const LISTING_CHANNELS: readonly ListingChannelDef[] = [
  ...SHARED_SOCIAL_CHANNELS,
  {
    key: 'propertyguru',
    label: 'PropertyGuru',
    kind: 'portal',
    portalUrl: 'https://agentnet.propertyguru.com.sg/',
    portalCta: 'Open AgentNet',
  },
  {
    key: '99co',
    label: '99.co',
    kind: 'portal',
    portalUrl: 'https://www.99.co/agent',
    portalCta: 'Open 99.co Agent',
  },
  {
    key: 'edgeprop',
    label: 'EdgeProp',
    kind: 'portal',
    portalUrl: 'https://www.edgeprop.sg/',
    portalCta: 'Open EdgeProp',
  },
]

export const MALAYSIA_LISTING_CHANNELS: readonly ListingChannelDef[] = [
  ...SHARED_SOCIAL_CHANNELS,
  {
    key: 'propertyguru_my',
    label: 'PropertyGuru MY',
    kind: 'portal',
    portalUrl: 'https://agentnet.propertyguru.com.my/',
    portalCta: 'Open AgentNet MY',
  },
  {
    key: 'iproperty',
    label: 'iProperty',
    kind: 'portal',
    portalUrl: 'https://www.iproperty.com.my/',
    portalCta: 'Open iProperty',
  },
  {
    key: 'edgeprop_my',
    label: 'EdgeProp MY',
    kind: 'portal',
    portalUrl: 'https://www.edgeprop.my/',
    portalCta: 'Open EdgeProp MY',
  },
  {
    key: 'mudah',
    label: 'Mudah.my',
    kind: 'portal',
    portalUrl: 'https://www.mudah.my/',
    portalCta: 'Open Mudah.my',
  },
]

const CHANNEL_LABELS = new Map<string, string>([
  ...LISTING_CHANNELS.map((ch) => [ch.key, ch.label] as const),
  ...MALAYSIA_LISTING_CHANNELS.map((ch) => [ch.key, ch.label] as const),
  ['cobroke', 'Co-broke'],
  ['propnex', 'PropNex'],
])

export function listingChannelsForCountry(country: string): readonly ListingChannelDef[] {
  return country === 'MY' ? MALAYSIA_LISTING_CHANNELS : LISTING_CHANNELS
}

export function listingChannelLabel(source: string): string {
  return CHANNEL_LABELS.get(source) ?? source
}

export const ALLOWED_LISTING_EVENT_KINDS = [
  'VIEW',
  'PHOTO_CLICK',
  'WHATSAPP_CLICK',
  'CALL_CLICK',
  'SHARE_COPY',
] as const

export const upsertListingSchema = z.object({
  published: z.boolean().optional(),
  listingType: z.enum(['RENT', 'SALE']).optional(),
  title: z.string().trim().min(2).max(160),
  askingPrice: z.number().int().min(0).max(500_000_000).nullable().optional(),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  areaSqft: z.number().int().min(100).max(100_000).nullable().optional(),
  furnishing: z.enum(['FULLY_FURNISHED', 'PARTIALLY_FURNISHED', 'UNFURNISHED']).nullable().optional(),
  availableFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const parsed = new Date(`${value}T00:00:00.000Z`)
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    }, 'Enter a valid calendar date')
    .nullable()
    .optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  whatsappNumber: z.string().trim().max(32).nullable().optional(),
  agentName: z.string().trim().max(120).nullable().optional(),
  agentCea: z.string().trim().max(64).nullable().optional(),
  agencyName: z.string().trim().max(120).nullable().optional(),
  featuredAssetIds: z.array(z.string().min(1).max(64)).max(40).optional(),
})

export const recordListingEventSchema = z.object({
  kind: z.enum(ALLOWED_LISTING_EVENT_KINDS),
  source: z.string().trim().max(48).optional(),
  assetId: z.string().trim().max(64).optional(),
})

export class ListingRateLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ListingRateLimitError'
  }
}

export const submitListingEnquirySchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(120),
  contact: z.string().trim().min(4, 'Enter your phone number or email').max(160),
  message: z.string().trim().max(1500).optional().nullable(),
  source: z.string().trim().max(48).optional(),
  website: z.string().max(200).optional(),
})

export function sanitizeListingSource(raw?: string | null): string {
  const cleaned = (raw ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32)
  return cleaned || 'direct'
}

export function buildListingSlug(address: string): string {
  const base = address
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  const suffix = randomBytes(3).toString('hex')
  return `${base || 'property'}-${suffix}`
}

export function listingOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (raw) return raw.replace(/\/+$/, '')
  return 'https://my.kivilo.app'
}

export type ListingShareMetadataInput = {
  slug?: string | null
  title: string
  address: string
  country: string
  listingType: string
  askingPrice: number | null
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  description: string | null
  whatsappNumber?: string | null
  agentName?: string | null
  agentCea?: string | null
  agencyName?: string | null
  photos: Array<{
    roomLabel?: string | null
    url: string
    posterUrl?: string | null
  }>
  floorPlans?: Array<{
    label?: string | null
    mimeType?: string | null
    url: string
    posterUrl?: string | null
  }>
}

function formatSharePrice(input: {
  country: string
  listingType: string
  askingPrice: number | null
}): string | null {
  if (input.askingPrice == null || input.askingPrice <= 0) return null
  const amount = input.askingPrice.toLocaleString('en-SG')
  const base = input.country === 'MY' ? `RM ${amount}` : `S$${amount}`
  return input.listingType === 'RENT' ? `${base}/mo` : base
}

function formatFurnishingLabel(furnishing: string | null): string | null {
  if (furnishing === 'FULLY_FURNISHED') return 'Fully furnished'
  if (furnishing === 'PARTIALLY_FURNISHED') return 'Partially furnished'
  if (furnishing === 'UNFURNISHED') return 'Unfurnished'
  return null
}

export function buildListingShareMetadata(
  listing: ListingShareMetadataInput | null,
  options: { unbranded?: boolean; origin?: string } = {},
): Metadata {
  const unbranded = options.unbranded === true
  if (!listing) {
    return {
      title: 'Listing not found',
      ...(unbranded ? { robots: { index: false, follow: false } } : {}),
    }
  }

  const cleanTitle = listing.title.trim() || 'Property listing'
  const priceText = formatSharePrice(listing)
  const cardTitle = priceText ? `${priceText} | ${cleanTitle}` : cleanTitle
  const documentTitle = unbranded ? cardTitle : `${cardTitle} | Kivilo`

  const specs = [
    listing.bedrooms != null ? (listing.bedrooms === 0 ? 'Studio' : `${listing.bedrooms} Bed`) : null,
    listing.bathrooms != null ? `${listing.bathrooms} Bath` : null,
    listing.areaSqft != null ? `${listing.areaSqft.toLocaleString('en-SG')} sqft` : null,
    formatFurnishingLabel(listing.furnishing),
  ]
    .filter((item): item is string => Boolean(item))
    .join(', ')

  const cleanAddress = listing.address.trim()
  const includeAddress =
    Boolean(cleanAddress) && !cleanTitle.toLowerCase().includes(cleanAddress.toLowerCase())

  const rawSummary = listing.description?.replace(/\s+/g, ' ').trim() ?? ''
  const summaryBudget = 120
  const cleanSummary =
    rawSummary.length > summaryBudget
      ? `${rawSummary.slice(0, summaryBudget - 3).trimEnd()}...`
      : rawSummary

  const descriptionParts = [
    specs || null,
    includeAddress ? cleanAddress : null,
    cleanSummary || null,
  ].filter((part): part is string => Boolean(part))

  const description =
    descriptionParts.length > 0
      ? descriptionParts.join('. ')
      : listing.listingType === 'SALE'
        ? 'Property for sale'
        : 'Property for rent'

  const firstPhoto = listing.photos[0]
  const imagePlan =
    listing.floorPlans?.find((plan) => plan.mimeType !== 'application/pdf') ??
    listing.floorPlans?.find((plan) => Boolean(plan.posterUrl))
  const previewImage =
    firstPhoto?.url ||
    firstPhoto?.posterUrl ||
    (imagePlan
      ? imagePlan.mimeType !== 'application/pdf'
        ? imagePlan.url
        : (imagePlan.posterUrl ?? null)
      : null) ||
    null
  const previewAlt = firstPhoto?.roomLabel?.trim() || imagePlan?.label?.trim() || cleanTitle

  const origin = (options.origin ?? listingOrigin()).replace(/\/+$/, '')
  const canonicalUrl = !unbranded && listing.slug?.trim() ? `${origin}/l/${listing.slug.trim()}` : undefined

  return {
    title: documentTitle,
    description,
    ...(unbranded ? { robots: { index: false, follow: false } } : {}),
    ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    openGraph: {
      title: cardTitle,
      description,
      type: 'website',
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(!unbranded ? { siteName: 'Kivilo' } : {}),
      ...(previewImage ? { images: [{ url: previewImage, alt: previewAlt }] } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: cardTitle,
      description,
      ...(previewImage ? { images: [previewImage] } : {}),
    },
  }
}

export function formatPortalCopy(input: {
  title: string
  address: string
  country: string
  listingType: string
  askingPrice: number | null
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  description: string | null
  trackedUrl?: string | null
  agentName?: string | null
  agentCea?: string | null
  agencyName?: string | null
  hasFloorPlan?: boolean
  portalSafe?: boolean
  unbranded?: boolean
}): string {
  const cur = currency(input.country === 'MY' ? 'MY' : 'SG')
  const priceText = input.askingPrice
    ? `${cur} ${input.askingPrice.toLocaleString('en-SG')}${input.listingType === 'RENT' ? '/month' : ''}`
    : null
  const specs = [
    input.bedrooms != null ? `${input.bedrooms} Bed` : null,
    input.bathrooms != null ? `${input.bathrooms} Bath` : null,
    input.areaSqft != null ? `${input.areaSqft.toLocaleString('en-SG')} sqft` : null,
    input.furnishing === 'FULLY_FURNISHED'
      ? 'Fully furnished'
      : input.furnishing === 'PARTIALLY_FURNISHED'
        ? 'Partially furnished'
        : input.furnishing === 'UNFURNISHED'
          ? 'Unfurnished'
          : null,
  ].filter(Boolean).join(', ')

  const includeUrl = !input.portalSafe && Boolean(input.trackedUrl)
  const includeAgentLine = !input.portalSafe && !input.unbranded
  const linkHeading = input.unbranded
    ? input.hasFloorPlan
      ? '\nPhotos and floor plan (unbranded):'
      : '\nPhotos (unbranded):'
    : input.hasFloorPlan
      ? '\nPhotos, floor plan and viewing enquiry:'
      : '\nPhotos and viewing enquiry:'

  const lines = [
    `${input.title}`,
    `${input.address}`,
    priceText ? `Asking: ${priceText}` : null,
    specs || null,
    input.description?.trim() ? `\n${input.description.trim()}` : null,
    includeUrl ? `${linkHeading}\n${input.trackedUrl}` : null,
    includeAgentLine
      ? [
          input.agentName,
          input.agentCea ? `${input.country === 'MY' ? 'REN' : 'CEA'} ${input.agentCea}` : null,
          input.agencyName,
        ]
          .filter(Boolean)
          .join(' | ') || null
      : null,
  ].filter((line): line is string => Boolean(line))

  return lines.join('\n')
}

async function authorizeListingProperty(
  propertyId: string,
  actorId: string,
  client: Prisma.TransactionClient = db,
) {
  const property = await client.property.findFirst({
    where: { AND: [{ id: propertyId }, marketingPropertyScope(actorId)] },
    include: {
      agency: { select: { id: true, name: true } },
      tenancies: {
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { agencyId: true, agency: { select: { name: true } } },
      },
    },
  })
  if (!property) throw new Error('Property not found')
  return property
}

async function lockListingProperty(
  tx: Prisma.TransactionClient,
  propertyId: string,
  actorId: string,
) {
  const [propRow, tenancies] = await Promise.all([
    tx.property.findUnique({ where: { id: propertyId }, select: { agencyId: true } }),
    tx.tenancy.findMany({
      where: { propertyId, agencyId: { not: null } },
      select: { agencyId: true },
      distinct: ['agencyId'],
      orderBy: { agencyId: 'asc' },
    }),
  ])
  const agencyIds = [...new Set([
    ...(propRow?.agencyId ? [propRow.agencyId] : []),
    ...tenancies.map((row) => row.agencyId).filter((id): id is string => Boolean(id)),
  ])].sort()
  for (const agencyId of agencyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
  }
  await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR KEY SHARE`
  return authorizeListingProperty(propertyId, actorId, tx)
}

export async function getStudioOverview(
  actorId: string,
  filters: { agencyId?: string; personal?: boolean } = {},
) {
  const scope: Prisma.PropertyWhereInput = {
    AND: [
      marketingPropertyScope(actorId),
      { archivedAt: null },
      ...(filters.agencyId
        ? [{ OR: [{ agencyId: filters.agencyId }, { tenancies: { some: { agencyId: filters.agencyId } } }] }]
        : filters.personal
          ? [{ agencyId: null, tenancies: { none: { agencyId: { not: null } } } }]
          : []),
    ],
  }

  const [properties, stagingUsage] = await Promise.all([
    db.property.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      include: {
        agency: { select: { name: true } },
        tenancies: {
          orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: { agency: { select: { name: true } } },
        },
        marketingAssets: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
          select: { id: true, sourceAssetId: true, variant: true, storagePath: true, posterPath: true },
        },
        listing: {
          select: {
            id: true,
            slug: true,
            published: true,
            listingType: true,
            askingPrice: true,
            _count: {
              select: {
                events: { where: { kind: 'VIEW' } },
                enquiries: true,
              },
            },
          },
        },
      },
    }),
    stagingUsageForActor(actorId, filters.agencyId ?? null),
  ])

  const preferredPaths: Array<{ propertyId: string; path: string }> = []
  for (const p of properties) {
    const cover =
      p.marketingAssets.find((a) => a.variant === 'STAGED')
      ?? p.marketingAssets.find((a) => a.variant === 'ENHANCED')
      ?? p.marketingAssets[0]
    if (cover) preferredPaths.push({ propertyId: p.id, path: cover.posterPath ?? cover.storagePath })
  }
  const propertyIds = properties.map((p) => p.id)
  const [signedUrls, activeJobCounts] = await Promise.all([
    preferredPaths.length
      ? createDownloadUrls(preferredPaths.map((item) => item.path))
      : Promise.resolve(new Map<string, string>()),
    propertyIds.length
      ? db.marketingStagingJob.groupBy({
          by: ['propertyId'],
          where: {
            propertyId: { in: propertyIds },
            status: { in: ['QUEUED', 'PROCESSING'] },
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ])
  const coverByProperty = new Map(
    preferredPaths.map((item) => [item.propertyId, signedUrls.get(item.path) ?? null]),
  )
  const pendingByProperty = new Map(
    activeJobCounts.map((row) => [row.propertyId, row._count._all]),
  )

  return {
    stagingEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    stagingUsage,
    origin: listingOrigin(),
    properties: properties.map((p) => {
      const totalPhotos = p.marketingAssets.filter((a) => !a.sourceAssetId).length
      const stagedCount = new Set(
        p.marketingAssets
          .filter((a) => a.variant === 'STAGED')
          .map((a) => a.sourceAssetId ?? a.id),
      ).size
      const enhancedCount = p.marketingAssets.filter((a) => a.variant === 'ENHANCED').length
      const originalCount = p.marketingAssets.filter((a) => a.variant === 'ORIGINAL').length
      return {
        id: p.id,
        address: propertyLabel(p),
        country: p.country,
        currency: currency(p.country),
        propertyType: p.type,
        agencyName: p.tenancies[0]?.agency?.name ?? p.agency?.name ?? null,
        hasTenancy: p.tenancies.length > 0,
        coverUrl: coverByProperty.get(p.id) ?? null,
        totalPhotos,
        originalCount,
        enhancedCount,
        stagedCount,
        pendingStagingCount: pendingByProperty.get(p.id) ?? 0,
        listing: p.listing
          ? {
              id: p.listing.id,
              slug: p.listing.slug,
              published: p.listing.published,
              listingType: p.listing.listingType,
              askingPrice: p.listing.askingPrice,
              views: p.listing._count.events,
              enquiries: p.listing._count.enquiries,
              url: `${listingOrigin()}/l/${p.listing.slug}`,
            }
          : null,
        updatedAt: p.updatedAt.toISOString(),
      }
    }),
  }
}

export async function getPropertyListingWorkspace(propertyId: string, actorId: string) {
  const property = await authorizeListingProperty(propertyId, actorId)
  const [listing, branding, actor, floorPlanData] = await Promise.all([
    db.propertyListing.findUnique({
      where: { propertyId },
      include: {
        enquiries: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    }),
    getBranding(actorId),
    db.stakeholder.findUnique({ where: { id: actorId }, select: { name: true, phone: true } }),
    listPropertyFloorPlans(propertyId, actorId).catch(() => ({ floorPlans: [], canEdit: false })),
  ])

  const [groupedEvents, uniqueAllRows, uniqueBySourceRows, totalEnquiriesCount] = listing
    ? await Promise.all([
        db.listingEvent.groupBy({
          by: ['kind', 'source'],
          where: { listingId: listing.id },
          _count: { _all: true },
        }),
        db.$queryRaw<[{ count: bigint }]>`
          SELECT COUNT(DISTINCT "visitorHash")::bigint AS "count"
          FROM "ListingEvent"
          WHERE "listingId" = ${listing.id} AND "kind" = 'VIEW' AND "visitorHash" IS NOT NULL
        `,
        db.$queryRaw<Array<{ source: string; count: bigint }>>`
          SELECT "source", COUNT(DISTINCT "visitorHash")::bigint AS "count"
          FROM "ListingEvent"
          WHERE "listingId" = ${listing.id} AND "kind" = 'VIEW' AND "visitorHash" IS NOT NULL
          GROUP BY "source"
        `,
        db.listingEnquiry.count({ where: { listingId: listing.id } }),
      ])
    : [[], [{ count: BigInt(0) }], [], 0]

  const address = propertyLabel(property)
  const origin = listingOrigin()
  const agencyName = property.tenancies[0]?.agency?.name ?? property.agency?.name ?? branding?.agencyName ?? null
  const defaultTitle = address

  const channelStatsMap = new Map<
    string,
    { source: string; views: number; uniqueVisitors: number; whatsappClicks: number; callClicks: number; photoClicks: number; enquiries: number }
  >()
  const uniqueBySource = new Map<string, number>()
  for (const row of uniqueBySourceRows) {
    const src = sanitizeListingSource(row.source)
    uniqueBySource.set(src, (uniqueBySource.get(src) ?? 0) + Number(row.count))
  }
  let totalViews = 0
  let totalWhatsappClicks = 0
  let totalCallClicks = 0
  let totalPhotoClicks = 0

  for (const ev of groupedEvents) {
    const count = ev._count._all
    const src = sanitizeListingSource(ev.source)
    let row = channelStatsMap.get(src)
    if (!row) {
      row = {
        source: src,
        views: 0,
        uniqueVisitors: uniqueBySource.get(src) ?? 0,
        whatsappClicks: 0,
        callClicks: 0,
        photoClicks: 0,
        enquiries: 0,
      }
      channelStatsMap.set(src, row)
    }
    if (ev.kind === 'VIEW') {
      totalViews += count
      row.views += count
    } else if (ev.kind === 'WHATSAPP_CLICK') {
      totalWhatsappClicks += count
      row.whatsappClicks += count
    } else if (ev.kind === 'CALL_CLICK') {
      totalCallClicks += count
      row.callClicks += count
    } else if (ev.kind === 'PHOTO_CLICK') {
      totalPhotoClicks += count
      row.photoClicks += count
    } else if (ev.kind === 'ENQUIRY_SUBMIT') {
      row.enquiries += count
    }
  }
  const uniqueVisitorsTotal = Number(uniqueAllRows[0]?.count ?? 0)

  const slug = listing?.slug ?? null
  const publicUrl = slug ? `${origin}/l/${slug}` : null
  const cobrokeUrl = listing?.id ? `${origin}/l/cb/${createCobrokeToken(listing.id)}` : null

  return {
    propertyId: property.id,
    propertyAddress: address,
    country: property.country,
    currency: currency(property.country),
    listing: listing
      ? {
          id: listing.id,
          slug: listing.slug,
          published: listing.published,
          listingType: listing.listingType,
          title: listing.title,
          askingPrice: listing.askingPrice,
          bedrooms: listing.bedrooms,
          bathrooms: listing.bathrooms,
          areaSqft: listing.areaSqft,
          furnishing: listing.furnishing,
          availableFrom: listing.availableFrom?.toISOString().slice(0, 10) ?? null,
          description: listing.description,
          whatsappNumber: listing.whatsappNumber,
          agentName: listing.agentName,
          agentCea: listing.agentCea,
          agencyName: listing.agencyName,
          featuredAssetIds: listing.featuredAssetIds,
          publishedAt: listing.publishedAt?.toISOString() ?? null,
          publicUrl,
          cobrokeUrl,
        }
      : {
          id: null,
          slug: null,
          published: false,
          listingType: 'RENT',
          title: defaultTitle,
          askingPrice: null,
          bedrooms: property.bedrooms,
          bathrooms: property.bathrooms,
          areaSqft: property.areaSqft,
          furnishing: null,
          availableFrom: null,
          description: null,
          whatsappNumber: branding?.phone ?? actor?.phone ?? null,
          agentName: actor?.name ?? null,
          agentCea: branding?.ceaRegistration ?? null,
          agencyName,
          featuredAssetIds: [],
          publishedAt: null,
          publicUrl: null,
          cobrokeUrl: null,
        },
    channels: listingChannelsForCountry(property.country).map((ch) => {
      const isPortal = ch.kind === 'portal'
      const isCobroke = ch.key === 'cobroke'
      const trackedUrl = isPortal
        ? null
        : isCobroke
          ? cobrokeUrl
          : slug
            ? `${origin}/l/${slug}?src=${ch.key}`
            : null
      return {
        ...ch,
        trackedUrl,
        portalCopy: slug
          ? formatPortalCopy({
              title: listing?.title ?? defaultTitle,
              address,
              country: property.country,
              listingType: listing?.listingType ?? 'RENT',
              askingPrice: listing?.askingPrice ?? null,
              bedrooms: listing?.bedrooms ?? property.bedrooms,
              bathrooms: listing?.bathrooms ?? property.bathrooms,
              areaSqft: listing?.areaSqft ?? property.areaSqft,
              furnishing: listing?.furnishing ?? null,
              description: listing?.description ?? null,
              trackedUrl,
              agentName: listing?.agentName ?? actor?.name ?? null,
              agentCea: listing?.agentCea ?? branding?.ceaRegistration ?? null,
              agencyName: listing?.agencyName ?? agencyName,
              hasFloorPlan: floorPlanData.floorPlans.length > 0,
              portalSafe: isPortal,
              unbranded: isCobroke,
            })
          : null,
      }
    }),
    floorPlans: floorPlanData.floorPlans,
    canEditFloorPlans: floorPlanData.canEdit,
    analytics: {
      totalViews,
      uniqueVisitors: uniqueVisitorsTotal,
      photoClicks: totalPhotoClicks,
      whatsappClicks: totalWhatsappClicks,
      callClicks: totalCallClicks,
      enquiriesCount: totalEnquiriesCount,
      bySource: [...channelStatsMap.values()]
        .map((row) => ({
          source: row.source,
          label: listingChannelLabel(row.source),
          views: row.views,
          uniqueVisitors: row.uniqueVisitors,
          photoClicks: row.photoClicks,
          whatsappClicks: row.whatsappClicks,
          callClicks: row.callClicks,
          enquiries: row.enquiries,
        }))
        .sort((a, b) => b.views - a.views || b.enquiries - a.enquiries),
    },
    enquiries: (listing?.enquiries ?? []).map((e) => ({
      id: e.id,
      source: e.source,
      sourceLabel: listingChannelLabel(e.source),
      name: e.name,
      contact: e.contact,
      message: e.message,
      createdAt: e.createdAt.toISOString(),
    })),
  }
}

export async function upsertPropertyListing(propertyId: string, actorId: string, raw: unknown) {
  const input = upsertListingSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)

  await db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    const property = await lockListingProperty(tx, propertyId, actorId)
    const existing = await tx.propertyListing.findUnique({ where: { propertyId } })
    const address = propertyLabel(property)
    const published = input.published ?? existing?.published ?? false
    const now = new Date()

    const data = {
      published,
      listingType: input.listingType ?? existing?.listingType ?? 'RENT',
      title: input.title,
      askingPrice: input.askingPrice === undefined ? existing?.askingPrice ?? null : input.askingPrice,
      bedrooms: input.bedrooms === undefined ? existing?.bedrooms ?? property.bedrooms : input.bedrooms,
      bathrooms: input.bathrooms === undefined ? existing?.bathrooms ?? property.bathrooms : input.bathrooms,
      areaSqft: input.areaSqft === undefined ? existing?.areaSqft ?? property.areaSqft : input.areaSqft,
      furnishing: input.furnishing === undefined ? existing?.furnishing ?? null : input.furnishing,
      availableFrom:
        input.availableFrom === undefined
          ? existing?.availableFrom ?? null
          : input.availableFrom
            ? new Date(`${input.availableFrom}T00:00:00.000Z`)
            : null,
      description: input.description === undefined ? existing?.description ?? null : input.description,
      whatsappNumber: input.whatsappNumber === undefined ? existing?.whatsappNumber ?? null : input.whatsappNumber,
      agentName: input.agentName === undefined ? existing?.agentName ?? null : input.agentName,
      agentCea: input.agentCea === undefined ? existing?.agentCea ?? null : input.agentCea,
      agencyName: input.agencyName === undefined ? existing?.agencyName ?? null : input.agencyName,
      ...(input.featuredAssetIds !== undefined ? { featuredAssetIds: input.featuredAssetIds } : {}),
      publishedAt: published ? (existing?.publishedAt ?? now) : existing?.publishedAt ?? null,
    }

    if (existing) {
      await tx.propertyListing.update({ where: { id: existing.id }, data })
    } else {
      await tx.propertyListing.create({
        data: {
          propertyId,
          slug: buildListingSlug(address),
          createdById: actorId,
          ...data,
        },
      })
    }

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: published && !existing?.published ? 'LISTING_PUBLISHED' : 'LISTING_UPDATED',
      summary: published && !existing?.published ? 'published the property listing' : 'updated the property listing',
    })
  })

  return getPropertyListingWorkspace(propertyId, actorId)
}

async function loadPublicListingByWhere(
  where: Prisma.PropertyListingWhereInput,
  options: { unbranded?: boolean } = {},
) {
  const listing = await db.propertyListing.findFirst({
    where: {
      ...where,
      published: true,
      property: { trashedAt: null, archivedAt: null },
    },
    include: {
      property: {
        include: {
          marketingAssets: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          },
          floorPlans: {
            where: { submittedAt: { not: null } },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            include: {
              pins: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
            },
          },
        },
      },
    },
  })
  if (!listing) return null

  const allAssets = listing.property.marketingAssets
  let chosen = listing.featuredAssetIds.length > 0
    ? listing.featuredAssetIds
        .map((id) => allAssets.find((a) => a.id === id))
        .filter((a): a is (typeof allAssets)[number] => Boolean(a))
    : []

  if (chosen.length === 0) {
    // Group by root original and choose one hero photo per room group
    // (latest STAGED > latest ENHANCED > ORIGINAL), preserving room order.
    const groups = new Map<string, (typeof allAssets)[number][]>()
    for (const asset of allAssets) {
      const rootId = asset.sourceAssetId ?? asset.id
      const group = groups.get(rootId)
      if (group) group.push(asset)
      else groups.set(rootId, [asset])
    }
    const variantRank = (variant: string) => (variant === 'STAGED' ? 3 : variant === 'ENHANCED' ? 2 : 1)
    const createdTime = (asset: (typeof allAssets)[number]) =>
      asset.createdAt instanceof Date ? asset.createdAt.getTime() : new Date(asset.createdAt ?? 0).getTime()
    chosen = [...groups.values()].map((group) =>
      group.reduce((best, curr) => {
        const rankDiff = variantRank(curr.variant) - variantRank(best.variant)
        if (rankDiff !== 0) return rankDiff > 0 ? curr : best
        return createdTime(curr) >= createdTime(best) ? curr : best
      }),
    )
  }

  const floorPlanRows = listing.property.floorPlans ?? []
  const paths = [
    ...chosen.flatMap((a) => (a.posterPath ? [a.storagePath, a.posterPath] : [a.storagePath])),
    ...floorPlanRows.flatMap((plan) => (plan.posterPath ? [plan.storagePath, plan.posterPath] : [plan.storagePath])),
  ]
  const urls = paths.length ? await createDownloadUrls(paths) : new Map<string, string>()

  const unbranded = options.unbranded === true
  return {
    id: listing.id,
    slug: unbranded ? '' : listing.slug,
    title: listing.title,
    address: propertyLabel(listing.property),
    postalCode: listing.property.postalCode,
    propertyType: listing.property.type,
    country: listing.property.country,
    currency: currency(listing.property.country),
    listingType: listing.listingType,
    askingPrice: listing.askingPrice,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    areaSqft: listing.areaSqft,
    furnishing: listing.furnishing,
    availableFrom: listing.availableFrom?.toISOString().slice(0, 10) ?? null,
    description: listing.description,
    whatsappNumber: unbranded ? null : listing.whatsappNumber,
    agentName: unbranded ? null : listing.agentName,
    agentCea: unbranded ? null : listing.agentCea,
    agencyName: unbranded ? null : listing.agencyName,
    photos: chosen.map((a) => ({
      id: a.id,
      roomLabel: a.roomLabel,
      variant: a.variant,
      isVirtuallyStaged: a.variant === 'STAGED',
      url: urls.get(a.storagePath)!,
      posterUrl: a.posterPath ? (urls.get(a.posterPath) ?? null) : null,
    })),
    floorPlans: floorPlanRows.map((plan) => ({
      id: plan.id,
      label: plan.label,
      mimeType: plan.mimeType,
      width: plan.width,
      height: plan.height,
      areaSqm: plan.areaSqm,
      url: urls.get(plan.storagePath)!,
      posterUrl: plan.posterPath ? (urls.get(plan.posterPath) ?? null) : null,
      pins: (plan.pins ?? []).map((pin) => ({
        id: pin.id,
        x: pin.x,
        y: pin.y,
        label: pin.label,
        roomKey: pin.roomKey,
      })),
    })),
  }
}

export async function getPublicListing(slug: string) {
  return loadPublicListingByWhere({ slug })
}

export async function getCobrokeListing(token: string) {
  const listingId = decodeCobrokeToken(token)
  if (!listingId) return null
  return loadPublicListingByWhere({ id: listingId }, { unbranded: true })
}

async function recordListingEventForId(
  listingId: string,
  input: z.infer<typeof recordListingEventSchema>,
  cleanSource: string,
  context: { ip?: string | null; userAgent?: string | null; referer?: string | null },
) {
  const day = new Date().toISOString().slice(0, 10)
  const visitorHash =
    context.ip || context.userAgent
      ? createHash('sha256')
          .update(`${day}|${context.ip ?? ''}|${context.userAgent ?? ''}`)
          .digest('hex')
          .slice(0, 24)
      : null

  let referrerHost: string | null = null
  if (context.referer) {
    try {
      referrerHost = new URL(context.referer).hostname.slice(0, 120)
    } catch {
      referrerHost = null
    }
  }

  if (input.kind === 'VIEW' && visitorHash) {
    const recentView = await db.listingEvent.findFirst({
      where: {
        listingId,
        kind: 'VIEW',
        source: cleanSource,
        visitorHash,
        createdAt: { gte: new Date(Date.now() - 60_000) },
      },
      select: { id: true },
    })
    if (recentView) return { ok: true }
  }

  await db.listingEvent.create({
    data: {
      listingId,
      kind: input.kind,
      source: cleanSource,
      visitorHash,
      referrerHost,
      meta: input.assetId ? { assetId: input.assetId } : undefined,
    },
  })
  return { ok: true }
}

export async function recordListingEvent(
  slug: string,
  raw: unknown,
  context: { ip?: string | null; userAgent?: string | null; referer?: string | null } = {},
) {
  const input = recordListingEventSchema.parse(raw)
  const listing = await db.propertyListing.findFirst({
    where: { slug, published: true, property: { trashedAt: null, archivedAt: null } },
    select: { id: true },
  })
  if (!listing) return { ok: false }
  return recordListingEventForId(listing.id, input, sanitizeListingSource(input.source), context)
}

export async function recordCobrokeListingEvent(
  token: string,
  raw: unknown,
  context: { ip?: string | null; userAgent?: string | null; referer?: string | null } = {},
) {
  const listingId = decodeCobrokeToken(token)
  if (!listingId) return { ok: false }
  const input = recordListingEventSchema.parse(raw)
  if (input.kind === 'WHATSAPP_CLICK' || input.kind === 'CALL_CLICK') {
    return { ok: false }
  }
  const listing = await db.propertyListing.findFirst({
    where: { id: listingId, published: true, property: { trashedAt: null, archivedAt: null } },
    select: { id: true },
  })
  if (!listing) return { ok: false }
  return recordListingEventForId(listing.id, input, 'cobroke', context)
}

export async function submitListingEnquiry(
  slug: string,
  raw: unknown,
  context: { ip?: string | null; userAgent?: string | null } = {},
) {
  const input = submitListingEnquirySchema.parse(raw)
  if (input.website && input.website.trim().length > 0) {
    return { id: 'ignored', ok: true }
  }
  const listing = await db.propertyListing.findFirst({
    where: { slug, published: true, property: { trashedAt: null, archivedAt: null } },
    select: {
      id: true,
      propertyId: true,
      title: true,
      createdById: true,
      property: {
        select: {
          createdById: true,
          tenancies: {
            orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { agentId: true },
          },
        },
      },
    },
  })
  if (!listing) throw new Error('Listing not found')

  const now = new Date()
  const visitorHash = createHash('sha256')
    .update(`enquiry|${slug}|${context.ip?.trim() || 'unknown'}`)
    .digest('hex')
    .slice(0, 24)

  const [recentByVisitor, recentByListing] = await Promise.all([
    db.listingEvent.count({
      where: {
        listingId: listing.id,
        kind: 'ENQUIRY_SUBMIT',
        visitorHash,
        createdAt: { gte: new Date(now.getTime() - 15 * 60_000) },
      },
    }),
    db.listingEvent.count({
      where: {
        listingId: listing.id,
        kind: 'ENQUIRY_SUBMIT',
        createdAt: { gte: new Date(now.getTime() - 60 * 60_000) },
      },
    }),
  ])
  if (recentByVisitor >= 5) {
    throw new ListingRateLimitError('Too many enquiries. Please try again shortly.')
  }
  if (recentByListing >= 20) {
    throw new ListingRateLimitError(
      'This listing has reached its hourly enquiry limit. Please contact the agent directly.',
    )
  }

  const source = sanitizeListingSource(input.source)
  const candidates = [...new Set([
    listing.createdById,
    listing.property.tenancies[0]?.agentId,
    listing.property.createdById,
  ].filter((id): id is string => Boolean(id)))]

  const activeCandidates = await activeNotificationRecipients(db, candidates)
  let recipientId: string | null = null
  for (const candidateId of activeCandidates) {
    const active = await db.property.findFirst({
      where: { id: listing.propertyId, ...marketingPropertyScope(candidateId) },
      select: { id: true },
    })
    if (active) {
      recipientId = candidateId
      break
    }
  }

  let notified = false
  const enquiry = await db.$transaction(async (tx) => {
    const created = await tx.listingEnquiry.create({
      data: {
        listingId: listing.id,
        source,
        name: input.name,
        contact: input.contact,
        message: input.message || null,
      },
    })
    await tx.listingEvent.create({
      data: {
        listingId: listing.id,
        kind: 'ENQUIRY_SUBMIT',
        source,
        visitorHash,
      },
    })
    if (recipientId && (await activeNotificationRecipients(tx, [recipientId])).length > 0) {
      notified = true
      await tx.notification.create({
        data: {
          recipientId,
          kind: 'LISTING_ENQUIRY',
          title: `New listing enquiry (${source})`,
          body: `${input.name} (${input.contact}) enquired on ${listing.title}`,
          href: `/properties/${listing.propertyId}/marketing`,
        },
      })
    }
    return created
  })

  if (notified) {
    scheduleNotificationDelivery(10)
  }

  return { id: enquiry.id, ok: true }
}
