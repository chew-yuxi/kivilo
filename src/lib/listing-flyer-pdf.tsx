// @react-pdf/renderer Image draws into the PDF and does not accept an HTML alt prop.
/* eslint-disable jsx-a11y/alt-text */
import { GetObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { db } from '@/lib/db'
import { marketingPropertyScope } from '@/lib/marketing-media'
import { getBranding } from '@/lib/branding'
import { listPropertyFloorPlans } from '@/lib/floor-plans'
import { createCobrokeToken } from '@/lib/cobroke-token'
import { CAPTURE_BUCKET, createDownloadUrls, s3Client } from '@/lib/storage'
import { countryName } from '@/lib/country'
import { listingOrigin } from '@/lib/listings'

Font.registerHyphenationCallback((word) => [word])

export type ListingFlyerMode = 'branded' | 'neutral'

export type ListingFlyerPhoto = {
  id: string
  roomLabel: string
  variant: string
  isVirtuallyStaged: boolean
  url?: string | null
  storagePath?: string | null
  buffer?: Buffer | Uint8Array | null
  dataUri?: string | null
}

export type ListingFlyerFloorPlan = {
  label: string
  mimeType: string
  url?: string | null
  posterUrl?: string | null
  storagePath?: string | null
  posterPath?: string | null
  buffer?: Buffer | Uint8Array | null
  dataUri?: string | null
}

export type ListingFlyerData = {
  propertyId: string
  listingId: string | null
  slug: string | null
  title: string
  country: 'SG' | 'MY'
  listingType: 'RENT' | 'SALE'
  propertyTypeLabel?: string | null
  askingPrice: number | null
  line1: string
  unit: string | null
  postalCode: string
  floorLevel: string | null
  hideUnitNumber: boolean
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  availableFrom: string | null
  description: string | null
  agentName: string | null
  agentCea: string | null
  whatsappNumber: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone: string | null
  agencyAddress?: string | null
  publicUrl: string | null
  cobrokeUrl: string | null
  photos: ListingFlyerPhoto[]
  originalPhotos?: ListingFlyerPhoto[]
  floorPlan: ListingFlyerFloorPlan | null
}

export type RenderFlyerOptions = {
  mode?: ListingFlyerMode
  fetchFn?: typeof fetch
  maxImageBytes?: number
  imageTimeoutMs?: number
  s3?: Pick<S3Client, 'send'>
  bucket?: string
}

export const VIRTUAL_STAGING_DISCLOSURE = 'Virtually staged. Furniture shown is illustrative.'

const DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024
const DEFAULT_IMAGE_TIMEOUT_MS = 8_000

const FLOOR_LEVEL_LABELS: Record<string, string> = {
  GROUND: 'Ground Floor',
  LOW_FLOOR: 'Low Floor',
  MID_FLOOR: 'Mid Floor',
  HIGH_FLOOR: 'High Floor',
  PENTHOUSE: 'Penthouse',
}

const PREFIXED_UNIT_REGEX =
  /\b(?:unit|apt|apartment|suite|lot)\s*(?:no\.?\s*)?#?(?:[A-Za-z0-9]{1,3}-)?[A-Za-z]?\d{1,3}[A-Za-z]?-\d{1,4}[A-Za-z]?\b/gi

const HASH_UNIT_REGEX =
  /#(?:[A-Za-z0-9]{1,3}-)?[A-Za-z]?\d{1,3}[A-Za-z]?-\d{1,4}[A-Za-z]?\b/g

const THREE_SEGMENT_MY_UNIT_REGEX =
  /(?<![A-Za-z0-9+/#-])(?:[A-Za-z]{1,2}\d?-\d{1,2}[A-Za-z]?-\d{1,3}[A-Za-z]?)(?=$|[\s,.;:!?)\]])/g

const BARE_FLOOR_UNIT_REGEX =
  /(?<![A-Za-z0-9+$#/-])(?:(?:B\d|\d{2})-\d{2,3}[A-Za-z]?|\d{1,2}-0\d{1,2}[A-Za-z]?)(?=$|[\s,.;:!?)\]])(?!\s*(?:sqft|sq\.?\s*ft|sf|sqm|m2|min|mins|minute|minutes|km|m\b|yr|yrs|year|years|mo|month|months|bed|beds|bedroom|bedrooms|bath|baths|pax|person|people|car|cars|slot|slots|%)\b)/gi

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function cleanPublicText(raw: string): string {
  return raw
    .replace(/\u2014|\u2013|\u00b7/g, ', ')
    .replace(/-{2,}/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function formatPropertyTypeLabel(propertyType: string | null | undefined): string | null {
  switch (propertyType?.trim().toUpperCase()) {
    case 'HDB':
      return 'HDB Flat'
    case 'PRIVATE_NON_LANDED':
    case 'CONDO':
    case 'CONDOMINIUM':
      return 'Condominium'
    case 'LANDED':
      return 'Landed Home'
    case 'COMMERCIAL':
      return 'Commercial'
    default:
      return null
  }
}

export function formatFloorLevel(floorLevel: string | null | undefined): string | null {
  if (!floorLevel) return null
  return FLOOR_LEVEL_LABELS[floorLevel.trim().toUpperCase()] ?? null
}

/// Strips private unit numbers (SG 2-segment, MY 3-segment, prefixed, bare, and explicit unit
/// with or without leading `#`) from any public-facing text.
export function maskPrivateUnitNumbers(
  text: string,
  explicitUnit?: string | null,
): string {
  let out = cleanPublicText(text)
    .replace(PREFIXED_UNIT_REGEX, '')
    .replace(HASH_UNIT_REGEX, '')
    .replace(THREE_SEGMENT_MY_UNIT_REGEX, '')
    .replace(BARE_FLOOR_UNIT_REGEX, '')

  const rawUnit = explicitUnit?.trim()
  if (rawUnit) {
    const withoutHash = rawUnit.replace(/^#+/, '').trim()
    const variants = [...new Set([rawUnit, withoutHash, `#${withoutHash}`].filter((v) => v.length >= 2))]
    variants.sort((a, b) => b.length - a.length)
    for (const variant of variants) {
      const escaped = escapeRegex(variant)
      out = out.replace(
        new RegExp(`(?:^|[\\s,(])(?:(?:unit|apt|apartment|suite|lot)\\s*(?:no\\.?\\s*)?)?${escaped}(?=$|[\\s,.;:!?\\)\\]])`, 'gi'),
        (match) => (/^[\s,(]/.test(match) ? match[0] : ''),
      )
    }
  }

  return out
    .split('\n')
    .map((line) =>
      line
        .replace(/\(\s*\)/g, '')
        .replace(/\[\s*\]/g, '')
        .replace(/,[ \t]*,/g, ',')
        .replace(/^[ \t]*,[ \t]*/g, '')
        .replace(/[ \t]*,[ \t]*$/g, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+([,.;:!?])/g, '$1')
        .trim(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/// Formats the public address for flyers, social cards, and co-broke materials.
/// Never leaks unit number when `hideUnitNumber` is true (default).
export function formatPublicListingAddress(input: {
  line1: string
  unit?: string | null
  postalCode: string
  country: 'SG' | 'MY' | string
  floorLevel?: string | null
  hideUnitNumber?: boolean | null
}): string {
  const hideUnit = input.hideUnitNumber !== false
  const line1 = hideUnit
    ? maskPrivateUnitNumbers(input.line1, input.unit)
    : cleanPublicText(input.line1)
  const unit = !hideUnit && input.unit?.trim() ? cleanPublicText(input.unit) : null
  const floorLabel = formatFloorLevel(input.floorLevel)
  const postal = input.postalCode.trim()
  const country = input.country === 'MY' ? 'MY' : 'SG'
  const locality = country === 'SG'
    ? (postal ? `Singapore ${postal}` : 'Singapore')
    : (postal ? `${postal} ${countryName('MY')}` : countryName('MY'))

  const parts = [
    unit,
    line1 || null,
    hideUnit ? floorLabel : null,
    locality,
  ].filter((part): part is string => Boolean(part))

  return parts.join(', ')
}

/// Resolves a public-safe listing title, stripping private unit numbers when `hideUnitNumber` is true
/// and falling back to the clean public address or property type label if masking empties the title.
export function resolvePublicListingTitle(input: {
  title?: string | null
  line1: string
  unit?: string | null
  postalCode: string
  country: 'SG' | 'MY' | string
  floorLevel?: string | null
  hideUnitNumber?: boolean | null
  propertyTypeLabel?: string | null
}): string {
  const hideUnit = input.hideUnitNumber !== false
  const rawTitle = input.title?.trim() ?? ''
  if (rawTitle) {
    const cleaned = hideUnit
      ? maskPrivateUnitNumbers(rawTitle, input.unit)
      : cleanPublicText(rawTitle)
    if (cleaned) return cleaned
  }
  const publicAddr = formatPublicListingAddress(input)
  if (publicAddr) return publicAddr
  return input.propertyTypeLabel?.trim() || 'Property Listing'
}

export function formatListingPrice(input: {
  country: 'SG' | 'MY' | string
  listingType: 'RENT' | 'SALE' | string
  askingPrice: number | null
}): string {
  if (input.askingPrice == null || input.askingPrice <= 0) {
    return 'Price on request'
  }
  const formatted = input.askingPrice.toLocaleString('en-SG')
  const base = input.country === 'MY' ? `RM ${formatted}` : `S$${formatted}`
  return input.listingType === 'RENT' ? `${base}/mo` : base
}

export function formatFurnishingLabel(furnishing: string | null | undefined): string | null {
  if (furnishing === 'FULLY_FURNISHED') return 'Fully furnished'
  if (furnishing === 'PARTIALLY_FURNISHED') return 'Partially furnished'
  if (furnishing === 'UNFURNISHED') return 'Unfurnished'
  return null
}

export function formatListingSpecs(input: {
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
}): string[] {
  const specs: string[] = []
  if (input.bedrooms != null) {
    specs.push(input.bedrooms === 0 ? 'Studio' : `${input.bedrooms} Bed`)
  }
  if (input.bathrooms != null) {
    specs.push(`${input.bathrooms} Bath`)
  }
  if (input.areaSqft != null && input.areaSqft > 0) {
    specs.push(`${input.areaSqft.toLocaleString('en-SG')} sqft`)
  }
  const furnishingLabel = formatFurnishingLabel(input.furnishing)
  if (furnishingLabel) {
    specs.push(furnishingLabel)
  }
  return specs
}

export type StatutoryField = {
  label: string
  value: string
}

export type StatutoryFormattingOptions = {
  includeDirectContact?: boolean
}

/// Formats agent registration tag without duplicating REN, REA, PEA, or CEA prefixes.
export function formatAgentRegistrationLabel(country: 'SG' | 'MY' | string, agentCea: string): string {
  const trimmed = cleanPublicText(agentCea)
  if (country === 'MY') {
    if (/^(?:REN|REA|PEA)(?:\s|-|\d)/i.test(trimmed)) {
      return trimmed
    }
    return `REN ${trimmed}`
  }
  if (/^CEA(?:\s|\d)/i.test(trimmed)) {
    return trimmed
  }
  return `CEA ${trimmed}`
}

/// Sanitizes a photo caption or floor plan label so private unit numbers never leak
/// when `hideUnitNumber` is enabled, falling back cleanly if masking empties the label.
export function sanitizePublicLabel(
  label: string | null | undefined,
  fallback: string,
  options: { hideUnitNumber?: boolean | null; unit?: string | null } = {},
): string {
  const hideUnit = options.hideUnitNumber !== false
  const cleaned = label?.trim()
    ? (hideUnit ? maskPrivateUnitNumbers(label, options.unit) : cleanPublicText(label))
    : ''
  return cleaned || fallback
}

/// Builds the mandatory 5-field SG CEA or 6-field MY BOVAEP attribution block
/// (plus firm address when present). Even in neutral co-broke mode, the registered
/// salesperson contact phone and MY firm office telephone remain in the quiet statutory
/// attribution footer per CEA s2.1 and MEAS s6.2.2.
export function buildStatutoryAttributionFields(
  input: {
    country: 'SG' | 'MY' | string
    agentName: string | null
    agentCea: string | null
    whatsappNumber: string | null
    agencyName: string | null
    agencyLicence: string | null
    agencyPhone?: string | null
    agencyAddress?: string | null
  },
): StatutoryField[] {
  const isMy = input.country === 'MY'
  const fields: StatutoryField[] = []
  if (input.agentName?.trim()) {
    fields.push({ label: isMy ? 'Negotiator' : 'Salesperson', value: cleanPublicText(input.agentName) })
  }
  if (input.agentCea?.trim()) {
    fields.push({ label: isMy ? 'REN / REA / PEA No.' : 'CEA Reg No.', value: cleanPublicText(input.agentCea) })
  }
  if (input.whatsappNumber?.trim()) {
    fields.push({ label: 'Contact', value: cleanPublicText(input.whatsappNumber) })
  }
  if (input.agencyName?.trim()) {
    fields.push({ label: isMy ? 'Agency Firm' : 'Estate Agent', value: cleanPublicText(input.agencyName) })
  }
  if (input.agencyLicence?.trim()) {
    fields.push({ label: isMy ? 'Firm Reg No.' : 'Licence No.', value: cleanPublicText(input.agencyLicence) })
  }
  if (isMy && input.agencyPhone?.trim()) {
    fields.push({ label: 'Firm Phone', value: cleanPublicText(input.agencyPhone) })
  }
  if (input.agencyAddress?.trim()) {
    fields.push({ label: isMy ? 'Firm Address' : 'Office Address', value: cleanPublicText(input.agencyAddress) })
  }
  return fields
}

/// Compact statutory attribution string (uses pipes, never middle dots or dashes).
/// Retains registered salesperson contact phone and MY firm office phone even in neutral
/// co-broke mode per CEA s2.1 and MEAS s6.2.2.
export function formatStatutoryAttributionLine(
  input: {
    country: 'SG' | 'MY' | string
    agentName: string | null
    agentCea: string | null
    whatsappNumber: string | null
    agencyName: string | null
    agencyLicence: string | null
    agencyPhone?: string | null
    agencyAddress?: string | null
  },
): string {
  const isMy = input.country === 'MY'
  const parts: string[] = []
  if (input.agentName?.trim()) parts.push(cleanPublicText(input.agentName))
  if (input.agentCea?.trim()) parts.push(formatAgentRegistrationLabel(input.country, input.agentCea))
  if (input.whatsappNumber?.trim()) parts.push(cleanPublicText(input.whatsappNumber))
  if (input.agencyName?.trim()) parts.push(cleanPublicText(input.agencyName))
  if (input.agencyLicence?.trim()) {
    const cleanLic = cleanPublicText(input.agencyLicence)
    parts.push(/^(?:Firm|Lic)\s/i.test(cleanLic) ? cleanLic : `${isMy ? 'Firm' : 'Lic'} ${cleanLic}`)
  }
  if (isMy && input.agencyPhone?.trim()) parts.push(`Office ${cleanPublicText(input.agencyPhone)}`)
  if (input.agencyAddress?.trim()) parts.push(cleanPublicText(input.agencyAddress))
  return parts.join(' | ')
}

export function cleanFlyerDescription(
  raw: string | null | undefined,
  maxLength = 420,
  options: { hideUnitNumber?: boolean | null; unit?: string | null } = {},
): string | null {
  if (!raw) return null
  const hideUnit = options.hideUnitNumber !== false
  const stripped = hideUnit
    ? maskPrivateUnitNumbers(raw, options.unit)
    : cleanPublicText(raw)
  if (!stripped) return null
  if (stripped.length <= maxLength) return stripped
  const cut = stripped.lastIndexOf(' ', maxLength - 3)
  const end = cut > 80 ? cut : maxLength - 3
  return `${stripped.slice(0, end).trimEnd()}...`
}

export function hasStagedPhoto(photos: ReadonlyArray<{ isVirtuallyStaged?: boolean; variant?: string }>): boolean {
  return photos.some((p) => p.isVirtuallyStaged === true || p.variant === 'STAGED')
}

/// Downloads a remote image URL with bounded byte cap and timeout, returning raw bytes or null on failure.
export async function fetchImageBufferSafe(
  url: string,
  options: { fetchFn?: typeof fetch; maxBytes?: number; timeoutMs?: number } = {},
): Promise<Buffer | null> {
  const fetchFn = options.fetchFn ?? fetch
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_IMAGE_BYTES
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchFn(url, {
      method: 'GET',
      signal: controller.signal,
    })
    if (!response.ok) return null

    const declaredLength = Number(response.headers.get('content-length') ?? '0')
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return null
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
    if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
      return null
    }

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let total = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined)
          return null
        }
        chunks.push(value)
      }
      const buf = Buffer.concat(chunks)
      return buf.length > 0 ? buf : null
    }

    const arr = await response.arrayBuffer()
    if (arr.byteLength === 0 || arr.byteLength > maxBytes) return null
    return Buffer.from(arr)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export type StorageDownloadOutcome =
  | { ok: true; buffer: Buffer }
  | { ok: false; reason: 'oversized' | 'timeout' | 'failed' }

/// Downloads an image object from private S3/R2 storage with a strict byte cap (default 8 MiB)
/// and timeout (default 8s), aborting before buffering oversized assets into memory.
export async function downloadStorageBufferSafe(
  storagePath: string,
  options: {
    maxBytes?: number
    timeoutMs?: number
    s3?: Pick<S3Client, 'send'>
    bucket?: string
  } = {},
): Promise<StorageDownloadOutcome> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_IMAGE_BYTES
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS
  const bucket = options.bucket ?? (process.env.S3_BUCKET?.trim() || CAPTURE_BUCKET)

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const closeBody = async (rawBody: unknown) => {
    const body = rawBody as { destroy?: () => void; cancel?: () => Promise<unknown> } | undefined
    if (body?.destroy) body.destroy()
    else if (body?.cancel) await body.cancel().catch(() => undefined)
  }

  try {
    const client = options.s3 ?? s3Client()
    const res = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: storagePath }),
      { abortSignal: controller.signal },
    )
    if (res.ContentLength != null && Number.isFinite(res.ContentLength) && res.ContentLength > maxBytes) {
      await closeBody(res.Body)
      return { ok: false, reason: 'oversized' }
    }
    const contentType = (res.ContentType ?? '').toLowerCase()
    if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
      await closeBody(res.Body)
      return { ok: false, reason: 'failed' }
    }
    if (!res.Body) return { ok: false, reason: 'failed' }

    const body = res.Body as {
      transformToWebStream?: () => ReadableStream<Uint8Array>
      [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array | Buffer | string>
      transformToByteArray?: () => Promise<Uint8Array>
    }

    if (typeof body.transformToWebStream === 'function') {
      const reader = body.transformToWebStream().getReader()
      const chunks: Uint8Array[] = []
      let total = 0
      while (true) {
        if (controller.signal.aborted) {
          await reader.cancel().catch(() => undefined)
          return { ok: false, reason: timedOut ? 'timeout' : 'failed' }
        }
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined)
          return { ok: false, reason: 'oversized' }
        }
        chunks.push(value)
      }
      const buf = Buffer.concat(chunks)
      return buf.length > 0 ? { ok: true, buffer: buf } : { ok: false, reason: 'failed' }
    }

    if (typeof body[Symbol.asyncIterator] === 'function') {
      const chunks: Buffer[] = []
      let total = 0
      for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
        if (controller.signal.aborted) {
          await closeBody(res.Body)
          return { ok: false, reason: timedOut ? 'timeout' : 'failed' }
        }
        const bufChunk = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk)
        total += bufChunk.byteLength
        if (total > maxBytes) {
          await closeBody(res.Body)
          return { ok: false, reason: 'oversized' }
        }
        chunks.push(bufChunk)
      }
      const buf = Buffer.concat(chunks)
      return buf.length > 0 ? { ok: true, buffer: buf } : { ok: false, reason: 'failed' }
    }

    if (typeof body.transformToByteArray === 'function') {
      const arr = await body.transformToByteArray()
      if (arr.byteLength === 0) return { ok: false, reason: 'failed' }
      if (arr.byteLength > maxBytes) return { ok: false, reason: 'oversized' }
      return { ok: true, buffer: Buffer.from(arr) }
    }

    return { ok: false, reason: 'failed' }
  } catch {
    return { ok: false, reason: timedOut ? 'timeout' : 'failed' }
  } finally {
    clearTimeout(timer)
  }
}

/// Converts raw image bytes into a JPEG data URI sized cleanly for PDF embedding.
/// @react-pdf/renderer only supports JPEG and PNG, so WebP/HEIF/oversized photos are normalized via sharp.
async function normalizeToPdfDataUri(
  rawBytes: Buffer | Uint8Array,
  maxDimension = 1400,
): Promise<string | null> {
  try {
    const jpeg = await sharp(rawBytes)
      .rotate()
      .resize(maxDimension, maxDimension, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer()
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch {
    return null
  }
}

async function resolvePhotoDataUri(
  photo: {
    dataUri?: string | null
    buffer?: Buffer | Uint8Array | null
    storagePath?: string | null
    url?: string | null
  },
  options: RenderFlyerOptions,
  maxDimension = 1400,
): Promise<string | null> {
  const maxBytes = options.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES
  if (photo.dataUri && photo.dataUri.startsWith('data:image/')) {
    return photo.dataUri
  }
  if (photo.buffer && photo.buffer.byteLength > 0) {
    if (photo.buffer.byteLength > maxBytes) return null
    return normalizeToPdfDataUri(photo.buffer, maxDimension)
  }
  if (photo.storagePath) {
    const storageResult = await downloadStorageBufferSafe(photo.storagePath, {
      maxBytes,
      timeoutMs: options.imageTimeoutMs,
      s3: options.s3,
      bucket: options.bucket,
    })
    if (storageResult.ok) {
      const uri = await normalizeToPdfDataUri(storageResult.buffer, maxDimension)
      if (uri) return uri
    } else if (storageResult.reason === 'oversized') {
      return null
    }
  }
  if (photo.url) {
    const fetched = await fetchImageBufferSafe(photo.url, {
      fetchFn: options.fetchFn,
      maxBytes,
      timeoutMs: options.imageTimeoutMs,
    })
    if (fetched) {
      return normalizeToPdfDataUri(fetched, maxDimension)
    }
  }
  return null
}

/// Resolves raw image bytes for a photo (used by sharp-based Bento/Story cards too).
export async function resolvePhotoBuffer(
  photo: {
    buffer?: Buffer | Uint8Array | null
    storagePath?: string | null
    url?: string | null
  },
  options: {
    fetchFn?: typeof fetch
    maxBytes?: number
    timeoutMs?: number
    s3?: Pick<S3Client, 'send'>
    bucket?: string
  } = {},
): Promise<Buffer | null> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_IMAGE_BYTES
  if (photo.buffer && photo.buffer.byteLength > 0) {
    if (photo.buffer.byteLength > maxBytes) return null
    return Buffer.isBuffer(photo.buffer) ? photo.buffer : Buffer.from(photo.buffer)
  }
  if (photo.storagePath) {
    const storageResult = await downloadStorageBufferSafe(photo.storagePath, {
      maxBytes,
      timeoutMs: options.timeoutMs,
      s3: options.s3,
      bucket: options.bucket,
    })
    if (storageResult.ok) {
      return storageResult.buffer
    }
    if (storageResult.reason === 'oversized') {
      return null
    }
  }
  if (photo.url) {
    return fetchImageBufferSafe(photo.url, options)
  }
  return null
}

/// Loads and authorizes all listing flyer data for a property.
export async function loadListingFlyerData(
  propertyId: string,
  actorId: string,
): Promise<ListingFlyerData> {
  const property = await db.property.findFirst({
    where: { AND: [{ id: propertyId }, marketingPropertyScope(actorId)] },
    include: {
      agency: {
        select: {
          id: true,
          name: true,
          branding: { select: { agencyLicence: true, phone: true } },
        },
      },
      tenancies: {
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: {
          agency: {
            select: {
              id: true,
              name: true,
              branding: { select: { agencyLicence: true, phone: true } },
            },
          },
        },
      },
      marketingAssets: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      },
      listing: true,
    },
  })
  if (!property) throw new Error('Property not found')

  const [branding, actor, floorPlanResult] = await Promise.all([
    getBranding(actorId),
    db.stakeholder.findUnique({ where: { id: actorId }, select: { name: true, phone: true } }),
    listPropertyFloorPlans(propertyId, actorId).catch(() => ({ floorPlans: [], canEdit: false })),
  ])

  const listing = property.listing
  const effectiveAgency = property.tenancies[0]?.agency ?? property.agency ?? null
  const allAssets = property.marketingAssets

  // Choose featured assets in order; otherwise group by source original and pick STAGED > ENHANCED > ORIGINAL.
  let chosen = listing && listing.featuredAssetIds.length > 0
    ? listing.featuredAssetIds
        .map((id) => allAssets.find((a) => a.id === id))
        .filter((a): a is (typeof allAssets)[number] => Boolean(a))
    : []

  if (chosen.length === 0) {
    const groups = new Map<string, (typeof allAssets)[number][]>()
    for (const asset of allAssets) {
      const rootId = asset.sourceAssetId ?? asset.id
      const group = groups.get(rootId)
      if (group) group.push(asset)
      else groups.set(rootId, [asset])
    }
    const rank = (variant: string) => (variant === 'STAGED' ? 3 : variant === 'ENHANCED' ? 2 : 1)
    chosen = [...groups.values()].map((group) =>
      group.reduce((best, curr) => {
        const diff = rank(curr.variant) - rank(best.variant)
        if (diff !== 0) return diff > 0 ? curr : best
        return curr.createdAt.getTime() >= best.createdAt.getTime() ? curr : best
      }),
    )
  }

  const selectedAssets = chosen.slice(0, 6)

  // Also collect non-staged originals/enhanced photos for `originals` social publishing mode.
  const nonStagedAssets = allAssets.filter((a) => a.variant !== 'STAGED')
  let chosenOriginals = listing && listing.portalPhotoAssetIds.length > 0
    ? listing.portalPhotoAssetIds
        .map((id) => nonStagedAssets.find((a) => a.id === id))
        .filter((a): a is (typeof nonStagedAssets)[number] => Boolean(a))
    : []
  if (chosenOriginals.length === 0) {
    const origGroups = new Map<string, (typeof nonStagedAssets)[number][]>()
    for (const asset of nonStagedAssets) {
      const rootId = asset.sourceAssetId ?? asset.id
      const group = origGroups.get(rootId)
      if (group) group.push(asset)
      else origGroups.set(rootId, [asset])
    }
    const origRank = (variant: string) => (variant === 'ENHANCED' ? 2 : 1)
    chosenOriginals = [...origGroups.values()].map((group) =>
      group.reduce((best, curr) => {
        const diff = origRank(curr.variant) - origRank(best.variant)
        if (diff !== 0) return diff > 0 ? curr : best
        return curr.createdAt.getTime() >= best.createdAt.getTime() ? curr : best
      }),
    )
  }
  const selectedOriginals = chosenOriginals.slice(0, 6)

  const paths = [...new Set([...selectedAssets, ...selectedOriginals].map((a) => a.storagePath))]
  const signedUrls = paths.length > 0
    ? await createDownloadUrls(paths).catch(() => new Map<string, string>())
    : new Map<string, string>()

  const imageFloorPlan =
    floorPlanResult.floorPlans.find((fp) => fp.mimeType !== 'application/pdf') ??
    floorPlanResult.floorPlans.find((fp) => Boolean(fp.posterUrl)) ??
    null

  const origin = listingOrigin()
  const publicUrl = listing?.slug ? `${origin}/l/${listing.slug}` : null
  const cobrokeUrl = listing?.id ? `${origin}/l/cb/${createCobrokeToken(listing.id)}` : null
  const country: 'SG' | 'MY' = property.country === 'MY' ? 'MY' : 'SG'
  const propertyTypeLabel = formatPropertyTypeLabel(property.type)

  const hideUnitNumber = listing?.hideUnitNumber ?? true
  const safeLine1 = hideUnitNumber
    ? maskPrivateUnitNumbers(property.line1, property.unit)
    : cleanPublicText(property.line1)
  const safeTitle = resolvePublicListingTitle({
    title: listing?.title,
    line1: property.line1,
    unit: property.unit,
    postalCode: property.postalCode,
    country,
    floorLevel: listing?.floorLevel ?? null,
    hideUnitNumber,
    propertyTypeLabel,
  })
  const safeDescription = listing?.description
    ? cleanFlyerDescription(listing.description, 2000, { hideUnitNumber, unit: property.unit })
    : null

  return {
    propertyId: property.id,
    listingId: listing?.id ?? null,
    slug: listing?.slug ?? null,
    title: safeTitle,
    country,
    listingType: listing?.listingType === 'SALE' ? 'SALE' : 'RENT',
    propertyTypeLabel,
    askingPrice: listing?.askingPrice ?? null,
    line1: safeLine1,
    unit: property.unit,
    postalCode: property.postalCode,
    floorLevel: listing?.floorLevel ?? null,
    hideUnitNumber,
    bedrooms: listing?.bedrooms ?? property.bedrooms,
    bathrooms: listing?.bathrooms ?? property.bathrooms,
    areaSqft: listing?.areaSqft ?? property.areaSqft,
    furnishing: listing?.furnishing ?? null,
    availableFrom: listing?.availableFrom ? listing.availableFrom.toISOString().slice(0, 10) : null,
    description: safeDescription,
    agentName: listing?.agentName ?? actor?.name ?? null,
    agentCea: listing?.agentCea ?? branding?.ceaRegistration ?? null,
    whatsappNumber: listing?.whatsappNumber ?? branding?.phone ?? actor?.phone ?? null,
    agencyName: listing?.agencyName ?? effectiveAgency?.name ?? branding?.agencyName ?? null,
    agencyLicence: listing?.agencyLicence ?? effectiveAgency?.branding?.agencyLicence ?? branding?.agencyLicence ?? null,
    agencyPhone: listing?.agencyPhone ?? effectiveAgency?.branding?.phone ?? branding?.phone ?? null,
    agencyAddress: listing?.agencyAddress?.trim() ? cleanPublicText(listing.agencyAddress) : null,
    publicUrl,
    cobrokeUrl,
    photos: selectedAssets.map((a) => ({
      id: a.id,
      roomLabel: sanitizePublicLabel(a.roomLabel, 'Room', { hideUnitNumber, unit: property.unit }),
      variant: a.variant,
      isVirtuallyStaged: a.variant === 'STAGED',
      storagePath: a.storagePath,
      url: signedUrls.get(a.storagePath) ?? null,
    })),
    originalPhotos: selectedOriginals.map((a) => ({
      id: a.id,
      roomLabel: sanitizePublicLabel(a.roomLabel, 'Room', { hideUnitNumber, unit: property.unit }),
      variant: a.variant,
      isVirtuallyStaged: false,
      storagePath: a.storagePath,
      url: signedUrls.get(a.storagePath) ?? null,
    })),
    floorPlan: imageFloorPlan
      ? {
          label: sanitizePublicLabel(imageFloorPlan.label, 'Floor plan', { hideUnitNumber, unit: property.unit }),
          mimeType: imageFloorPlan.mimeType,
          url: imageFloorPlan.mimeType !== 'application/pdf' ? imageFloorPlan.url : imageFloorPlan.posterUrl,
          posterUrl: imageFloorPlan.posterUrl,
        }
      : null,
  }
}

// PDF layout styles (Architectural white conviction + obsidian ink + #DB2777 accent)

const ACCENT_PINK = '#DB2777'
const OBSIDIAN = '#111114'
const INK = '#111827'
const BODY = '#374151'
const MUTED = '#6B7280'
const SURFACE = '#F8FAFC'
const HAIRLINE = '#E5E7EB'
const STAGED_BG = '#FEF2F2'
const STAGED_BORDER = '#FECACA'
const STAGED_TEXT = '#991B1B'

const styles = StyleSheet.create({
  page: {
    backgroundColor: '#FFFFFF',
    paddingTop: 34,
    paddingBottom: 30,
    paddingHorizontal: 36,
    fontFamily: 'Helvetica',
    color: INK,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
  },
  headerLeft: {
    flex: 1,
    paddingRight: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  typeBadge: {
    backgroundColor: ACCENT_PINK,
    borderRadius: 4,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.8,
  },
  availableBadge: {
    backgroundColor: SURFACE,
    borderWidth: 0.75,
    borderColor: HAIRLINE,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  availableBadgeText: {
    color: BODY,
    fontSize: 8,
  },
  title: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: OBSIDIAN,
    lineHeight: 1.2,
  },
  address: {
    marginTop: 4,
    fontSize: 10,
    color: MUTED,
    lineHeight: 1.3,
  },
  headerRight: {
    alignItems: 'flex-end',
    minWidth: 148,
  },
  priceLabel: {
    fontSize: 7.5,
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  priceValue: {
    fontSize: 21,
    fontFamily: 'Helvetica-Bold',
    color: OBSIDIAN,
  },
  specsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    backgroundColor: SURFACE,
    borderRadius: 6,
    borderWidth: 0.75,
    borderColor: HAIRLINE,
  },
  specCell: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  specText: {
    fontSize: 9.5,
    fontFamily: 'Helvetica-Bold',
    color: OBSIDIAN,
  },
  specDivider: {
    width: 1,
    height: 11,
    backgroundColor: '#D1D5DB',
    marginHorizontal: 12,
  },
  heroFrame: {
    marginTop: 14,
    width: '100%',
    height: 238,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
    borderWidth: 0.75,
    borderColor: HAIRLINE,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  heroPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  heroPlaceholderText: {
    fontSize: 10,
    color: MUTED,
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  thumbCard: {
    flex: 1,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 0.75,
    borderColor: HAIRLINE,
    backgroundColor: '#FFFFFF',
  },
  thumbImage: {
    width: '100%',
    height: 82,
    objectFit: 'cover',
  },
  thumbLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
  },
  thumbLabel: {
    fontSize: 7.5,
    color: BODY,
    fontFamily: 'Helvetica-Bold',
  },
  thumbStagedTag: {
    fontSize: 6.5,
    color: STAGED_TEXT,
    fontFamily: 'Helvetica-Bold',
  },
  stagingNotice: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: STAGED_BG,
    borderWidth: 0.75,
    borderColor: STAGED_BORDER,
    borderRadius: 4,
  },
  stagingNoticeText: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    color: STAGED_TEXT,
  },
  bodyGrid: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 14,
    flex: 1,
  },
  descriptionCol: {
    flex: 1,
  },
  sectionHeading: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 5,
  },
  descriptionText: {
    fontSize: 9.2,
    color: BODY,
    lineHeight: 1.45,
  },
  sideCol: {
    width: 148,
    gap: 10,
    alignItems: 'center',
  },
  floorPlanBox: {
    width: '100%',
    borderRadius: 6,
    borderWidth: 0.75,
    borderColor: HAIRLINE,
    backgroundColor: SURFACE,
    padding: 5,
  },
  floorPlanImage: {
    width: '100%',
    height: 76,
    objectFit: 'contain',
  },
  floorPlanCaption: {
    marginTop: 3,
    fontSize: 7,
    color: MUTED,
    textAlign: 'center',
  },
  qrBox: {
    width: '100%',
    borderRadius: 6,
    borderWidth: 0.75,
    borderColor: HAIRLINE,
    backgroundColor: '#FFFFFF',
    padding: 8,
    alignItems: 'center',
  },
  qrImage: {
    width: 78,
    height: 78,
  },
  qrCaption: {
    marginTop: 5,
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: OBSIDIAN,
    textAlign: 'center',
  },
  qrUrl: {
    marginTop: 2,
    fontSize: 6.5,
    color: MUTED,
    textAlign: 'center',
  },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: OBSIDIAN,
  },
  footerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  footerTitle: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  brandMark: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: ACCENT_PINK,
  },
  statutoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
    columnGap: 14,
  },
  statutoryItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    maxWidth: '100%',
  },
  statutoryLabel: {
    fontSize: 7.5,
    color: MUTED,
  },
  statutoryValue: {
    fontSize: 8.2,
    fontFamily: 'Helvetica-Bold',
    color: OBSIDIAN,
    flexShrink: 1,
  },
  footerCta: {
    marginTop: 6,
    fontSize: 7.5,
    color: BODY,
  },
})

type ResolvedFlyerPhoto = {
  id: string
  roomLabel: string
  isVirtuallyStaged: boolean
  dataUri: string
}

type ResolvedFlyerProps = {
  data: ListingFlyerData
  mode: ListingFlyerMode
  heroPhoto: ResolvedFlyerPhoto | null
  supportingPhotos: ResolvedFlyerPhoto[]
  floorPlanDataUri: string | null
  qrDataUri: string | null
  qrTargetUrl: string | null
  anyDisplayedStaged: boolean
}

export function ListingFlyerDocument(props: ResolvedFlyerProps) {
  const { data, mode, heroPhoto, supportingPhotos, floorPlanDataUri, qrDataUri, qrTargetUrl, anyDisplayedStaged } = props
  const isNeutral = mode === 'neutral'
  const listingTypeBadge = data.listingType === 'SALE' ? 'FOR SALE' : 'FOR RENT'
  const priceText = formatListingPrice(data)
  const publicAddress = formatPublicListingAddress(data)
  const safeTitle = resolvePublicListingTitle(data)
  const propertyTypeLabel = data.propertyTypeLabel?.trim() || null
  const specs = formatListingSpecs(data)
  const cleanDescription = cleanFlyerDescription(data.description, floorPlanDataUri ? 360 : 520, {
    hideUnitNumber: data.hideUnitNumber,
    unit: data.unit,
  })
  const statutoryFields = buildStatutoryAttributionFields(data)
  const safeFloorPlanLabel = sanitizePublicLabel(data.floorPlan?.label, 'Floor plan', {
    hideUnitNumber: data.hideUnitNumber,
    unit: data.unit,
  })
  const statutoryHeading = data.country === 'MY'
    ? 'Registered Negotiator & Agency Particulars'
    : 'Salesperson & Estate Agent Particulars'

  return (
    <Document
      title={`${safeTitle} (${listingTypeBadge})`}
      author={data.agentName ?? data.agencyName ?? 'Property Listing'}
    >
      <Page size="A4" style={styles.page}>
        {/* Architectural Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.badgeRow}>
              <View style={styles.typeBadge}>
                <Text style={styles.typeBadgeText}>{listingTypeBadge}</Text>
              </View>
              {propertyTypeLabel ? (
                <View style={styles.availableBadge}>
                  <Text style={styles.availableBadgeText}>{propertyTypeLabel}</Text>
                </View>
              ) : null}
              {data.availableFrom ? (
                <View style={styles.availableBadge}>
                  <Text style={styles.availableBadgeText}>Available {data.availableFrom}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.title}>{safeTitle}</Text>
            <Text style={styles.address}>{publicAddress}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.priceLabel}>Asking Price</Text>
            <Text style={styles.priceValue}>{priceText}</Text>
          </View>
        </View>

        {/* Key Specifications */}
        {specs.length > 0 ? (
          <View style={styles.specsBar}>
            {specs.map((spec, idx) => (
              <View key={`${spec}-${idx}`} style={styles.specCell}>
                {idx > 0 ? <View style={styles.specDivider} /> : null}
                <Text style={styles.specText}>{spec}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Hero Photo */}
        <View style={styles.heroFrame}>
          {heroPhoto ? (
            <Image src={heroPhoto.dataUri} style={styles.heroImage} />
          ) : (
            <View style={styles.heroPlaceholder}>
              <Text style={styles.heroPlaceholderText}>Property photography available on request</Text>
            </View>
          )}
        </View>

        {/* Supporting Room Thumbnails (up to 3) */}
        {supportingPhotos.length > 0 ? (
          <View style={styles.thumbRow}>
            {supportingPhotos.map((photo) => (
              <View key={photo.id} style={styles.thumbCard}>
                <Image src={photo.dataUri} style={styles.thumbImage} />
                <View style={styles.thumbLabelRow}>
                  <Text style={styles.thumbLabel}>
                    {sanitizePublicLabel(photo.roomLabel, 'Room', {
                      hideUnitNumber: data.hideUnitNumber,
                      unit: data.unit,
                    })}
                  </Text>
                  {photo.isVirtuallyStaged ? (
                    <Text style={styles.thumbStagedTag}>STAGED</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Mandatory Virtual Staging Disclosure */}
        {anyDisplayedStaged ? (
          <View style={styles.stagingNotice}>
            <Text style={styles.stagingNoticeText}>{VIRTUAL_STAGING_DISCLOSURE}</Text>
          </View>
        ) : null}

        {/* Description + Floor Plan + QR Code */}
        <View style={styles.bodyGrid}>
          <View style={styles.descriptionCol}>
            <Text style={styles.sectionHeading}>Property Highlights</Text>
            <Text style={styles.descriptionText}>
              {cleanDescription ??
                `${listingTypeBadge === 'FOR SALE' ? 'Well-presented property for sale' : 'Well-presented property for rent'} at ${publicAddress}. ${isNeutral ? 'Contact your representative to arrange a viewing.' : 'Contact the listing representative below to arrange a viewing.'}`}
            </Text>
          </View>

          {(floorPlanDataUri || qrDataUri) ? (
            <View style={styles.sideCol}>
              {floorPlanDataUri ? (
                <View style={styles.floorPlanBox}>
                  <Image src={floorPlanDataUri} style={styles.floorPlanImage} />
                  <Text style={styles.floorPlanCaption}>
                    {safeFloorPlanLabel}
                  </Text>
                </View>
              ) : null}
              {qrDataUri ? (
                <View style={styles.qrBox}>
                  <Image src={qrDataUri} style={styles.qrImage} />
                  <Text style={styles.qrCaption}>
                    {isNeutral ? 'Scan for full gallery' : 'Scan for photos & viewing'}
                  </Text>
                  {!isNeutral && qrTargetUrl ? (
                    <Text style={styles.qrUrl}>
                      {qrTargetUrl.replace(/^https?:\/\//, '').slice(0, 32)}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Statutory Attribution Footer */}
        <View style={styles.footer}>
          <View style={styles.footerHeaderRow}>
            <Text style={styles.footerTitle}>{statutoryHeading}</Text>
            {!isNeutral ? <Text style={styles.brandMark}>Kivilo</Text> : null}
          </View>
          <View style={styles.statutoryGrid}>
            {statutoryFields.length > 0 ? (
              statutoryFields.map((field) => (
                <View key={field.label} style={styles.statutoryItem}>
                  <Text style={styles.statutoryLabel}>{field.label}:</Text>
                  <Text style={styles.statutoryValue}>{field.value}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.statutoryLabel}>
                Complete salesperson and agency licence details before public distribution.
              </Text>
            )}
          </View>
          {!isNeutral && data.whatsappNumber ? (
            <Text style={styles.footerCta}>
              Direct viewing enquiries via WhatsApp or call {data.whatsappNumber}.
            </Text>
          ) : null}
        </View>
      </Page>
    </Document>
  )
}

/// Renders an executive A4 portrait PDF flyer for a PropertyListing.
export async function renderListingFlyerPdf(
  data: ListingFlyerData,
  options: RenderFlyerOptions = {},
): Promise<Buffer> {
  const mode: ListingFlyerMode = options.mode === 'neutral' ? 'neutral' : 'branded'

  // Resolve up to 4 photos (1 hero + up to 3 supporting) safely in parallel with bounded timeouts/sizes.
  const candidates = data.photos.slice(0, 4)
  const resolvedPhotos = (
    await Promise.all(
      candidates.map(async (photo, idx): Promise<ResolvedFlyerPhoto | null> => {
        const uri = await resolvePhotoDataUri(photo, options, idx === 0 ? 1400 : 800)
        if (!uri) return null
        return {
          id: photo.id,
          roomLabel: sanitizePublicLabel(photo.roomLabel, 'Room', {
            hideUnitNumber: data.hideUnitNumber,
            unit: data.unit,
          }),
          isVirtuallyStaged: photo.isVirtuallyStaged || photo.variant === 'STAGED',
          dataUri: uri,
        }
      }),
    )
  ).filter((item): item is ResolvedFlyerPhoto => item !== null)

  const heroPhoto = resolvedPhotos[0] ?? null
  const supportingPhotos = resolvedPhotos.slice(1, 4)
  const displayedPhotos = [
    ...(heroPhoto ? [heroPhoto] : []),
    ...supportingPhotos,
  ]
  const anyDisplayedStaged = hasStagedPhoto(displayedPhotos)

  const floorPlanDataUri = data.floorPlan
    ? await resolvePhotoDataUri(
        {
          dataUri: data.floorPlan.dataUri,
          buffer: data.floorPlan.buffer,
          storagePath: data.floorPlan.posterPath ?? data.floorPlan.storagePath,
          url: data.floorPlan.posterUrl ?? data.floorPlan.url,
        },
        options,
        900,
      )
    : null

  const qrTargetUrl = mode === 'neutral'
    ? (data.cobrokeUrl ?? data.publicUrl)
    : (data.publicUrl ?? data.cobrokeUrl)

  const qrDataUri = qrTargetUrl
    ? await QRCode.toDataURL(qrTargetUrl, {
        margin: 1,
        width: 180,
        errorCorrectionLevel: 'M',
        color: { dark: OBSIDIAN, light: '#FFFFFF' },
      }).catch(() => null)
    : null

  return renderToBuffer(
    <ListingFlyerDocument
      data={data}
      mode={mode}
      heroPhoto={heroPhoto}
      supportingPhotos={supportingPhotos}
      floorPlanDataUri={floorPlanDataUri}
      qrDataUri={qrDataUri}
      qrTargetUrl={qrTargetUrl}
      anyDisplayedStaged={anyDisplayedStaged}
    />,
  )
}
