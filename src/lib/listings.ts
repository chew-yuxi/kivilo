import { createHash, randomBytes } from 'node:crypto'
import type { Metadata } from 'next'
import { z } from 'zod'
import { db } from '@/lib/db'
import { marketingPropertyScope, stagingUsageForActor } from '@/lib/marketing-media'
import { MarketingMediaError } from '@/lib/marketing-media-errors'
import { propertyLabel } from '@/lib/format'
import { currency } from '@/lib/country'
import { getBranding } from '@/lib/branding'
import { listPropertyFloorPlans } from '@/lib/floor-plans'
import { createDownloadUrls } from '@/lib/storage'
import { recordEvent } from '@/lib/property-history'
import { scheduleNotificationDelivery } from '@/lib/notification-outbox'
import { activeNotificationRecipients } from '@/lib/notification-recipients'
import { createCobrokeToken, decodeCobrokeToken } from '@/lib/cobroke-token'
import { ceaAgreementScope } from '@/lib/cea/agency-agreements'
import {
  FLOOR_LEVELS,
  cleanForbiddenPunctuation,
  floorLevelLabel,
  formatAgencyLicenceTag,
  formatAgentRegistrationTag,
  isCeaAgreementInForce,
  maskUnitFromText,
  publicMarketingAddress,
  resolveAuthoritySource,
  runListingPreflight,
  sanitizePortalDescription,
  sanitizePortalHeadline,
  type ListingPreflightResult,
  type PreflightIssue,
} from '@/lib/listing-compliance'
import type { Prisma } from '@/generated/prisma'

export type ListingChannelKind = 'share' | 'portal'
export type ListingPlacementKind = 'share' | 'portal' | 'social'

export const LISTING_PLACEMENT_STATUSES = [
  'PREPARED',
  'OPENED',
  'LIVE',
  'UPDATE_REQUIRED',
  'REMOVAL_REQUIRED',
  'REMOVED',
] as const

export type ListingPlacementStatus = (typeof LISTING_PLACEMENT_STATUSES)[number]

export const LISTING_CLOSED_REASONS = [
  'RENTED',
  'SOLD',
  'OPTION_ISSUED',
  'WITHDRAWN',
  'AUTHORITY_ENDED',
] as const

export type ListingClosedReason = (typeof LISTING_CLOSED_REASONS)[number]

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
  ['telegram', 'Telegram'],
  ['facebook_page', 'Facebook Page'],
  ['instagram_pro', 'Instagram Pro'],
])

export function listingChannelsForCountry(country: string): readonly ListingChannelDef[] {
  return country === 'MY' ? MALAYSIA_LISTING_CHANNELS : LISTING_CHANNELS
}

export function listingChannelLabel(source: string): string {
  const direct = CHANNEL_LABELS.get(source)
  if (direct) return direct
  if (source.startsWith('social:telegram:')) return 'Telegram'
  if (source.startsWith('social:facebook:')) return 'Facebook Page'
  if (source.startsWith('social:instagram:')) return 'Instagram Pro'
  return source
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
  reopenClosed: z.boolean().optional(),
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
  agencyLicence: z.string().trim().max(40).nullable().optional(),
  agencyPhone: z.string().trim().max(32).nullable().optional(),
  agencyAddress: z.string().trim().max(240).nullable().optional(),
  floorLevel: z.enum(FLOOR_LEVELS).nullable().optional(),
  hideUnitNumber: z.boolean().optional(),
  confirmExternalAuthority: z.boolean().optional(),
  featuredAssetIds: z.array(z.string().min(1).max(64)).max(40).optional(),
  portalPhotoAssetIds: z.array(z.string().min(1).max(64)).max(40).optional(),
  allowStagedOnPortals: z.boolean().optional(),
  preferredBlastChannels: z.array(z.string().trim().min(1).max(48)).max(20).optional(),
})

const optionalHttpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    if (!value) return true
    try {
      const parsed = new URL(value)
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      return false
    }
  }, 'Enter a valid http or https URL')
  .transform((value) => value || null)

export const updateListingPlacementSchema = z.object({
  channelKey: z.string().trim().min(1).max(64),
  status: z.enum(['PREPARED', 'OPENED', 'LIVE', 'REMOVED']),
  externalUrl: optionalHttpUrl.nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
})

export const stopListingMarketingSchema = z.object({
  reason: z.enum(LISTING_CLOSED_REASONS),
  autoWithdrawSocial: z.boolean().optional().default(true),
})

export const createCobrokeGrantSchema = z.object({
  cobrokeName: z.string().trim().min(1).max(120),
  cobrokeCea: z.string().trim().min(1).max(64),
  cobrokePhone: z.string().trim().min(4).max(32),
  cobrokeAgencyName: z.string().trim().min(1).max(120),
  cobrokeAgencyLicence: z.string().trim().min(1).max(40),
  cobrokeAgencyPhone: z
    .string()
    .trim()
    .max(32)
    .refine(
      (value) => value.length === 0 || value.length >= 4,
      'Enter a valid firm office phone number',
    )
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null)),
})

export const revokeCobrokeGrantSchema = z.object({
  grantId: z.string().trim().min(1).max(64),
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

export class ListingValidationError extends MarketingMediaError {
  public readonly issues: PreflightIssue[]

  constructor(message: string, issues: PreflightIssue[] = []) {
    super('invalid_marketing_media', message)
    this.name = 'ListingValidationError'
    this.issues = issues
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

export function buildListingSlug(address: string, unit?: string | null): string {
  const masked = maskUnitFromText(address, unit)
  const base = masked
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  const suffix = randomBytes(3).toString('hex')
  return `${base || 'property'}-${suffix}`
}

function publicPropertyTypeLabel(propertyType?: string | null): string {
  switch (propertyType) {
    case 'HDB':
      return 'HDB flat'
    case 'LANDED':
      return 'Landed home'
    case 'COMMERCIAL':
      return 'Commercial property'
    case 'PRIVATE_NON_LANDED':
      return 'Condominium'
    default:
      return 'Property listing'
  }
}

function safePublicTitle(
  rawTitle: string,
  options: {
    hideUnitNumber: boolean
    unit?: string | null
    fallbackAddress?: string | null
    propertyType?: string | null
  },
): string {
  if (!options.hideUnitNumber) {
    return cleanForbiddenPunctuation(rawTitle).trim() || publicPropertyTypeLabel(options.propertyType)
  }
  const masked = cleanForbiddenPunctuation(maskUnitFromText(rawTitle, options.unit)).trim()
  if (masked) return masked
  const fallbackAddr = options.fallbackAddress
    ? cleanForbiddenPunctuation(maskUnitFromText(options.fallbackAddress, options.unit)).trim()
    : ''
  if (fallbackAddr) return fallbackAddr
  return publicPropertyTypeLabel(options.propertyType)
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
  unit?: string | null
  hideUnitNumber?: boolean
  propertyType?: string | null
  country: string
  listingType: string
  askingPrice: number | null
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  description: string | null
  closedReason?: string | null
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

function closedReasonLabel(reason: string): string {
  switch (reason) {
    case 'RENTED':
      return 'leased'
    case 'SOLD':
      return 'sold'
    case 'OPTION_ISSUED':
      return 'under option'
    case 'AUTHORITY_ENDED':
      return 'no longer marketed under current authority'
    default:
      return 'withdrawn from the market'
  }
}

function formatStatutoryIdentityLine(input: {
  country: string
  agentName?: string | null
  agentCea?: string | null
  whatsappNumber?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
  includePhone?: boolean
}): string | null {
  const isMy = input.country === 'MY'
  const ceaText = formatAgentRegistrationTag(input.agentCea, input.country)
  const licenceText = formatAgencyLicenceTag(input.agencyLicence, input.country)
  const phoneText = input.includePhone === false ? null : (input.whatsappNumber?.trim() || null)
  const officeText = isMy && input.agencyPhone?.trim() ? `Office ${input.agencyPhone.trim()}` : null

  const parts = [
    input.agentName?.trim() || null,
    ceaText,
    phoneText,
    input.agencyName?.trim() || null,
    licenceText,
    officeText,
  ].filter((part): part is string => Boolean(part))

  return parts.length > 0 ? cleanForbiddenPunctuation(parts.join(' | ')) : null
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

  const hideUnitNumber = listing.hideUnitNumber !== false
  const cleanAddress = cleanForbiddenPunctuation(
    hideUnitNumber ? maskUnitFromText(listing.address, listing.unit) : listing.address,
  ).trim()
  const cleanTitle = safePublicTitle(listing.title, {
    hideUnitNumber,
    unit: listing.unit,
    fallbackAddress: cleanAddress,
    propertyType: listing.propertyType,
  })
  if (listing.closedReason) {
    return {
      title: `No longer available | ${cleanTitle}`,
      description: 'This property is no longer available.',
      robots: { index: false, follow: false },
    }
  }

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

  const includeAddress =
    Boolean(cleanAddress) && !cleanTitle.toLowerCase().includes(cleanAddress.toLowerCase())

  const maskedDescription = listing.description
    ? hideUnitNumber
      ? maskUnitFromText(listing.description, listing.unit)
      : listing.description
    : ''
  const rawSummary = cleanForbiddenPunctuation(maskedDescription.replace(/\s+/g, ' ').trim())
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
  const rawPreviewAlt = firstPhoto?.roomLabel?.trim() || imagePlan?.label?.trim() || ''
  const maskedPreviewAlt = rawPreviewAlt
    ? cleanForbiddenPunctuation(
        hideUnitNumber ? maskUnitFromText(rawPreviewAlt, listing.unit) : rawPreviewAlt,
      ).trim()
    : ''
  const previewAlt = maskedPreviewAlt || cleanTitle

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
  unit?: string | null
  propertyType?: string | null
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
  whatsappNumber?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
  floorLevel?: string | null
  hideUnitNumber?: boolean
  hasFloorPlan?: boolean
  portalSafe?: boolean
  unbranded?: boolean
}): string {
  const hideUnitNumber = input.hideUnitNumber !== false
  const cur = currency(input.country === 'MY' ? 'MY' : 'SG')
  const priceText = input.askingPrice
    ? `${cur} ${input.askingPrice.toLocaleString('en-SG')}${input.listingType === 'RENT' ? '/month' : ''}`
    : null
  const specs = [
    input.bedrooms != null ? `${input.bedrooms} Bed` : null,
    input.bathrooms != null ? `${input.bathrooms} Bath` : null,
    input.areaSqft != null ? `${input.areaSqft.toLocaleString('en-SG')} sqft` : null,
    formatFurnishingLabel(input.furnishing),
  ]
    .filter(Boolean)
    .join(', ')

  const baseAddress = cleanForbiddenPunctuation(
    hideUnitNumber ? maskUnitFromText(input.address, input.unit) : input.address,
  ).trim()
  const floorText = floorLevelLabel(input.floorLevel)
  const safeAddress =
    floorText && !baseAddress.toLowerCase().includes(floorText.toLowerCase())
      ? [baseAddress, floorText].filter(Boolean).join(', ')
      : baseAddress

  const rawSafeTitle = input.portalSafe
    ? sanitizePortalHeadline(input.title, { hideUnitNumber, unit: input.unit })
    : safePublicTitle(input.title, {
        hideUnitNumber,
        unit: input.unit,
        fallbackAddress: safeAddress,
        propertyType: input.propertyType,
      })
  const safeTitle =
    rawSafeTitle || safeAddress || publicPropertyTypeLabel(input.propertyType)

  const safeDescription = input.description?.trim()
    ? input.portalSafe
      ? sanitizePortalDescription(input.description, { hideUnitNumber, unit: input.unit })
      : cleanForbiddenPunctuation(
          hideUnitNumber ? maskUnitFromText(input.description, input.unit) : input.description,
        ).trim()
    : null

  const includeUrl = !input.portalSafe && Boolean(input.trackedUrl)
  const includeAgentLine = !input.portalSafe
  const linkHeading = input.unbranded
    ? input.hasFloorPlan
      ? '\nPhotos and floor plan (neutral co-broke gallery):'
      : '\nPhotos (neutral co-broke gallery):'
    : input.hasFloorPlan
      ? '\nPhotos, floor plan and viewing enquiry:'
      : '\nPhotos and viewing enquiry:'

  const agentLine = includeAgentLine
    ? formatStatutoryIdentityLine({
        country: input.country,
        agentName: input.agentName,
        agentCea: input.agentCea,
        whatsappNumber: input.whatsappNumber,
        agencyName: input.agencyName,
        agencyLicence: input.agencyLicence,
        agencyPhone: input.agencyPhone,
      })
    : null

  const lines = [
    safeTitle,
    safeAddress,
    priceText ? `Asking: ${priceText}` : null,
    specs || null,
    safeDescription ? `\n${safeDescription}` : null,
    includeUrl ? `${linkHeading}\n${input.trackedUrl}` : null,
    agentLine,
  ].filter((line): line is string => Boolean(line))

  return cleanForbiddenPunctuation(lines.join('\n'))
}

function buildWhatsappCoBrokeCopy(input: {
  title: string
  publicAddress: string
  unit?: string | null
  hideUnitNumber?: boolean
  propertyType?: string | null
  country: string
  listingType: string
  askingPrice: number | null
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  availableFrom: string | null
  description: string | null
  linkUrl: string | null
  agentName: string | null
  agentCea: string | null
  whatsappNumber: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone: string | null
  hasPhotos?: boolean
  hasFloorPlan: boolean
}): string {
  const hideUnitNumber = input.hideUnitNumber !== false
  const cur = currency(input.country === 'MY' ? 'MY' : 'SG')
  const modeLabel = input.listingType === 'SALE' ? 'For Sale (Co-broke welcome)' : 'For Rent (Co-broke welcome)'
  const priceLine = input.askingPrice
    ? `Asking: ${cur} ${input.askingPrice.toLocaleString('en-SG')}${input.listingType === 'RENT' ? '/month' : ''}`
    : null
  const specs = [
    input.bedrooms != null ? (input.bedrooms === 0 ? 'Studio' : `${input.bedrooms} Bed`) : null,
    input.bathrooms != null ? `${input.bathrooms} Bath` : null,
    input.areaSqft != null ? `${input.areaSqft.toLocaleString('en-SG')} sqft` : null,
    formatFurnishingLabel(input.furnishing),
  ]
    .filter(Boolean)
    .join(', ')

  const cleanSummary = sanitizePortalDescription(input.description, {
    hideUnitNumber,
    unit: input.unit,
  })
  const shortSummary =
    cleanSummary.length > 360 ? `${cleanSummary.slice(0, 357).trimEnd()}...` : cleanSummary

  const identityLine = formatStatutoryIdentityLine({
    country: input.country,
    agentName: input.agentName,
    agentCea: input.agentCea,
    whatsappNumber: input.whatsappNumber,
    agencyName: input.agencyName,
    agencyLicence: input.agencyLicence,
    agencyPhone: input.agencyPhone,
  })

  const hasPhotos = input.hasPhotos ?? true
  const linkLabel =
    hasPhotos && input.hasFloorPlan
      ? 'Client-safe photos and floor plan:'
      : hasPhotos
        ? 'Client-safe photos:'
        : input.hasFloorPlan
          ? 'Client-safe listing details and floor plan:'
          : 'Client-safe listing details:'

  const safeHeadline =
    sanitizePortalHeadline(input.title, { hideUnitNumber, unit: input.unit }) ||
    input.publicAddress ||
    publicPropertyTypeLabel(input.propertyType)

  const lines = [
    modeLabel,
    safeHeadline,
    `Location: ${input.publicAddress}`,
    priceLine,
    specs ? `Layout: ${specs}` : null,
    input.availableFrom ? `Available from: ${input.availableFrom}` : null,
    shortSummary ? `\n${shortSummary}` : null,
    input.linkUrl ? `\n${linkLabel}\n${input.linkUrl}` : null,
    identityLine ? `\nAdvertised by: ${identityLine}` : null,
  ].filter((line): line is string => Boolean(line))

  return cleanForbiddenPunctuation(lines.join('\n'))
}

function buildWhatsappOwnerProofCopy(input: {
  publicAddress: string
  country: string
  listingType: string
  askingPrice: number | null
  publicUrl: string | null
  liveChannels: string[]
  hasPhotos?: boolean
}): string {
  const cur = currency(input.country === 'MY' ? 'MY' : 'SG')
  const priceText = input.askingPrice
    ? ` at ${cur} ${input.askingPrice.toLocaleString('en-SG')}${input.listingType === 'RENT' ? '/month' : ''}`
    : ''
  const hasPhotos = input.hasPhotos ?? true
  const channelsText =
    input.liveChannels.length > 0
      ? `Channels marked posted: ${input.liveChannels.join(', ')}.`
      : hasPhotos
        ? 'Photos and marketing materials are ready for portal and co-broke outreach.'
        : 'Marketing details are ready for portal and co-broke outreach.'
  const lines = [
    `Hi, your property listing at ${input.publicAddress} is now live${priceText}.`,
    channelsText,
    input.publicUrl ? `You can preview the public showcase here: ${input.publicUrl}` : null,
    'I will share viewing updates and enquiries with you as they come in.',
  ].filter((line): line is string => Boolean(line))
  return cleanForbiddenPunctuation(lines.join('\n'))
}

function buildWhatsappOwnerUpdateCopy(input: {
  publicAddress: string
  totalViews: number
  uniqueVisitors: number
  enquiriesCount: number
  whatsappClicks: number
  liveChannels: string[]
  publicUrl: string | null
}): string {
  const channelsText =
    input.liveChannels.length > 0
      ? `Channels marked posted: ${input.liveChannels.join(', ')}.`
      : null
  const lines = [
    `Marketing update for ${input.publicAddress}:`,
    `Views: ${input.totalViews} (${input.uniqueVisitors} unique visitors)`,
    `Enquiries: ${input.enquiriesCount} (${input.whatsappClicks} WhatsApp taps)`,
    channelsText,
    input.publicUrl ? `Listing link: ${input.publicUrl}` : null,
    'Let me know if you would like to review pricing or viewing slots this week.',
  ].filter((line): line is string => Boolean(line))
  return cleanForbiddenPunctuation(lines.join('\n'))
}

function buildWithdrawalNoticeCopy(input: {
  publicAddress: string
  reason: ListingClosedReason
  country: string
  agentName: string | null
  agentCea: string | null
  whatsappNumber: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone: string | null
}): string {
  const identityLine = formatStatutoryIdentityLine({
    country: input.country,
    agentName: input.agentName,
    agentCea: input.agentCea,
    whatsappNumber: input.whatsappNumber,
    agencyName: input.agencyName,
    agencyLicence: input.agencyLicence,
    agencyPhone: input.agencyPhone,
  })
  const lines = [
    `Marketing update: ${input.publicAddress} is now ${closedReasonLabel(input.reason)}.`,
    'Please remove any active ads, posts, or co-broke links for this property right away. Thank you for the support.',
    identityLine ? `Sent by: ${identityLine}` : null,
  ].filter((line): line is string => Boolean(line))
  return cleanForbiddenPunctuation(lines.join('\n'))
}

function buildPhotoFileName(roomLabel: string, variant: string, index: number, mimeType?: string | null): string {
  const slugRoom =
    roomLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'photo'
  const variantTag = variant.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
        ? 'webp'
        : 'jpg'
  return `${String(index + 1).padStart(2, '0')}-${slugRoom}-${variantTag}.${ext}`
}

type AssetRow = {
  id: string
  roomLabel: string
  variant: string
  sourceAssetId: string | null
  storagePath: string
  posterPath: string | null
  mimeType?: string | null
  createdAt?: Date | string
}

function selectHeroShowcaseAssets(allAssets: AssetRow[], featuredAssetIds: string[]): AssetRow[] {
  if (featuredAssetIds.length > 0) {
    const picked = featuredAssetIds
      .map((id) => allAssets.find((a) => a.id === id))
      .filter((a): a is AssetRow => Boolean(a))
    if (picked.length > 0) return picked
  }

  const groups = new Map<string, AssetRow[]>()
  for (const asset of allAssets) {
    const rootId = asset.sourceAssetId ?? asset.id
    const group = groups.get(rootId)
    if (group) group.push(asset)
    else groups.set(rootId, [asset])
  }
  const variantRank = (variant: string) => (variant === 'STAGED' ? 3 : variant === 'ENHANCED' ? 2 : 1)
  const createdTime = (asset: AssetRow) =>
    asset.createdAt instanceof Date ? asset.createdAt.getTime() : new Date(asset.createdAt ?? 0).getTime()

  return [...groups.values()].map((group) =>
    group.reduce((best, curr) => {
      const rankDiff = variantRank(curr.variant) - variantRank(best.variant)
      if (rankDiff !== 0) return rankDiff > 0 ? curr : best
      return createdTime(curr) >= createdTime(best) ? curr : best
    }),
  )
}

function selectPortalAssets(
  allAssets: AssetRow[],
  portalPhotoAssetIds: string[],
  allowStagedOnPortals: boolean,
): AssetRow[] {
  const isAllowed = (asset: AssetRow) => allowStagedOnPortals || asset.variant !== 'STAGED'

  if (portalPhotoAssetIds.length > 0) {
    const picked = portalPhotoAssetIds
      .map((id) => allAssets.find((a) => a.id === id))
      .filter((a): a is AssetRow => a !== undefined && isAllowed(a))
    if (picked.length > 0) return picked
  }

  const groups = new Map<string, AssetRow[]>()
  for (const asset of allAssets) {
    if (!isAllowed(asset)) continue
    const rootId = asset.sourceAssetId ?? asset.id
    const group = groups.get(rootId)
    if (group) group.push(asset)
    else groups.set(rootId, [asset])
  }
  const variantRank = (variant: string) => (variant === 'STAGED' ? 3 : variant === 'ENHANCED' ? 2 : 1)
  const createdTime = (asset: AssetRow) =>
    asset.createdAt instanceof Date ? asset.createdAt.getTime() : new Date(asset.createdAt ?? 0).getTime()

  return [...groups.values()].map((group) =>
    group.reduce((best, curr) => {
      const rankDiff = variantRank(curr.variant) - variantRank(best.variant)
      if (rankDiff !== 0) return rankDiff > 0 ? curr : best
      return createdTime(curr) >= createdTime(best) ? curr : best
    }),
  )
}

function placementKindForChannel(channelKey: string, channelDef?: ListingChannelDef): ListingPlacementKind {
  if (channelDef) {
    if (channelDef.kind === 'portal') return 'portal'
    if (channelKey === 'instagram' || channelKey === 'facebook') return 'social'
    return 'share'
  }
  if (
    channelKey.startsWith('social:') ||
    channelKey.startsWith('telegram') ||
    channelKey.startsWith('facebook') ||
    channelKey.startsWith('instagram')
  ) {
    return 'social'
  }
  return 'portal'
}

type SavedPlacementRow = {
  channelKey: string
  status: string
  externalUrl: string | null
  externalId: string | null
  blastedAt: Date | null
  lastRefreshedAt: Date | null
  removedAt: Date | null
  note: string | null
}

export type WorkspacePlacement = {
  channelKey: string
  label: string
  kind: ListingPlacementKind
  status: ListingPlacementStatus
  externalUrl: string | null
  externalId: string | null
  blastedAt: string | null
  lastRefreshedAt: string | null
  removedAt: string | null
  note: string | null
}

function normalizePlacementStatus(status: string): ListingPlacementStatus {
  if ((LISTING_PLACEMENT_STATUSES as readonly string[]).includes(status)) {
    return status as ListingPlacementStatus
  }
  return 'PREPARED'
}

const SOCIAL_PROVIDER_SLUG: Record<string, string> = {
  TELEGRAM_CHANNEL: 'telegram',
  FACEBOOK_PAGE: 'facebook',
  INSTAGRAM_PRO: 'instagram',
}

function buildSocialLabelMap(
  socialChannels: Array<{ id: string; provider: string; displayName: string }>,
): Map<string, string> {
  const map = new Map<string, string>()
  for (const ch of socialChannels) {
    const slug = SOCIAL_PROVIDER_SLUG[ch.provider] ?? ch.provider.toLowerCase()
    map.set(`social:${slug}:${ch.id}`, ch.displayName)
    map.set(`social:${ch.id}`, ch.displayName)
    map.set(`${ch.provider.toLowerCase()}:${ch.id}`, ch.displayName)
  }
  return map
}

function buildWorkspacePlacements(
  country: string,
  savedRows: SavedPlacementRow[],
  socialChannelLabels: Map<string, string> = new Map(),
): WorkspacePlacement[] {
  const savedByKey = new Map(savedRows.map((row) => [row.channelKey, row]))
  const defs = listingChannelsForCountry(country)
  const seen = new Set<string>()
  const result: WorkspacePlacement[] = []

  for (const def of defs) {
    seen.add(def.key)
    const saved = savedByKey.get(def.key)
    result.push({
      channelKey: def.key,
      label: def.label,
      kind: placementKindForChannel(def.key, def),
      status: saved ? normalizePlacementStatus(saved.status) : 'PREPARED',
      externalUrl: saved?.externalUrl ?? null,
      externalId: saved?.externalId ?? null,
      blastedAt: saved?.blastedAt?.toISOString() ?? null,
      lastRefreshedAt: saved?.lastRefreshedAt?.toISOString() ?? null,
      removedAt: saved?.removedAt?.toISOString() ?? null,
      note: saved?.note ?? null,
    })
  }

  for (const saved of savedRows) {
    if (seen.has(saved.channelKey)) continue
    const fallbackNoteLabel = saved.channelKey.startsWith('social:')
      ? saved.note?.trim() || null
      : null
    result.push({
      channelKey: saved.channelKey,
      label:
        socialChannelLabels.get(saved.channelKey) ??
        fallbackNoteLabel ??
        listingChannelLabel(saved.channelKey),
      kind: placementKindForChannel(saved.channelKey),
      status: normalizePlacementStatus(saved.status),
      externalUrl: saved.externalUrl ?? null,
      externalId: saved.externalId ?? null,
      blastedAt: saved.blastedAt?.toISOString() ?? null,
      lastRefreshedAt: saved.lastRefreshedAt?.toISOString() ?? null,
      removedAt: saved.removedAt?.toISOString() ?? null,
      note: saved.note ?? null,
    })
  }

  return result
}

async function authorizeListingProperty(
  propertyId: string,
  actorId: string,
  client: Prisma.TransactionClient = db,
) {
  const property = await client.property.findFirst({
    where: { AND: [{ id: propertyId }, marketingPropertyScope(actorId)] },
    include: {
      agency: { select: { id: true, name: true, branding: { select: { agencyLicence: true, phone: true } } } },
      tenancies: {
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: {
          agencyId: true,
          agency: { select: { id: true, name: true, branding: { select: { agencyLicence: true, phone: true } } } },
        },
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
  const agencyIds = [
    ...new Set([
      ...(propRow?.agencyId ? [propRow.agencyId] : []),
      ...tenancies.map((row) => row.agencyId).filter((id): id is string => Boolean(id)),
    ]),
  ].sort()
  for (const agencyId of agencyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
  }
  await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR KEY SHARE`
  return authorizeListingProperty(propertyId, actorId, tx)
}

async function lockPropertyListingRow(
  tx: Prisma.TransactionClient,
  propertyId: string,
) {
  if (typeof tx.$queryRaw === 'function') {
    await tx.$queryRaw`SELECT "id" FROM "PropertyListing" WHERE "propertyId" = ${propertyId} FOR UPDATE`
  }
}

function normalizeAuthorityField(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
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
      p.marketingAssets.find((a) => a.variant === 'STAGED') ??
      p.marketingAssets.find((a) => a.variant === 'ENHANCED') ??
      p.marketingAssets[0]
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
  const pendingByProperty = new Map(activeJobCounts.map((row) => [row.propertyId, row._count._all]))

  return {
    stagingEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    stagingUsage,
    origin: listingOrigin(),
    properties: properties.map((p) => {
      const totalPhotos = p.marketingAssets.filter((a) => !a.sourceAssetId).length
      const stagedCount = new Set(
        p.marketingAssets.filter((a) => a.variant === 'STAGED').map((a) => a.sourceAssetId ?? a.id),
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
  const [listing, branding, actor, floorPlanData, marketingAssets, ceaAgreements, socialChannelRows] =
    await Promise.all([
      db.propertyListing.findUnique({
        where: { propertyId },
        include: {
          enquiries: {
            orderBy: { createdAt: 'desc' },
            take: 50,
          },
          placements: {
            orderBy: [{ createdAt: 'asc' }],
          },
          cobrokeGrants: {
            where: { status: 'ACTIVE' },
            orderBy: [{ createdAt: 'desc' }],
            take: 50,
          },
        },
      }),
      getBranding(actorId),
      db.stakeholder.findUnique({ where: { id: actorId }, select: { name: true, phone: true } }),
      listPropertyFloorPlans(propertyId, actorId).catch(() => ({ floorPlans: [], canEdit: false })),
      db.marketingAsset.findMany({
        where: { propertyId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      db.ceaAgencyAgreement.findMany({
        where: {
          AND: [
            ceaAgreementScope(actorId),
            {
              propertyId,
              formCode: { in: ['FORM_3', 'FORM_7'] },
              status: 'COMPLETED',
            },
          ],
        },
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
        select: {
          formCode: true,
          status: true,
          completedAt: true,
          updatedAt: true,
          commencementDate: true,
          expiryDate: true,
        },
      }),
      db.agentSocialChannel.findMany({
        where: { stakeholderId: actorId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          provider: true,
          displayName: true,
          externalTargetId: true,
          enabled: true,
        },
      }),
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
  const activeAgency = property.tenancies[0]?.agency ?? property.agency ?? null
  const hydratedAgencyName = activeAgency?.name ?? branding?.agencyName ?? null
  const hydratedAgencyLicence = activeAgency?.branding?.agencyLicence ?? branding?.agencyLicence ?? null
  const hydratedAgencyPhone = activeAgency?.branding?.phone ?? null

  const hideUnitNumber = listing?.hideUnitNumber ?? true
  const floorLevel = listing?.floorLevel ?? null
  const publicAddress = publicMarketingAddress(property, { hideUnitNumber, floorLevel })
  const defaultTitle = publicAddress

  const effectiveAgentName = listing?.agentName ?? actor?.name ?? null
  const effectiveAgentCea = listing?.agentCea ?? branding?.ceaRegistration ?? null
  const effectiveWhatsappNumber = listing?.whatsappNumber ?? branding?.phone ?? actor?.phone ?? null
  const effectiveAgencyName = listing?.agencyName ?? hydratedAgencyName
  const effectiveAgencyLicence = listing?.agencyLicence ?? hydratedAgencyLicence
  const effectiveAgencyPhone = listing?.agencyPhone ?? hydratedAgencyPhone
  const effectiveAgencyAddress = listing?.agencyAddress ?? null
  const allowStagedOnPortals = listing?.allowStagedOnPortals ?? false

  const effectiveListingType = listing?.listingType ?? 'RENT'
  const now = new Date()
  const authorityEndedAt =
    listing?.closedReason === 'AUTHORITY_ENDED' ? (listing.closedAt ?? null) : null
  const inForceCeaAgreements = ceaAgreements.filter((agreement) =>
    isCeaAgreementInForce(agreement, {
      country: property.country,
      listingType: effectiveListingType,
      authorityEndedAt,
      now,
    }),
  )
  const completedForm7 = inForceCeaAgreements.find((a) => a.formCode === 'FORM_7')
  const completedForm3 = inForceCeaAgreements.find((a) => a.formCode === 'FORM_3')
  const authoritySource = resolveAuthoritySource(
    ceaAgreements,
    listing?.authorityConfirmedAt ?? null,
    { country: property.country, listingType: effectiveListingType, authorityEndedAt, now },
  )
  const effectiveAuthorityConfirmedAt =
    authoritySource === 'FORM_7'
      ? (completedForm7?.completedAt ?? null)
      : authoritySource === 'FORM_3'
        ? (completedForm3?.completedAt ?? null)
        : authoritySource === 'EXTERNAL_SIGNED'
          ? (listing?.authorityConfirmedAt ?? null)
          : null
  const effectiveAuthorityFormCode = authoritySource

  // Photo separation: portalPhotos (clean originals/enhanced by default + floor plans) vs showcasePhotos (with staged + originalUrl)
  const rootAssetById = new Map(marketingAssets.map((a) => [a.id, a]))
  const selectedShowcase = selectHeroShowcaseAssets(marketingAssets, listing?.featuredAssetIds ?? [])
  const selectedPortal = selectPortalAssets(
    marketingAssets,
    listing?.portalPhotoAssetIds ?? [],
    allowStagedOnPortals,
  )

  const assetPathsToSign = new Set<string>()
  for (const a of [...selectedShowcase, ...selectedPortal]) {
    assetPathsToSign.add(a.storagePath)
    if (a.variant === 'STAGED' && a.sourceAssetId) {
      const source = rootAssetById.get(a.sourceAssetId)
      if (source) assetPathsToSign.add(source.storagePath)
    }
  }
  const signedAssetUrls = assetPathsToSign.size
    ? await createDownloadUrls([...assetPathsToSign])
    : new Map<string, string>()

  const portalPhotos: Array<{
    id: string
    roomLabel: string
    variant: string
    isVirtuallyStaged: boolean
    url: string
    fileName: string
  }> = selectedPortal
    .filter((a) => Boolean(signedAssetUrls.get(a.storagePath)))
    .map((a, idx) => ({
      id: a.id,
      roomLabel: a.roomLabel,
      variant: a.variant,
      isVirtuallyStaged: a.variant === 'STAGED',
      url: signedAssetUrls.get(a.storagePath)!,
      fileName: buildPhotoFileName(a.roomLabel, a.variant, idx, a.mimeType),
    }))

  for (const plan of floorPlanData.floorPlans) {
    const planUrl = plan.mimeType !== 'application/pdf' ? plan.url : (plan.posterUrl ?? null)
    if (!planUrl) continue
    portalPhotos.push({
      id: plan.id,
      roomLabel: plan.label || 'Floor plan',
      variant: 'FLOOR_PLAN',
      isVirtuallyStaged: false,
      url: planUrl,
      fileName: buildPhotoFileName(plan.label || 'floor-plan', 'floor-plan', portalPhotos.length, plan.mimeType),
    })
  }

  const showcasePhotos = selectedShowcase
    .filter((a) => Boolean(signedAssetUrls.get(a.storagePath)))
    .map((a, idx) => {
      const sourceOriginal = a.variant === 'STAGED' && a.sourceAssetId ? rootAssetById.get(a.sourceAssetId) : null
      return {
        id: a.id,
        roomLabel: a.roomLabel,
        variant: a.variant,
        isVirtuallyStaged: a.variant === 'STAGED',
        url: signedAssetUrls.get(a.storagePath)!,
        originalUrl: sourceOriginal ? (signedAssetUrls.get(sourceOriginal.storagePath) ?? null) : null,
        fileName: buildPhotoFileName(a.roomLabel, a.variant, idx, a.mimeType),
      }
    })

  const portalOriginalsCount = new Set(
    marketingAssets
      .filter((a) => a.variant === 'ORIGINAL' || a.variant === 'ENHANCED')
      .map((a) => a.sourceAssetId ?? a.id),
  ).size
  const stagedPhotosCount = new Set(
    marketingAssets.filter((a) => a.variant === 'STAGED').map((a) => a.sourceAssetId ?? a.id),
  ).size

  const effectiveTitle = listing?.title ?? defaultTitle
  const effectiveDescription = listing?.description ?? null
  const effectiveAskingPrice = listing?.askingPrice ?? null
  const effectiveBedrooms = listing?.bedrooms ?? property.bedrooms
  const effectiveBathrooms = listing?.bathrooms ?? property.bathrooms
  const effectiveAreaSqft = listing?.areaSqft ?? property.areaSqft
  const effectiveFurnishing = listing?.furnishing ?? null
  const effectiveAvailableFrom = listing?.availableFrom?.toISOString().slice(0, 10) ?? null

  const preflight: ListingPreflightResult = runListingPreflight({
    country: property.country,
    listingType: effectiveListingType,
    propertyType: property.type,
    propertyUnit: property.unit,
    hideUnitNumber,
    title: effectiveTitle,
    description: effectiveDescription,
    agentName: effectiveAgentName,
    agentCea: effectiveAgentCea,
    whatsappNumber: effectiveWhatsappNumber,
    agencyName: effectiveAgencyName,
    agencyLicence: effectiveAgencyLicence,
    agencyPhone: effectiveAgencyPhone,
    authorityConfirmedAt: listing?.authorityConfirmedAt ?? null,
    authorityEndedAt,
    ceaAgreements,
    portalOriginalsCount,
    stagedPhotosCount,
    allowStagedOnPortals,
    now,
  })

  const channelStatsMap = new Map<
    string,
    {
      source: string
      views: number
      uniqueVisitors: number
      whatsappClicks: number
      callClicks: number
      photoClicks: number
      enquiries: number
    }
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

  const socialLabelMap = buildSocialLabelMap(socialChannelRows)
  const placements = buildWorkspacePlacements(property.country, listing?.placements ?? [], socialLabelMap)
  const liveChannelLabels = placements
    .filter((p) => p.status === 'LIVE' || p.status === 'UPDATE_REQUIRED')
    .map((p) => p.label)

  const portalHeadline = sanitizePortalHeadline(effectiveTitle, {
    hideUnitNumber,
    unit: property.unit,
    maxLength: 100,
  })
  const portalCleanDescription = sanitizePortalDescription(effectiveDescription, {
    hideUnitNumber,
    unit: property.unit,
  })

  const whatsappCoBrokeCopy = buildWhatsappCoBrokeCopy({
    title: effectiveTitle,
    publicAddress,
    unit: property.unit,
    hideUnitNumber,
    propertyType: property.type,
    country: property.country,
    listingType: effectiveListingType,
    askingPrice: effectiveAskingPrice,
    bedrooms: effectiveBedrooms,
    bathrooms: effectiveBathrooms,
    areaSqft: effectiveAreaSqft,
    furnishing: effectiveFurnishing,
    availableFrom: effectiveAvailableFrom,
    description: effectiveDescription,
    linkUrl: cobrokeUrl ?? publicUrl,
    agentName: effectiveAgentName,
    agentCea: effectiveAgentCea,
    whatsappNumber: effectiveWhatsappNumber,
    agencyName: effectiveAgencyName,
    agencyLicence: effectiveAgencyLicence,
    agencyPhone: effectiveAgencyPhone,
    hasPhotos: showcasePhotos.length > 0 || portalOriginalsCount > 0 || stagedPhotosCount > 0,
    hasFloorPlan: floorPlanData.floorPlans.length > 0,
  })

  const closedReasonTyped =
    listing?.closedReason &&
    (LISTING_CLOSED_REASONS as readonly string[]).includes(listing.closedReason)
      ? (listing.closedReason as ListingClosedReason)
      : null
  const withdrawalNoticeCopy = closedReasonTyped
    ? buildWithdrawalNoticeCopy({
        publicAddress,
        reason: closedReasonTyped,
        country: property.country,
        agentName: effectiveAgentName,
        agentCea: effectiveAgentCea,
        whatsappNumber: effectiveWhatsappNumber,
        agencyName: effectiveAgencyName,
        agencyLicence: effectiveAgencyLicence,
        agencyPhone: effectiveAgencyPhone,
      })
    : null

  const whatsappOwnerProofCopy = buildWhatsappOwnerProofCopy({
    publicAddress,
    country: property.country,
    listingType: effectiveListingType,
    askingPrice: effectiveAskingPrice,
    publicUrl,
    liveChannels: liveChannelLabels,
    hasPhotos: showcasePhotos.length > 0 || portalOriginalsCount > 0 || stagedPhotosCount > 0,
  })

  const whatsappOwnerUpdateCopy = buildWhatsappOwnerUpdateCopy({
    publicAddress,
    totalViews,
    uniqueVisitors: uniqueVisitorsTotal,
    enquiriesCount: totalEnquiriesCount,
    whatsappClicks: totalWhatsappClicks,
    liveChannels: liveChannelLabels,
    publicUrl,
  })

  const cobrokeGrants = (listing?.cobrokeGrants ?? []).map((grant) => ({
    id: grant.id,
    token: grant.token,
    url: `${origin}/l/cb/${grant.token}`,
    cobrokeName: grant.cobrokeName,
    cobrokeCea: grant.cobrokeCea,
    cobrokePhone: grant.cobrokePhone,
    cobrokeAgencyName: grant.cobrokeAgencyName,
    cobrokeAgencyLicence: grant.cobrokeAgencyLicence,
    cobrokeAgencyPhone: grant.cobrokeAgencyPhone ?? null,
    status: grant.status,
    createdAt: grant.createdAt.toISOString(),
  }))

  const socialChannels = socialChannelRows.map((ch) => ({
    id: ch.id,
    provider: ch.provider as 'TELEGRAM_CHANNEL' | 'FACEBOOK_PAGE' | 'INSTAGRAM_PRO',
    displayName: ch.displayName,
    externalTargetId: ch.externalTargetId,
    enabled: ch.enabled,
  }))

  return {
    propertyId: property.id,
    propertyAddress: address,
    country: property.country,
    currency: currency(property.country),
    property: {
      id: property.id,
      address,
      publicAddress,
      line1: property.line1,
      postalCode: property.postalCode,
      country: property.country,
      type: property.type,
      bedrooms: property.bedrooms,
      bathrooms: property.bathrooms,
      areaSqft: property.areaSqft,
    },
    listing: {
      id: listing?.id ?? null,
      slug,
      published: listing?.published ?? false,
      listingType: effectiveListingType,
      title: effectiveTitle,
      askingPrice: effectiveAskingPrice,
      bedrooms: effectiveBedrooms,
      bathrooms: effectiveBathrooms,
      areaSqft: effectiveAreaSqft,
      furnishing: effectiveFurnishing,
      availableFrom: effectiveAvailableFrom,
      description: effectiveDescription,
      whatsappNumber: effectiveWhatsappNumber,
      agentName: effectiveAgentName,
      agentCea: effectiveAgentCea,
      agencyName: effectiveAgencyName,
      agencyLicence: effectiveAgencyLicence,
      agencyPhone: effectiveAgencyPhone,
      agencyAddress: effectiveAgencyAddress,
      floorLevel,
      hideUnitNumber,
      publicAddress,
      authorityConfirmedAt: effectiveAuthorityConfirmedAt?.toISOString() ?? null,
      authorityFormCode: effectiveAuthorityFormCode,
      featuredAssetIds: listing?.featuredAssetIds ?? [],
      portalPhotoAssetIds: listing?.portalPhotoAssetIds ?? [],
      allowStagedOnPortals,
      closedReason: listing?.closedReason ?? null,
      closedAt: listing?.closedAt?.toISOString() ?? null,
      lastPublishedRevisionAt: listing?.lastPublishedRevisionAt?.toISOString() ?? null,
      preferredBlastChannels: listing?.preferredBlastChannels ?? [],
      publishedAt: listing?.publishedAt?.toISOString() ?? null,
      publicUrl,
      cobrokeUrl,
      portalHeadline,
      portalCleanDescription,
      whatsappCoBrokeCopy,
      whatsappOwnerProofCopy,
      whatsappOwnerUpdateCopy,
      withdrawalNoticeCopy,
    },
    preflight,
    placements,
    portalPhotos,
    showcasePhotos,
    cobrokeGrants,
    socialChannels,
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
              title: effectiveTitle,
              address: publicAddress,
              unit: property.unit,
              propertyType: property.type,
              country: property.country,
              listingType: effectiveListingType,
              askingPrice: effectiveAskingPrice,
              bedrooms: effectiveBedrooms,
              bathrooms: effectiveBathrooms,
              areaSqft: effectiveAreaSqft,
              furnishing: effectiveFurnishing,
              description: effectiveDescription,
              trackedUrl,
              agentName: effectiveAgentName,
              agentCea: effectiveAgentCea,
              whatsappNumber: effectiveWhatsappNumber,
              agencyName: effectiveAgencyName,
              agencyLicence: effectiveAgencyLicence,
              agencyPhone: effectiveAgencyPhone,
              floorLevel,
              hideUnitNumber,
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

export async function upsertPropertyListing(
  propertyId: string,
  actorId: string,
  raw: unknown,
  options: { draftOnlyIfUnpublished?: boolean } = {},
) {
  const input = upsertListingSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)
  const branding = await getBranding(actorId)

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
    await lockPropertyListingRow(tx, propertyId)
    const [existing, actor] = await Promise.all([
      tx.propertyListing.findUnique({ where: { propertyId } }),
      tx.stakeholder.findUnique({ where: { id: actorId }, select: { name: true, phone: true } }),
    ])
    if (options.draftOnlyIfUnpublished && existing?.published) {
      return
    }
    const now = new Date()

    const activeAgency = property.tenancies[0]?.agency ?? property.agency ?? null
    const defaultAgencyName = activeAgency?.name ?? branding?.agencyName ?? null
    const defaultAgencyLicence = activeAgency?.branding?.agencyLicence ?? branding?.agencyLicence ?? null
    const defaultAgencyPhone = activeAgency?.branding?.phone ?? null

    // Closed-listing protection (re-checked after acquiring the FOR UPDATE row lock):
    // never let a stale client with cached `published: true` reopen a closed listing.
    // Reopening requires explicit `reopenClosed: true` alongside `published: true`.
    const isClosedExisting = Boolean(existing?.closedReason)
    if (isClosedExisting && input.published === true && input.reopenClosed !== true) {
      throw new MarketingMediaError(
        'invalid_state',
        'This listing is closed. Confirm reopening before publishing it again.',
      )
    }
    const clearingClose = isClosedExisting && input.reopenClosed === true && input.published === true
    const published = isClosedExisting
      ? clearingClose
      : (input.published ?? existing?.published ?? false)

    const nextListingType = input.listingType ?? existing?.listingType ?? 'RENT'
    const nextAgentCea =
      input.agentCea === undefined
        ? (existing?.agentCea ?? branding?.ceaRegistration ?? null)
        : input.agentCea
    const nextWhatsappNumber =
      input.whatsappNumber === undefined
        ? (existing?.whatsappNumber ?? branding?.phone ?? actor?.phone ?? null)
        : input.whatsappNumber
    const nextAgentName =
      input.agentName === undefined
        ? (existing?.agentName ?? actor?.name ?? null)
        : input.agentName
    const nextAgencyLicence =
      input.agencyLicence === undefined
        ? (existing?.agencyLicence ?? defaultAgencyLicence)
        : input.agencyLicence
    const nextAgencyName =
      input.agencyName === undefined
        ? (existing?.agencyName ?? defaultAgencyName)
        : input.agencyName

    const authorityScopeChanged = Boolean(
      existing &&
        (nextListingType !== existing.listingType ||
          normalizeAuthorityField(nextAgentName) !== normalizeAuthorityField(existing.agentName) ||
          normalizeAuthorityField(nextWhatsappNumber) !== normalizeAuthorityField(existing.whatsappNumber) ||
          normalizeAuthorityField(nextAgentCea) !== normalizeAuthorityField(existing.agentCea) ||
          normalizeAuthorityField(nextAgencyName) !== normalizeAuthorityField(existing.agencyName) ||
          normalizeAuthorityField(nextAgencyLicence) !== normalizeAuthorityField(existing.agencyLicence)),
    )

    const nextAskingPrice =
      input.askingPrice === undefined ? (existing?.askingPrice ?? null) : input.askingPrice
    const nextAvailableFrom =
      input.availableFrom === undefined
        ? (existing?.availableFrom ?? null)
        : input.availableFrom
          ? new Date(`${input.availableFrom}T00:00:00.000Z`)
          : null

    const prevAvailIso = existing?.availableFrom?.toISOString().slice(0, 10) ?? null
    const nextAvailIso = nextAvailableFrom?.toISOString().slice(0, 10) ?? null
    const keyTermsChangedWhilePublished =
      Boolean(existing?.published) &&
      published &&
      (existing?.askingPrice !== nextAskingPrice || prevAvailIso !== nextAvailIso)

    let nextAuthorityConfirmedAt = existing?.authorityConfirmedAt ?? null
    let nextAuthorityFormCode = existing?.authorityFormCode ?? null
    const closedWithAuthorityEnded =
      existing?.closedReason === 'AUTHORITY_ENDED' && input.reopenClosed !== true
    if (closedWithAuthorityEnded) {
      nextAuthorityConfirmedAt = null
      nextAuthorityFormCode = null
    } else if (input.confirmExternalAuthority === true) {
      nextAuthorityConfirmedAt =
        authorityScopeChanged || !existing?.authorityConfirmedAt
          ? now
          : existing.authorityConfirmedAt
      nextAuthorityFormCode = 'EXTERNAL_SIGNED'
    } else if (
      authorityScopeChanged ||
      (input.confirmExternalAuthority === false && existing?.authorityFormCode === 'EXTERNAL_SIGNED')
    ) {
      nextAuthorityConfirmedAt = null
      nextAuthorityFormCode = null
    }

    const nextHideUnitNumber = input.hideUnitNumber ?? existing?.hideUnitNumber ?? true
    const nextFloorLevel = input.floorLevel === undefined ? (existing?.floorLevel ?? null) : input.floorLevel
    const nextAllowStagedOnPortals =
      input.allowStagedOnPortals ?? existing?.allowStagedOnPortals ?? false

    const data = {
      published,
      listingType: nextListingType,
      title: input.title,
      askingPrice: nextAskingPrice,
      bedrooms: input.bedrooms === undefined ? (existing?.bedrooms ?? property.bedrooms) : input.bedrooms,
      bathrooms: input.bathrooms === undefined ? (existing?.bathrooms ?? property.bathrooms) : input.bathrooms,
      areaSqft: input.areaSqft === undefined ? (existing?.areaSqft ?? property.areaSqft) : input.areaSqft,
      furnishing: input.furnishing === undefined ? (existing?.furnishing ?? null) : input.furnishing,
      availableFrom: nextAvailableFrom,
      description: input.description === undefined ? (existing?.description ?? null) : input.description,
      whatsappNumber: nextWhatsappNumber,
      agentName: nextAgentName,
      agentCea: nextAgentCea,
      agencyName: nextAgencyName,
      agencyLicence:
        input.agencyLicence === undefined
          ? (existing?.agencyLicence ?? defaultAgencyLicence)
          : input.agencyLicence,
      agencyPhone:
        input.agencyPhone === undefined
          ? (existing?.agencyPhone ?? defaultAgencyPhone)
          : input.agencyPhone,
      agencyAddress:
        input.agencyAddress === undefined
          ? (existing?.agencyAddress ?? null)
          : input.agencyAddress,
      floorLevel: nextFloorLevel,
      hideUnitNumber: nextHideUnitNumber,
      authorityConfirmedAt: nextAuthorityConfirmedAt,
      authorityFormCode: nextAuthorityFormCode,
      allowStagedOnPortals: nextAllowStagedOnPortals,
      ...(input.featuredAssetIds !== undefined ? { featuredAssetIds: input.featuredAssetIds } : {}),
      ...(input.portalPhotoAssetIds !== undefined ? { portalPhotoAssetIds: input.portalPhotoAssetIds } : {}),
      ...(input.preferredBlastChannels !== undefined
        ? { preferredBlastChannels: input.preferredBlastChannels }
        : {}),
      ...(clearingClose ? { closedReason: null, closedAt: null } : {}),
      ...(keyTermsChangedWhilePublished || (published && !existing?.published)
        ? { lastPublishedRevisionAt: now }
        : {}),
      publishedAt: published ? (existing?.publishedAt ?? now) : (existing?.publishedAt ?? null),
    }

    if (published) {
      const ceaAgreementDelegate = (tx as unknown as {
        ceaAgencyAgreement?: Prisma.TransactionClient['ceaAgencyAgreement']
      }).ceaAgencyAgreement
      const ceaAgreements = ceaAgreementDelegate?.findMany
        ? await ceaAgreementDelegate.findMany({
            where: {
              AND: [
                ceaAgreementScope(actorId),
                {
                  propertyId,
                  formCode: { in: ['FORM_3', 'FORM_7'] },
                  status: 'COMPLETED',
                },
              ],
            },
            orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
            select: {
              formCode: true,
              status: true,
              completedAt: true,
              updatedAt: true,
              commencementDate: true,
              expiryDate: true,
            },
          })
        : []
      const authorityEndedAt =
        existing?.closedReason === 'AUTHORITY_ENDED' ? (existing.closedAt ?? null) : null
      const preflight = runListingPreflight({
        country: property.country,
        listingType: data.listingType,
        propertyType: property.type,
        propertyUnit: property.unit,
        hideUnitNumber: data.hideUnitNumber,
        title: data.title,
        description: data.description,
        agentName: data.agentName,
        agentCea: data.agentCea,
        whatsappNumber: data.whatsappNumber,
        agencyName: data.agencyName,
        agencyLicence: data.agencyLicence,
        agencyPhone: data.agencyPhone,
        authorityConfirmedAt: data.authorityConfirmedAt,
        authorityEndedAt,
        ceaAgreements,
        allowStagedOnPortals: data.allowStagedOnPortals,
        now,
      })
      if (preflight.hasBlocker) {
        const blockers = preflight.issues.filter((issue) => issue.severity === 'BLOCK')
        const summary = blockers.map((issue) => issue.message).join(' ')
        throw new ListingValidationError(
          summary || 'Complete required listing compliance details before publishing.',
          blockers,
        )
      }
    }

    if (existing) {
      await tx.propertyListing.update({ where: { id: existing.id }, data })
      if (clearingClose) {
        await tx.listingPlacement.updateMany({
          where: { listingId: existing.id, status: 'REMOVED' },
          data: { status: 'PREPARED', externalUrl: null, externalId: null, removedAt: null },
        })
      } else if (keyTermsChangedWhilePublished) {
        await tx.listingPlacement.updateMany({
          where: { listingId: existing.id, status: 'LIVE' },
          data: { status: 'UPDATE_REQUIRED' },
        })
      }
    } else {
      const publicAddrForSlug = publicMarketingAddress(property, { hideUnitNumber: true })
      await tx.propertyListing.create({
        data: {
          propertyId,
          slug: buildListingSlug(publicAddrForSlug, property.unit),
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

export async function updateListingPlacement(propertyId: string, actorId: string, raw: unknown) {
  const input = updateListingPlacementSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)

  const result = await db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    const property = await lockListingProperty(tx, propertyId, actorId)
    await lockPropertyListingRow(tx, propertyId)
    let listing = await tx.propertyListing.findUnique({ where: { propertyId } })
    const now = new Date()

    if (listing?.closedReason != null && input.status !== 'REMOVED') {
      throw new MarketingMediaError(
        'invalid_state',
        'This listing is closed. Only removal confirmation is allowed until it is reopened.',
      )
    }

    if (input.status === 'LIVE') {
      if (!listing || !listing.published) {
        throw new MarketingMediaError(
          'invalid_state',
          'Publish this listing before marking a placement live.',
        )
      }
      const authorityActive = await hasActivePublicAuthority({
        ...listing,
        property: { country: property.country },
      })
      if (!authorityActive) {
        throw new MarketingMediaError(
          'invalid_state',
          'Owner authority has expired or is missing. Renew authority before marking a placement live.',
        )
      }
    }

    if (!listing) {
      const publicAddress = publicMarketingAddress(property, { hideUnitNumber: true })
      listing = await tx.propertyListing.create({
        data: {
          propertyId,
          slug: buildListingSlug(publicAddress, property.unit),
          published: false,
          title: publicAddress,
          hideUnitNumber: true,
          createdById: actorId,
        },
      })
    }

    const existingPlacement = await tx.listingPlacement.findUnique({
      where: { listingId_channelKey: { listingId: listing.id, channelKey: input.channelKey } },
    })

    const nextBlastedAt =
      input.status === 'LIVE'
        ? (existingPlacement?.blastedAt ?? now)
        : (existingPlacement?.blastedAt ?? null)
    const nextLastRefreshedAt =
      input.status === 'LIVE' ? now : (existingPlacement?.lastRefreshedAt ?? null)
    const nextRemovedAt = input.status === 'REMOVED' ? now : null

    await tx.listingPlacement.upsert({
      where: { listingId_channelKey: { listingId: listing.id, channelKey: input.channelKey } },
      create: {
        listingId: listing.id,
        channelKey: input.channelKey,
        status: input.status,
        externalUrl: input.externalUrl ?? null,
        blastedAt: nextBlastedAt,
        lastRefreshedAt: nextLastRefreshedAt,
        removedAt: nextRemovedAt,
        note: input.note ?? null,
      },
      update: {
        status: input.status,
        ...(input.externalUrl !== undefined ? { externalUrl: input.externalUrl } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        blastedAt: nextBlastedAt,
        lastRefreshedAt: nextLastRefreshedAt,
        removedAt: nextRemovedAt,
      },
    })

    const [allSaved, socialChannelRows] = await Promise.all([
      tx.listingPlacement.findMany({
        where: { listingId: listing.id },
        orderBy: [{ createdAt: 'asc' }],
      }),
      tx.agentSocialChannel.findMany({
        where: { stakeholderId: actorId },
        select: { id: true, provider: true, displayName: true },
      }),
    ])
    const socialLabelMap = buildSocialLabelMap(socialChannelRows)
    const placements = buildWorkspacePlacements(property.country, allSaved, socialLabelMap)
    const placement = placements.find((p) => p.channelKey === input.channelKey)!

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'LISTING_PLACEMENT_UPDATED',
      summary: `marked ${placement.label} placement as ${input.status.toLowerCase()}`,
    })

    return { placement, placements }
  })

  return result
}

/// Closes any active PropertyListing on a property inside an existing DB transaction
/// (e.g. when a new Tenancy, Check-In, or Renewal starts). Revokes active co-broke grants
/// and flags live external placements as REMOVAL_REQUIRED so phantom listings cannot linger.
export async function closeActiveListingForProperty(
  tx: Prisma.TransactionClient,
  propertyId: string,
  actorId: string,
  reason: ListingClosedReason = 'RENTED',
): Promise<boolean> {
  // Partial unit-test transaction mocks for tenancy/renewal tests may omit propertyListing.
  const listingDelegate = (tx as unknown as {
    propertyListing?: Prisma.TransactionClient['propertyListing']
  }).propertyListing
  if (!listingDelegate?.findUnique) return false

  await lockPropertyListingRow(tx, propertyId)
  const existing = await listingDelegate.findUnique({
    where: { propertyId },
    select: { id: true, published: true, closedReason: true },
  })
  if (!existing) return false

  const placementDelegate = (tx as unknown as {
    listingPlacement?: Prisma.TransactionClient['listingPlacement']
  }).listingPlacement
  const livePlacementCount = placementDelegate?.count
    ? await placementDelegate.count({
        where: { listingId: existing.id, status: { in: ['LIVE', 'UPDATE_REQUIRED'] } },
      })
    : 0
  if (!existing.published && livePlacementCount === 0) return false

  const now = new Date()
  await tx.propertyListing.update({
    where: { id: existing.id },
    data: {
      published: false,
      closedReason: reason,
      closedAt: now,
      ...(reason === 'AUTHORITY_ENDED'
        ? { authorityConfirmedAt: null, authorityFormCode: null }
        : {}),
    },
  })
  await tx.cobrokeGrant.updateMany({
    where: { listingId: existing.id, status: 'ACTIVE' },
    data: { status: 'REVOKED' },
  })
  await tx.listingPlacement.updateMany({
    where: { listingId: existing.id, status: { in: ['LIVE', 'UPDATE_REQUIRED'] } },
    data: { status: 'REMOVAL_REQUIRED' },
  })
  await recordEvent(tx, {
    propertyId,
    tenancyId: null,
    inspectionId: null,
    actorId,
    kind: 'LISTING_CLOSED',
    summary: `closed the property listing (${closedReasonLabel(reason)})`,
  })
  return true
}

export async function stopListingMarketing(
  propertyId: string,
  actorId: string,
  raw: unknown,
  options: {
    withdrawSocialPlacement?: (placement: {
      id: string
      listingId: string
      channelKey: string
      externalId: string
      externalUrl: string | null
    }) => Promise<boolean>
  } = {},
) {
  const input = stopListingMarketingSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)

  // Step 1: Identify any social placements eligible for automatic withdrawal before committing DB changes
  // so network calls never hold row locks.
  const preListing = await db.propertyListing.findUnique({
    where: { propertyId },
    include: {
      placements: {
        where: { status: { in: ['LIVE', 'UPDATE_REQUIRED'] } },
      },
    },
  })
  if (!preListing) throw new Error('Listing not found')

  const autoWithdrawnSet = new Set<string>()
  if (input.autoWithdrawSocial && options.withdrawSocialPlacement) {
    for (const p of preListing.placements) {
      if (!p.externalId) continue
      const withdrawn = await options
        .withdrawSocialPlacement({
          id: p.id,
          listingId: p.listingId,
          channelKey: p.channelKey,
          externalId: p.externalId,
          externalUrl: p.externalUrl,
        })
        .catch(() => false)
      if (withdrawn) autoWithdrawnSet.add(p.channelKey)
    }
  }

  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    const property = await lockListingProperty(tx, propertyId, actorId)
    await lockPropertyListingRow(tx, propertyId)
    const listing = await tx.propertyListing.findUnique({
      where: { propertyId },
      include: { placements: { orderBy: [{ createdAt: 'asc' }] } },
    })
    if (!listing) throw new Error('Listing not found')

    const now = new Date()
    await tx.propertyListing.update({
      where: { id: listing.id },
      data: {
        published: false,
        closedReason: input.reason,
        closedAt: now,
        ...(input.reason === 'AUTHORITY_ENDED'
          ? { authorityConfirmedAt: null, authorityFormCode: null }
          : {}),
      },
    })

    await tx.cobrokeGrant.updateMany({
      where: { listingId: listing.id, status: 'ACTIVE' },
      data: { status: 'REVOKED' },
    })

    const autoWithdrawn: string[] = []

    for (const placement of listing.placements) {
      if (autoWithdrawnSet.has(placement.channelKey)) {
        if (placement.status !== 'REMOVED') {
          await tx.listingPlacement.update({
            where: { id: placement.id },
            data: { status: 'REMOVED', removedAt: now },
          })
        }
        autoWithdrawn.push(placement.channelKey)
        continue
      }
      if (placement.status !== 'LIVE' && placement.status !== 'UPDATE_REQUIRED') continue
      await tx.listingPlacement.update({
        where: { id: placement.id },
        data: { status: 'REMOVAL_REQUIRED' },
      })
    }

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'LISTING_CLOSED',
      summary: `stopped listing marketing (${closedReasonLabel(input.reason)})`,
    })

    const [updatedPlacements, socialChannelRows] = await Promise.all([
      tx.listingPlacement.findMany({
        where: { listingId: listing.id },
        orderBy: [{ createdAt: 'asc' }],
      }),
      tx.agentSocialChannel.findMany({
        where: { stakeholderId: actorId },
        select: { id: true, provider: true, displayName: true },
      }),
    ])
    const socialLabelMap = buildSocialLabelMap(socialChannelRows)
    const manualRemovalRequired = updatedPlacements
      .filter((p) => p.status === 'REMOVAL_REQUIRED')
      .map((p) => p.channelKey)

    const publicAddress = publicMarketingAddress(property, {
      hideUnitNumber: listing.hideUnitNumber,
      floorLevel: listing.floorLevel,
    })

    const withdrawalNoticeCopy = buildWithdrawalNoticeCopy({
      publicAddress,
      reason: input.reason,
      country: property.country,
      agentName: listing.agentName,
      agentCea: listing.agentCea,
      whatsappNumber: listing.whatsappNumber,
      agencyName: listing.agencyName,
      agencyLicence: listing.agencyLicence,
      agencyPhone: listing.agencyPhone,
    })

    return {
      ok: true,
      closedReason: input.reason,
      closedAt: now.toISOString(),
      placements: buildWorkspacePlacements(property.country, updatedPlacements, socialLabelMap),
      autoWithdrawn,
      manualRemovalRequired,
      withdrawalNoticeCopy,
    }
  })
}

export async function createCobrokeGrant(propertyId: string, actorId: string, raw: unknown) {
  const input = createCobrokeGrantSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)

  const grant = await db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    const property = await lockListingProperty(tx, propertyId, actorId)
    await lockPropertyListingRow(tx, propertyId)
    const listing = await tx.propertyListing.findUnique({ where: { propertyId } })
    if (!listing) throw new Error('Listing not found')
    if (listing.closedReason) {
      throw new MarketingMediaError(
        'invalid_state',
        'Reopen this listing before creating an authorised co-broke link.',
      )
    }
    if (property.country === 'MY' && !input.cobrokeAgencyPhone) {
      throw new ListingValidationError(
        'Add the co-broker firm office phone number before creating a Malaysian co-broke link (required under MEAS 6.2).',
        [
          {
            id: 'missing_cobroke_agency_phone',
            severity: 'BLOCK',
            field: 'cobrokeAgencyPhone',
            message:
              'Add the co-broker firm office phone number before creating a Malaysian co-broke link (required under MEAS 6.2).',
            suggestion: 'Example: +60 3 2123 4567.',
          },
        ],
      )
    }

    const token = `cb_${randomBytes(24).toString('base64url')}`
    const created = await tx.cobrokeGrant.create({
      data: {
        listingId: listing.id,
        token,
        cobrokeName: input.cobrokeName,
        cobrokeCea: input.cobrokeCea,
        cobrokePhone: input.cobrokePhone,
        cobrokeAgencyName: input.cobrokeAgencyName,
        cobrokeAgencyLicence: input.cobrokeAgencyLicence,
        cobrokeAgencyPhone: input.cobrokeAgencyPhone ?? null,
        status: 'ACTIVE',
        approvedById: actorId,
      },
    })

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'COBROKE_GRANT_CREATED',
      summary: `authorised co-broke link for ${input.cobrokeName}`,
    })

    return created
  })

  return {
    grant: {
      id: grant.id,
      token: grant.token,
      url: `${listingOrigin()}/l/cb/${grant.token}`,
      cobrokeName: grant.cobrokeName,
      cobrokeCea: grant.cobrokeCea,
      cobrokePhone: grant.cobrokePhone,
      cobrokeAgencyName: grant.cobrokeAgencyName,
      cobrokeAgencyLicence: grant.cobrokeAgencyLicence,
      cobrokeAgencyPhone: grant.cobrokeAgencyPhone ?? null,
      status: grant.status,
      createdAt: grant.createdAt.toISOString(),
    },
  }
}

export async function revokeCobrokeGrant(propertyId: string, actorId: string, raw: unknown) {
  const input = revokeCobrokeGrantSchema.parse(raw)
  await authorizeListingProperty(propertyId, actorId)

  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    await lockListingProperty(tx, propertyId, actorId)
    await lockPropertyListingRow(tx, propertyId)
    const grant = await tx.cobrokeGrant.findFirst({
      where: {
        id: input.grantId,
        listing: { propertyId },
      },
      select: { id: true, cobrokeName: true, status: true },
    })
    if (!grant) throw new Error('Co-broke grant not found')

    if (grant.status !== 'REVOKED') {
      await tx.cobrokeGrant.update({
        where: { id: grant.id },
        data: { status: 'REVOKED' },
      })
      await recordEvent(tx, {
        propertyId,
        tenancyId: null,
        inspectionId: null,
        actorId,
        kind: 'COBROKE_GRANT_REVOKED',
        summary: `revoked co-broke link for ${grant.cobrokeName}`,
      })
    }

    return { ok: true, grantId: grant.id }
  })
}

export type PublicCobrokeAttribution = {
  name: string
  cea: string
  phone: string
  agencyName: string
  agencyLicence: string
  agencyPhone?: string | null
}

export type PublicStatutoryAttribution = {
  agentName: string | null
  agentCea: string | null
  agentPhone: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone: string | null
}

async function hasActivePublicAuthority(listing: {
  propertyId: string
  published?: boolean
  listingType: string
  authorityConfirmedAt?: Date | null
  closedReason?: string | null
  closedAt?: Date | null
  property: { country: string }
}): Promise<boolean> {
  if (listing.published !== true) return true
  if (listing.authorityConfirmedAt != null) return true
  if (listing.property.country !== 'SG' || listing.listingType !== 'RENT') {
    return false
  }
  const ceaDelegate = (db as unknown as {
    ceaAgencyAgreement?: typeof db.ceaAgencyAgreement
  }).ceaAgencyAgreement
  const ceaAgreements = ceaDelegate?.findMany
    ? await ceaDelegate.findMany({
        where: {
          propertyId: listing.propertyId,
          formCode: { in: ['FORM_3', 'FORM_7'] },
          status: 'COMPLETED',
        },
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
        select: {
          formCode: true,
          status: true,
          completedAt: true,
          updatedAt: true,
          commencementDate: true,
          expiryDate: true,
        },
      })
    : []
  const now = new Date()
  const authorityEndedAt =
    listing.closedReason === 'AUTHORITY_ENDED' ? (listing.closedAt ?? null) : null
  return ceaAgreements.some((agreement) =>
    isCeaAgreementInForce(agreement, {
      country: listing.property.country,
      listingType: listing.listingType,
      authorityEndedAt,
      now,
    }),
  )
}

async function loadPublicListingByWhere(
  where: Prisma.PropertyListingWhereInput,
  options: {
    unbranded?: boolean
    cobrokeAttribution?: PublicCobrokeAttribution | null
  } = {},
) {
  const listing = await db.propertyListing.findFirst({
    where: {
      ...where,
      property: { trashedAt: null, archivedAt: null },
      OR: [{ published: true }, { closedReason: { not: null } }],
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

  const unbranded = options.unbranded === true
  const hideUnitNumber = listing.hideUnitNumber !== false
  const publicAddress = publicMarketingAddress(listing.property, {
    hideUnitNumber,
    floorLevel: listing.floorLevel ?? null,
  })
  const publicTitle = safePublicTitle(listing.title, {
    hideUnitNumber,
    unit: listing.property.unit,
    fallbackAddress: publicAddress,
    propertyType: listing.property.type,
  })
  const publicDescription = listing.description
    ? cleanForbiddenPunctuation(
        hideUnitNumber
          ? maskUnitFromText(listing.description, listing.property.unit)
          : listing.description,
      ).trim() || null
    : null

  let effectiveClosedReason = listing.closedReason
  let effectiveClosedAt = listing.closedAt
  if (
    !effectiveClosedReason &&
    listing.published === true &&
    listing.authorityConfirmedAt == null
  ) {
    const stillAuthorized = await hasActivePublicAuthority(listing)
    if (!stillAuthorized) {
      effectiveClosedReason = 'AUTHORITY_ENDED'
      effectiveClosedAt = null
    }
  }

  if (effectiveClosedReason) {
    return {
      id: listing.id,
      slug: unbranded ? '' : listing.slug,
      title: publicTitle,
      address: publicAddress,
      hideUnitNumber,
      postalCode: listing.property.postalCode,
      propertyType: listing.property.type,
      country: listing.property.country,
      currency: currency(listing.property.country),
      listingType: listing.listingType,
      askingPrice: null,
      bedrooms: listing.bedrooms,
      bathrooms: listing.bathrooms,
      areaSqft: listing.areaSqft,
      furnishing: listing.furnishing,
      floorLevel: listing.floorLevel ?? null,
      availableFrom: null,
      description: null,
      closedReason: effectiveClosedReason,
      closedAt: effectiveClosedAt?.toISOString() ?? null,
      whatsappNumber: null,
      agentName: null,
      agentCea: null,
      agencyName: null,
      agencyLicence: null,
      agencyPhone: null,
      agencyAddress: null,
      cobrokeAttribution: null,
      statutoryAttribution: null,
      photos: [],
      floorPlans: [],
    }
  }

  const allAssets = listing.property.marketingAssets
  const rootAssetById = new Map(allAssets.map((a) => [a.id, a]))
  const chosen = selectHeroShowcaseAssets(allAssets, listing.featuredAssetIds ?? [])

  const floorPlanRows = listing.property.floorPlans ?? []
  const pathsSet = new Set<string>()
  for (const a of chosen) {
    pathsSet.add(a.storagePath)
    if (a.posterPath) pathsSet.add(a.posterPath)
    if (a.variant === 'STAGED' && a.sourceAssetId) {
      const sourceOriginal = rootAssetById.get(a.sourceAssetId)
      if (sourceOriginal) pathsSet.add(sourceOriginal.storagePath)
    }
  }
  for (const plan of floorPlanRows) {
    pathsSet.add(plan.storagePath)
    if (plan.posterPath) pathsSet.add(plan.posterPath)
  }
  const paths = [...pathsSet]
  const urls = paths.length ? await createDownloadUrls(paths) : new Map<string, string>()

  const cobrokeAttribution = options.cobrokeAttribution ?? null
  const statutoryAttribution: PublicStatutoryAttribution | null = unbranded && !cobrokeAttribution
    ? {
        agentName: listing.agentName ?? null,
        agentCea: listing.agentCea ?? null,
        agentPhone: listing.whatsappNumber ?? null,
        agencyName: listing.agencyName ?? null,
        agencyLicence: listing.agencyLicence ?? null,
        agencyPhone: listing.agencyPhone ?? null,
      }
    : null

  const maskPublicLabel = (raw: string | null | undefined, fallback: string): string => {
    const trimmed = raw?.trim() ?? ''
    if (!trimmed) return fallback
    const cleaned = cleanForbiddenPunctuation(
      hideUnitNumber ? maskUnitFromText(trimmed, listing.property.unit) : trimmed,
    ).trim()
    return cleaned || fallback
  }

  return {
    id: listing.id,
    slug: unbranded ? '' : listing.slug,
    title: publicTitle,
    address: publicAddress,
    hideUnitNumber,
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
    floorLevel: listing.floorLevel ?? null,
    availableFrom: listing.availableFrom?.toISOString().slice(0, 10) ?? null,
    description: publicDescription,
    closedReason: null,
    closedAt: null,
    whatsappNumber: unbranded ? null : listing.whatsappNumber,
    agentName: unbranded ? null : listing.agentName,
    agentCea: unbranded ? null : listing.agentCea,
    agencyName: unbranded ? null : listing.agencyName,
    agencyLicence: unbranded ? null : (listing.agencyLicence ?? null),
    agencyPhone: unbranded ? null : (listing.agencyPhone ?? null),
    agencyAddress: unbranded ? null : (listing.agencyAddress ?? null),
    cobrokeAttribution,
    statutoryAttribution,
    photos: chosen.map((a) => {
      const sourceOriginal =
        a.variant === 'STAGED' && a.sourceAssetId ? rootAssetById.get(a.sourceAssetId) : null
      return {
        id: a.id,
        roomLabel: maskPublicLabel(a.roomLabel, 'Property photo'),
        variant: a.variant,
        isVirtuallyStaged: a.variant === 'STAGED',
        url: urls.get(a.storagePath)!,
        posterUrl: a.posterPath ? (urls.get(a.posterPath) ?? null) : null,
        originalUrl: sourceOriginal ? (urls.get(sourceOriginal.storagePath) ?? null) : null,
      }
    }),
    floorPlans: floorPlanRows.map((plan) => ({
      id: plan.id,
      label: maskPublicLabel(plan.label, 'Floor plan'),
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
        label: maskPublicLabel(pin.label, 'Room'),
        roomKey: pin.roomKey ? maskPublicLabel(pin.roomKey, 'room') : pin.roomKey,
      })),
    })),
  }
}

export async function getPublicListing(slug: string) {
  return loadPublicListingByWhere({ slug })
}

export async function loadPublicCobrokeListing(token: string) {
  if (!token || token.length < 16 || token.length > 256) return null

  const grantDelegate = (db as unknown as {
    cobrokeGrant?: typeof db.cobrokeGrant
  }).cobrokeGrant
  if (grantDelegate?.findUnique) {
    const grant = await grantDelegate.findUnique({
      where: { token },
      select: {
        listingId: true,
        status: true,
        expiresAt: true,
        cobrokeName: true,
        cobrokeCea: true,
        cobrokePhone: true,
        cobrokeAgencyName: true,
        cobrokeAgencyLicence: true,
        cobrokeAgencyPhone: true,
        listing: { select: { closedReason: true } },
      },
    })
    if (grant) {
      if (grant.listing.closedReason) {
        return loadPublicListingByWhere({ id: grant.listingId }, { unbranded: true })
      }
      const expired = grant.expiresAt != null && grant.expiresAt <= new Date()
      if (grant.status !== 'ACTIVE' || expired) {
        return null
      }
      return loadPublicListingByWhere(
        { id: grant.listingId },
        {
          unbranded: true,
          cobrokeAttribution: {
            name: grant.cobrokeName,
            cea: grant.cobrokeCea,
            phone: grant.cobrokePhone,
            agencyName: grant.cobrokeAgencyName,
            agencyLicence: grant.cobrokeAgencyLicence,
            agencyPhone: grant.cobrokeAgencyPhone ?? null,
          },
        },
      )
    }
  }

  const listingId = decodeCobrokeToken(token)
  if (!listingId) return null
  return loadPublicListingByWhere({ id: listingId }, { unbranded: true })
}

export async function getCobrokeListing(token: string) {
  return loadPublicCobrokeListing(token)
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
    where: { slug, published: true, closedReason: null, property: { trashedAt: null, archivedAt: null } },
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
  const input = recordListingEventSchema.parse(raw)
  let listingId: string | null = null
  let isActiveGrant = false

  const grantDelegate = (db as unknown as {
    cobrokeGrant?: typeof db.cobrokeGrant
  }).cobrokeGrant
  if (grantDelegate?.findUnique) {
    const grant = await grantDelegate.findUnique({
      where: { token },
      select: { listingId: true, status: true, expiresAt: true },
    })
    if (grant) {
      const expired = grant.expiresAt != null && grant.expiresAt <= new Date()
      if (grant.status !== 'ACTIVE' || expired) return { ok: false }
      listingId = grant.listingId
      isActiveGrant = true
    }
  }

  if (!listingId) {
    listingId = decodeCobrokeToken(token)
  }
  if (!listingId) return { ok: false }
  if (!isActiveGrant && (input.kind === 'WHATSAPP_CLICK' || input.kind === 'CALL_CLICK')) {
    return { ok: false }
  }
  const listing = await db.propertyListing.findFirst({
    where: { id: listingId, published: true, closedReason: null, property: { trashedAt: null, archivedAt: null } },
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
    where: { slug, published: true, closedReason: null, property: { trashedAt: null, archivedAt: null } },
    select: {
      id: true,
      propertyId: true,
      published: true,
      listingType: true,
      authorityConfirmedAt: true,
      closedReason: true,
      closedAt: true,
      title: true,
      createdById: true,
      property: {
        select: {
          country: true,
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
  if (!(await hasActivePublicAuthority(listing))) {
    throw new Error('Listing not found')
  }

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
  const candidates = [
    ...new Set(
      [
        listing.createdById,
        listing.property.tenancies[0]?.agentId,
        listing.property.createdById,
      ].filter((id): id is string => Boolean(id)),
    ),
  ]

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
