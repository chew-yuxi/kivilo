import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { db } from '@/lib/db'
import { actsAsAgent, managedTenancies, standalonePropertyScope } from '@/lib/auth'
import { FREE_MONTHLY_STAGINGS, PRO_MONTHLY_STAGINGS } from '@/lib/plan-limits'
import { workspacePlan } from '@/lib/plan'
import { propertyLabel } from '@/lib/format'
import { getBranding } from '@/lib/branding'
import { recordEvent } from '@/lib/property-history'
import {
  CAPTURE_BUCKET,
  captureExists,
  createDownloadUrls,
  createUploadUrl,
  downloadCapture,
  serviceClient,
  uploadBytes,
} from '@/lib/storage'
import { MarketingMediaError } from '@/lib/marketing-media-errors'
import type {
  MarketingAssetVariant,
  MarketingStagingStyle,
  Prisma,
} from '@/generated/prisma'

export const MARKETING_MAX_BYTES = 15 * 1024 * 1024
export const STAGING_HOURLY_LIMIT = 20
export const GEMINI_STAGING_MODEL = 'gemini-3.1-flash-image'

export const MARKETING_ROOM_PRESETS = [
  'Living room',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Balcony',
  'Exterior',
] as const

export const MARKETING_STAGING_STYLES = [
  'MODERN_CONDO',
  'JAPANDI',
  'LUXURY_GCB',
  'MINIMALIST',
  'DECLUTTER_ONLY',
] as const satisfies readonly MarketingStagingStyle[]

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

type AllowedMimeType = keyof typeof MIME_EXTENSIONS

const allowedMimeSchema = z.enum(['image/jpeg', 'image/png', 'image/webp'])
const roomLabelSchema = z.string().trim().min(1).max(80)
const assetIdSchema = z.string().regex(/^[a-z0-9]{12,48}$/)

export const marketingUploadRequestSchema = z.object({
  mimeType: allowedMimeSchema,
  roomLabel: roomLabelSchema.optional(),
})

export const marketingRegisterSchema = z.object({
  assetId: assetIdSchema,
  storagePath: z.string().min(1).max(256),
  mimeType: allowedMimeSchema,
  roomLabel: roomLabelSchema,
  sortOrder: z.number().int().min(0).max(10_000).optional(),
})

export const marketingUpdateSchema = z.object({
  roomLabel: roomLabelSchema.optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
}).refine((value) => value.roomLabel !== undefined || value.sortOrder !== undefined, {
  message: 'Provide a room label or sort order to update.',
})

export const marketingStageSchema = z.object({
  style: z.enum(MARKETING_STAGING_STYLES),
})

export type MarketingAssetView = {
  id: string
  propertyId: string
  roomLabel: string
  variant: MarketingAssetVariant
  stagingStyle: MarketingStagingStyle | null
  sourceAssetId: string | null
  mimeType: string
  width: number | null
  height: number | null
  sortOrder: number
  createdAt: string
  url: string
  posterUrl: string | null
}

export type StagingUsageView = {
  used: number
  limit: number
  remaining: number
  plan: 'FREE' | 'PRO'
}

export type MarketingWorkspaceView = {
  propertyId: string
  propertyAddress: string
  country: string
  stagingEnabled: boolean
  stagingUsage: StagingUsageView
  assets: MarketingAssetView[]
}

export type StagingTransportInput = {
  imageBytes: Uint8Array
  mimeType: string
  prompt: string
  style: MarketingStagingStyle
  roomLabel: string
}

export type StagingTransport = (
  input: StagingTransportInput,
) => Promise<{ bytes: Uint8Array; mimeType: string }>

/// Agents working or managing any tenancy on a non-trashed property, or owning a
/// pre-lease property, may access its marketing studio. Trashed properties deny access.
export function marketingPropertyScope(actorId: string): Prisma.PropertyWhereInput {
  return {
    trashedAt: null,
    OR: [
      {
        tenancies: {
          some: {
            OR: [actsAsAgent(actorId), managedTenancies(actorId)],
          },
        },
      },
      standalonePropertyScope(actorId),
    ],
  }
}

/// Start of the current calendar month in Singapore time (UTC+8).
export function singaporeMonthStart(now = new Date()): Date {
  const sgMs = now.getTime() + 8 * 3600_000
  const sg = new Date(sgMs)
  const startUtcMs = Date.UTC(sg.getUTCFullYear(), sg.getUTCMonth(), 1, 0, 0, 0, 0) - 8 * 3600_000
  return new Date(startUtcMs)
}

export async function stagingUsageForActor(
  actorId: string,
  agencyId: string | null = null,
  client: Prisma.TransactionClient = db,
  now = new Date(),
): Promise<StagingUsageView> {
  const actor = await client.stakeholder.findUnique({
    where: { id: actorId },
    select: { id: true, teamId: true },
  })
  const planInfo = actor
    ? await workspacePlan(actor, agencyId, client).catch(() => ({ plan: 'FREE' as const }))
    : { plan: 'FREE' as const }
  const plan = planInfo.plan
  const limit = plan === 'PRO' ? PRO_MONTHLY_STAGINGS : FREE_MONTHLY_STAGINGS
  const used = await client.marketingAsset.count({
    where: {
      uploadedById: actorId,
      variant: 'STAGED',
      createdAt: { gte: singaporeMonthStart(now) },
    },
  })
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    plan,
  }
}

async function authorizeMarketingProperty(
  propertyId: string,
  actorId: string,
  client: Prisma.TransactionClient = db,
) {
  const property = await client.property.findFirst({
    where: { AND: [{ id: propertyId }, marketingPropertyScope(actorId)] },
    select: {
      id: true,
      line1: true,
      unit: true,
      postalCode: true,
      country: true,
      agencyId: true,
      tenancies: {
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { agencyId: true },
      },
    },
  })
  if (!property) throw new Error('Property not found')
  return {
    ...property,
    effectiveAgencyId: property.tenancies[0]?.agencyId ?? property.agencyId ?? null,
  }
}

/// Follows Kivilo's strict lock order: agency (shared) -> property (key share).
/// Rechecks authorization after locks are acquired so concurrent membership or
/// lifecycle changes cannot race past the boundary.
async function lockMarketingProperty(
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
  return authorizeMarketingProperty(propertyId, actorId, tx)
}

async function withMarketingProperty<T>(
  propertyId: string,
  actorId: string,
  action: (
    tx: Prisma.TransactionClient,
    property: Awaited<ReturnType<typeof authorizeMarketingProperty>>,
  ) => Promise<T>,
) {
  await authorizeMarketingProperty(propertyId, actorId)
  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Property not found')
    }
    const property = await lockMarketingProperty(tx, propertyId, actorId)
    return action(tx, property)
  }, { timeout: 30_000 })
}

/// Checks image file magic bytes rather than trusting MIME headers or filenames.
export function marketingMagicMatches(bytes: Uint8Array, mimeType: string): boolean {
  const starts = (signature: number[], offset = 0) =>
    bytes.length >= offset + signature.length &&
    signature.every((byte, index) => bytes[offset + index] === byte)
  if (mimeType === 'image/jpeg') return starts([0xff, 0xd8, 0xff])
  if (mimeType === 'image/png') return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (mimeType === 'image/webp') {
    return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)
  }
  return false
}

export function expectedMarketingPath(
  propertyId: string,
  assetId: string,
  mimeType: AllowedMimeType,
) {
  return `marketing/${propertyId}/${assetId}.${MIME_EXTENSIONS[mimeType]}`
}

export function marketingPosterPath(propertyId: string, assetId: string) {
  return `marketing/${propertyId}/${assetId}.poster.webp`
}

async function makeMarketingPoster(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp(bytes)
      .rotate()
      .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer(),
  )
}

async function readImageDimensions(bytes: Uint8Array): Promise<{ width: number; height: number }> {
  const meta = await sharp(bytes).rotate().metadata()
  if (!meta.width || !meta.height) {
    throw new MarketingMediaError(
      'invalid_marketing_media',
      'Choose a valid JPEG, PNG or WebP photo.',
    )
  }
  return { width: meta.width, height: meta.height }
}

/// Deterministic real-estate HDR lighting enhancement using sharp (no AI).
/// Lifts dark indoor shadows, balances white exposure and contrast, and sharpens
/// architectural lines while preserving every real pixel of the room.
export async function enhancePhotoBuffer(
  inputBytes: Uint8Array,
): Promise<{ bytes: Uint8Array; width: number; height: number; mimeType: 'image/jpeg' }> {
  // Apply EXIF rotation once into a normalized buffer so stats and output match.
  const upright = await sharp(inputBytes)
    .rotate()
    .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
    .toBuffer()

  const stats = await sharp(upright).stats()
  const meanLuminance =
    stats.channels.slice(0, 3).reduce((sum, ch) => sum + ch.mean, 0) /
    Math.max(1, Math.min(3, stats.channels.length))

  // Lift underexposed interiors gently without blowing out bright windows.
  const brightness = meanLuminance < 95 ? 1.14 : meanLuminance < 135 ? 1.07 : 1.03
  const gamma = meanLuminance < 110 ? 1.18 : 1.08

  const enhanced = await sharp(upright)
    .gamma(gamma)
    .modulate({ brightness, saturation: 1.08 })
    .linear(1.06, -4)
    .sharpen({ sigma: 0.9, m1: 0.6, m2: 1.5 })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })

  return {
    bytes: new Uint8Array(enhanced.data),
    width: enhanced.info.width,
    height: enhanced.info.height,
    mimeType: 'image/jpeg',
  }
}

const STYLE_DIRECTIONS: Record<MarketingStagingStyle, string> = {
  MODERN_CONDO:
    'Stage this Singapore/Malaysia condominium space with clean modern contemporary furniture, warm neutral upholstery, sleek timber accents, subtle soft textiles, and tasteful greenery.',
  JAPANDI:
    'Stage this space in calm Japandi style with light oak timber furniture, low-profile linen seating, warm off-white textiles, ceramic accents, and uncluttered zen balance.',
  LUXURY_GCB:
    'Stage this space in refined luxury landed-home style with tailored neutral designer furniture, warm marble and walnut accents, subtle brass details, and architectural styling.',
  MINIMALIST:
    'Stage this space with pared-back minimalist furniture, clean geometric lines, generous open floor space, monochrome neutral tones, and minimal accessories.',
  DECLUTTER_ONLY:
    'Remove all loose personal clutter, boxes, cables, laundry, toiletries, and temporary items to leave the room clean, tidy, and bright without adding new furniture.',
}

export function buildVirtualStagingPrompt(
  style: MarketingStagingStyle,
  roomLabel: string,
): string {
  return [
    `You are editing a real estate listing photograph of a ${roomLabel}.`,
    STYLE_DIRECTIONS[style],
    'STRICT ARCHITECTURAL PRESERVATION RULES:',
    '1. Keep the exact room geometry, walls, corners, ceiling height, beams, columns, and camera perspective unchanged.',
    '2. Keep the exact flooring material, tile/wood pattern, skirting boards, windows, window frames, exterior view, and doors unchanged.',
    '3. Keep all permanent fixtures intact: air-conditioning units, ceiling fans, recessed lights, power sockets, switches, built-in wardrobes, and kitchen cabinetry.',
    '4. Do not add watermarks, text overlays, logos, or borders.',
    '5. Output a realistic, natural-light architectural photograph faithful to the real unit.',
  ].join('\n')
}

async function geminiStagingTransport(
  input: StagingTransportInput,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new MarketingMediaError(
      'staging_unavailable',
      'Virtual staging is not enabled on this server yet.',
    )
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_STAGING_MODEL}:generateContent`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: input.prompt },
            {
              inlineData: {
                mimeType: input.mimeType,
                data: Buffer.from(input.imageBytes).toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  })

  if (!response.ok) {
    if (response.status === 429) {
      throw new MarketingMediaError(
        'staging_unavailable',
        'Virtual staging quota is temporarily unavailable. Check your AI Studio billing plan and retry.',
      )
    }
    throw new MarketingMediaError(
      'staging_failed',
      'Virtual staging could not process this photo right now. Try again in a moment.',
    )
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string }
          inline_data?: { mime_type?: string; data?: string }
        }>
      }
    }>
  }

  const parts = payload.candidates?.[0]?.content?.parts ?? []
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data
    const data = inline?.data
    const mimeType =
      (part.inlineData?.mimeType ?? part.inline_data?.mime_type) ?? 'image/png'
    if (data) {
      return { bytes: new Uint8Array(Buffer.from(data, 'base64')), mimeType }
    }
  }

  throw new MarketingMediaError(
    'staging_failed',
    'Virtual staging returned no image. Try again with a clearer photo.',
  )
}

async function signAssets(
  rows: Array<{
    id: string
    propertyId: string
    roomLabel: string
    variant: MarketingAssetVariant
    stagingStyle: MarketingStagingStyle | null
    sourceAssetId: string | null
    storagePath: string
    posterPath: string | null
    mimeType: string
    width: number | null
    height: number | null
    sortOrder: number
    createdAt: Date
  }>,
): Promise<MarketingAssetView[]> {
  const paths = rows.flatMap((row) =>
    row.posterPath ? [row.storagePath, row.posterPath] : [row.storagePath],
  )
  const urls = await createDownloadUrls(paths)
  return rows.map((row) => ({
    id: row.id,
    propertyId: row.propertyId,
    roomLabel: row.roomLabel,
    variant: row.variant,
    stagingStyle: row.stagingStyle,
    sourceAssetId: row.sourceAssetId,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    url: urls.get(row.storagePath)!,
    posterUrl: row.posterPath ? (urls.get(row.posterPath) ?? null) : null,
  }))
}

export async function listMarketingAssets(
  propertyId: string,
  actorId: string,
): Promise<MarketingWorkspaceView & { branding: Awaited<ReturnType<typeof getBranding>> }> {
  const property = await authorizeMarketingProperty(propertyId, actorId)
  const [rows, branding, stagingUsage] = await Promise.all([
    db.marketingAsset.findMany({
      where: { propertyId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
    getBranding(actorId),
    stagingUsageForActor(actorId, property.effectiveAgencyId),
  ])
  return {
    propertyId: property.id,
    propertyAddress: propertyLabel(property),
    country: property.country,
    stagingEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    stagingUsage,
    assets: await signAssets(rows),
    branding,
  }
}

export async function requestMarketingUpload(
  propertyId: string,
  actorId: string,
  raw: unknown,
) {
  const input = marketingUploadRequestSchema.parse(raw)
  await authorizeMarketingProperty(propertyId, actorId)
  const assetId = randomUUID().replaceAll('-', '')
  const storagePath = expectedMarketingPath(propertyId, assetId, input.mimeType)
  const { signedUrl, token } = await createUploadUrl(storagePath)
  return { assetId, storagePath, signedUrl, token }
}

export async function registerMarketingAsset(
  propertyId: string,
  actorId: string,
  raw: unknown,
): Promise<MarketingAssetView> {
  const input = marketingRegisterSchema.parse(raw)
  const expectedPath = expectedMarketingPath(propertyId, input.assetId, input.mimeType)
  if (input.storagePath !== expectedPath) {
    throw new MarketingMediaError(
      'invalid_marketing_media',
      'The uploaded photo path does not match this property.',
    )
  }

  await authorizeMarketingProperty(propertyId, actorId)

  if (!(await captureExists(input.storagePath))) {
    throw new MarketingMediaError(
      'marketing_media_missing',
      'The photo has not reached storage yet. Retry the upload.',
    )
  }

  const storage = serviceClient().storage.from(CAPTURE_BUCKET)
  const info = await storage.info(input.storagePath)
  if (info.error) throw info.error
  if (
    !info.data.size ||
    info.data.size > MARKETING_MAX_BYTES ||
    (info.data.contentType && info.data.contentType !== input.mimeType)
  ) {
    throw new MarketingMediaError(
      'invalid_marketing_media',
      'Choose a JPEG, PNG or WebP photo under 15 MB.',
    )
  }

  const bytes = await downloadCapture(input.storagePath)
  if (bytes.length === 0 || bytes.length > MARKETING_MAX_BYTES || !marketingMagicMatches(bytes, input.mimeType)) {
    throw new MarketingMediaError(
      'invalid_marketing_media',
      'Choose a valid JPEG, PNG or WebP photo.',
    )
  }

  const { width, height } = await readImageDimensions(bytes)
  const posterBytes = await makeMarketingPoster(bytes)
  const posterPath = marketingPosterPath(propertyId, input.assetId)
  await uploadBytes(posterPath, posterBytes, 'image/webp')

  const created = await withMarketingProperty(propertyId, actorId, async (tx) => {
    const existing = await tx.marketingAsset.findUnique({ where: { id: input.assetId } })
    if (existing) {
      if (existing.propertyId !== propertyId) throw new Error('Property not found')
      return existing
    }
    const maxSort = await tx.marketingAsset.aggregate({
      where: { propertyId },
      _max: { sortOrder: true },
    })
    const sortOrder = input.sortOrder ?? (maxSort._max.sortOrder ?? -1) + 1
    const asset = await tx.marketingAsset.create({
      data: {
        id: input.assetId,
        propertyId,
        uploadedById: actorId,
        roomLabel: input.roomLabel,
        variant: 'ORIGINAL',
        storagePath: input.storagePath,
        posterPath,
        mimeType: input.mimeType,
        width,
        height,
        sortOrder,
      },
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'MARKETING_PHOTO_ADDED',
      summary: `added a marketing photo (${input.roomLabel})`,
    })
    return asset
  })

  const [view] = await signAssets([created])
  return view
}

export async function updateMarketingAsset(
  propertyId: string,
  assetId: string,
  actorId: string,
  raw: unknown,
): Promise<MarketingAssetView> {
  const input = marketingUpdateSchema.parse(raw)
  const updated = await withMarketingProperty(propertyId, actorId, async (tx) => {
    const existing = await tx.marketingAsset.findFirst({
      where: { id: assetId, propertyId },
    })
    if (!existing) throw new Error('Marketing photo not found')
    const asset = await tx.marketingAsset.update({
      where: { id: existing.id },
      data: {
        ...(input.roomLabel !== undefined ? { roomLabel: input.roomLabel } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'MARKETING_PHOTO_UPDATED',
      summary: `updated marketing photo (${asset.roomLabel})`,
    })
    return asset
  })
  const [view] = await signAssets([updated])
  return view
}

export async function deleteMarketingAsset(
  propertyId: string,
  assetId: string,
  actorId: string,
) {
  await withMarketingProperty(propertyId, actorId, async (tx) => {
    const existing = await tx.marketingAsset.findFirst({
      where: { id: assetId, propertyId },
    })
    if (!existing) throw new Error('Marketing photo not found')

    await tx.marketingAsset.delete({ where: { id: existing.id } })

    const readyAt = new Date(Date.now() + 3 * 3600_000)
    await tx.storagePurge.createMany({
      data: [
        { path: existing.storagePath, isPrefix: false, readyAt },
        ...(existing.posterPath
          ? [{ path: existing.posterPath, isPrefix: false, readyAt }]
          : []),
      ],
      skipDuplicates: true,
    })

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'MARKETING_PHOTO_DELETED',
      summary: `deleted a marketing photo (${existing.roomLabel})`,
    })
  })
  return { ok: true }
}

async function resolveOriginalAsset(propertyId: string, assetId: string) {
  const asset = await db.marketingAsset.findFirst({
    where: { id: assetId, propertyId },
  })
  if (!asset) throw new Error('Marketing photo not found')
  if (asset.sourceAssetId) {
    const original = await db.marketingAsset.findFirst({
      where: { id: asset.sourceAssetId, propertyId },
    })
    if (original) return original
  }
  return asset
}

export async function enhanceMarketingAsset(
  propertyId: string,
  assetId: string,
  actorId: string,
): Promise<MarketingAssetView> {
  await authorizeMarketingProperty(propertyId, actorId)
  const original = await resolveOriginalAsset(propertyId, assetId)
  const sourceBytes = await downloadCapture(original.storagePath)
  const enhanced = await enhancePhotoBuffer(sourceBytes)

  const newId = randomUUID().replaceAll('-', '')
  const storagePath = expectedMarketingPath(propertyId, newId, enhanced.mimeType)
  const posterPath = marketingPosterPath(propertyId, newId)
  const posterBytes = await makeMarketingPoster(enhanced.bytes)

  await uploadBytes(storagePath, enhanced.bytes, enhanced.mimeType)
  await uploadBytes(posterPath, posterBytes, 'image/webp')

  const created = await withMarketingProperty(propertyId, actorId, async (tx) => {
    const stillThere = await tx.marketingAsset.findFirst({
      where: { id: original.id, propertyId },
      select: { id: true, roomLabel: true, sortOrder: true },
    })
    if (!stillThere) throw new Error('Marketing photo not found')

    const asset = await tx.marketingAsset.create({
      data: {
        id: newId,
        propertyId,
        uploadedById: actorId,
        roomLabel: stillThere.roomLabel,
        variant: 'ENHANCED',
        sourceAssetId: stillThere.id,
        storagePath,
        posterPath,
        mimeType: enhanced.mimeType,
        width: enhanced.width,
        height: enhanced.height,
        sortOrder: stillThere.sortOrder,
      },
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'MARKETING_PHOTO_ENHANCED',
      summary: `enhanced lighting on marketing photo (${stillThere.roomLabel})`,
    })
    return asset
  })

  const [view] = await signAssets([created])
  return view
}

export async function stageMarketingAsset(
  propertyId: string,
  assetId: string,
  actorId: string,
  raw: unknown,
  options: { transport?: StagingTransport; hourlyLimit?: number; monthlyLimit?: number } = {},
): Promise<MarketingAssetView> {
  const { style } = marketingStageSchema.parse(raw)
  const authorizedProperty = await authorizeMarketingProperty(propertyId, actorId)

  const transport = options.transport ?? geminiStagingTransport
  if (!options.transport && !process.env.GEMINI_API_KEY?.trim()) {
    throw new MarketingMediaError(
      'staging_unavailable',
      'Virtual staging is not enabled on this server yet.',
    )
  }

  const usage = await stagingUsageForActor(actorId, authorizedProperty.effectiveAgencyId)
  const effectiveMonthlyLimit = options.monthlyLimit ?? usage.limit
  if (usage.used >= effectiveMonthlyLimit) {
    throw new MarketingMediaError(
      'staging_limit_reached',
      usage.plan === 'PRO'
        ? `You have used all ${effectiveMonthlyLimit} virtual stagings for this month.`
        : `You have used all ${effectiveMonthlyLimit} free virtual stagings this month. Upgrade to Pro for ${PRO_MONTHLY_STAGINGS} a month.`,
    )
  }

  const limit = options.hourlyLimit ?? STAGING_HOURLY_LIMIT
  const recentCount = await db.marketingAsset.count({
    where: {
      uploadedById: actorId,
      variant: 'STAGED',
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
  })
  if (recentCount >= limit) {
    throw new MarketingMediaError(
      'staging_rate_limited',
      'You have reached the hourly virtual staging limit. Try again later.',
    )
  }

  const original = await resolveOriginalAsset(propertyId, assetId)
  const sourceBytes = await downloadCapture(original.storagePath)
  const prompt = buildVirtualStagingPrompt(style, original.roomLabel)

  const stagedRaw = await transport({
    imageBytes: sourceBytes,
    mimeType: original.mimeType,
    prompt,
    style,
    roomLabel: original.roomLabel,
  })

  // Validate and normalize returned image bytes via sharp.
  const normalized = await sharp(stagedRaw.bytes)
    .rotate()
    .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })
    .catch(() => {
      throw new MarketingMediaError(
        'staging_failed',
        'Virtual staging returned an unreadable image. Try again.',
      )
    })

  const newId = randomUUID().replaceAll('-', '')
  const storagePath = expectedMarketingPath(propertyId, newId, 'image/jpeg')
  const posterPath = marketingPosterPath(propertyId, newId)
  const normalizedBytes = new Uint8Array(normalized.data)
  const posterBytes = await makeMarketingPoster(normalizedBytes)

  await uploadBytes(storagePath, normalizedBytes, 'image/jpeg')
  await uploadBytes(posterPath, posterBytes, 'image/webp')

  const created = await withMarketingProperty(propertyId, actorId, async (tx, lockedProperty) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`staging-quota:${actorId}`}))`
    const lockedUsage = await stagingUsageForActor(actorId, lockedProperty.effectiveAgencyId, tx)
    const lockedLimit = options.monthlyLimit ?? lockedUsage.limit
    if (lockedUsage.used >= lockedLimit) {
      throw new MarketingMediaError(
        'staging_limit_reached',
        lockedUsage.plan === 'PRO'
          ? `You have used all ${lockedLimit} virtual stagings for this month.`
          : `You have used all ${lockedLimit} free virtual stagings this month. Upgrade to Pro for ${PRO_MONTHLY_STAGINGS} a month.`,
      )
    }
    const stillThere = await tx.marketingAsset.findFirst({
      where: { id: original.id, propertyId },
      select: { id: true, roomLabel: true, sortOrder: true },
    })
    if (!stillThere) throw new Error('Marketing photo not found')

    const asset = await tx.marketingAsset.create({
      data: {
        id: newId,
        propertyId,
        uploadedById: actorId,
        roomLabel: stillThere.roomLabel,
        variant: 'STAGED',
        stagingStyle: style,
        sourceAssetId: stillThere.id,
        storagePath,
        posterPath,
        mimeType: 'image/jpeg',
        width: normalized.info.width,
        height: normalized.info.height,
        sortOrder: stillThere.sortOrder,
      },
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'MARKETING_PHOTO_STAGED',
      summary: `virtually staged marketing photo (${stillThere.roomLabel})`,
    })
    return asset
  })

  const [view] = await signAssets([created])
  return view
}
