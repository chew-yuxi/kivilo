import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { db } from '@/lib/db'
import { ceaAgreementScope } from '@/lib/cea/agency-agreements'
import { runListingPreflight } from '@/lib/listing-compliance'
import { marketingPropertyScope } from '@/lib/marketing-media'
import { recordEvent } from '@/lib/property-history'
import { createDownloadUrl, uploadBytes } from '@/lib/storage'
import {
  cleanPublicText,
  formatListingPrice,
  formatListingSpecs,
  formatPublicListingAddress,
  formatStatutoryAttributionLine,
  hasStagedPhoto,
  loadListingFlyerData,
  maskPrivateUnitNumbers,
  resolvePhotoBuffer,
  resolvePublicListingTitle,
  VIRTUAL_STAGING_DISCLOSURE,
  type ListingFlyerData,
} from '@/lib/listing-flyer-pdf'
import { renderListingCardJpeg } from '@/lib/listing-bento-card'
import type { ListingPlacement, Prisma } from '@/generated/prisma'

export const SOCIAL_PROVIDERS = [
  'TELEGRAM_CHANNEL',
  'FACEBOOK_PAGE',
  'INSTAGRAM_PRO',
] as const

export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number]

export type SafeAgentSocialChannel = {
  id: string
  provider: SocialProvider
  displayName: string
  externalTargetId: string
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export type SocialPublishErrorCode =
  | 'invalid_social_channel'
  | 'social_channel_not_found'
  | 'listing_not_found'
  | 'listing_not_published'
  | 'listing_closed'
  | 'listing_state_conflict'
  | 'account_deleting'
  | 'statutory_identity_incomplete'
  | 'compliance_blocked'
  | 'social_media_missing'
  | 'social_publish_failed'
  | 'social_withdraw_failed'

export class SocialPublishError extends Error {
  constructor(
    public readonly code: SocialPublishErrorCode,
    message: string,
    public readonly status: number,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'SocialPublishError'
  }
}

export class ConflictError extends SocialPublishError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('listing_state_conflict', message, 409, details)
    this.name = 'ConflictError'
  }
}

const TELEGRAM_TARGET_REGEX = /^(?:@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,18}|-\d{5,18})$/
const META_NUMERIC_ID_REGEX = /^\d{5,30}$/
const TELEGRAM_CAPTION_LIMIT = 1024
const META_CAPTION_LIMIT = 2200
const SOCIAL_CARD_PURGE_DELAY_MS = 3 * 60 * 60 * 1000

export const upsertSocialChannelSchema = z.object({
  provider: z.enum(SOCIAL_PROVIDERS),
  displayName: z.string().trim().min(1, 'Enter a channel name').max(120),
  externalTargetId: z.string().trim().min(2, 'Enter a target channel or page ID').max(120),
  token: z.string().trim().min(8, 'Enter a valid API token').max(2048),
  enabled: z.boolean().optional().default(true),
})

export const publishSocialSchema = z.object({
  socialChannelId: z.string().trim().min(1, 'Select a social channel'),
  caption: z.string().trim().max(2200).optional(),
  assetFormat: z.enum(['bento', 'story', 'originals']).optional().default('bento'),
})

export const withdrawSocialSchema = z.object({
  placementId: z.string().trim().min(1).optional(),
  channelKey: z.string().trim().min(1).optional(),
  socialChannelId: z.string().trim().min(1).optional(),
}).refine(
  (v) => Boolean(v.placementId || v.channelKey || v.socialChannelId),
  { message: 'Specify placementId, channelKey, or socialChannelId to withdraw.' },
)

// AES-256-GCM Token Encryption at Rest (versioned keys, domain-separated)

type EncryptionKey = { version: string; secret: Buffer }

function resolveSocialEncryptionKeys(): EncryptionKey[] {
  const raw = process.env.SOCIAL_CHANNEL_KEYS?.trim() || process.env.CDD_ID_KEYS?.trim()
  if (!raw) {
    throw new Error('SOCIAL_CHANNEL_KEYS or CDD_ID_KEYS must be set to store social channel tokens')
  }
  return raw.split(',').map((pair) => {
    const [version, encoded] = pair.trim().split(':')
    const baseSecret = Buffer.from(encoded ?? '', 'base64')
    if (!version || baseSecret.length !== 32) {
      throw new Error(`Encryption key entry "${version}" is not a 32-byte key`)
    }
    // Domain-separate key material so social tokens never share raw AES keys with CDD IDs.
    const derived = createHmac('sha256', baseSecret).update('kivilo:social-token:v1').digest()
    return { version, secret: derived }
  })
}

export function encryptSocialToken(plaintext: string): string {
  const trimmed = plaintext.trim()
  if (trimmed.length < 8) {
    throw new SocialPublishError('invalid_social_channel', 'API token is too short.', 400)
  }
  const { version, secret } = resolveSocialEncryptionKeys().at(-1)!
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret, iv)
  const sealed = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()])
  return [version, iv, cipher.getAuthTag(), sealed]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.')
}

export function decryptSocialToken(encrypted: string): string {
  const [version, iv, tag, sealed] = encrypted.split('.')
  const key = resolveSocialEncryptionKeys().find((candidate) => candidate.version === version)
  if (!key || !iv || !tag || !sealed) {
    throw new Error('Social channel token cannot be decrypted with the configured keys')
  }
  const decipher = createDecipheriv('aes-256-gcm', key.secret, Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(sealed, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}

// Target Validation & Channel Key Helpers

export function validateExternalTargetId(provider: SocialProvider, targetId: string): string {
  const trimmed = targetId.trim()
  if (provider === 'TELEGRAM_CHANNEL') {
    if (!TELEGRAM_TARGET_REGEX.test(trimmed)) {
      throw new SocialPublishError(
        'invalid_social_channel',
        'Telegram target must be a @channel username or a numeric chat ID such as -1001234567890.',
        400,
      )
    }
    return trimmed
  }
  if (!META_NUMERIC_ID_REGEX.test(trimmed)) {
    throw new SocialPublishError(
      'invalid_social_channel',
      provider === 'FACEBOOK_PAGE'
        ? 'Facebook Page ID must be a numeric Meta Page ID.'
        : 'Instagram Professional Account ID must be a numeric IG User ID.',
      400,
    )
  }
  return trimmed
}

const PROVIDER_SLUG: Record<SocialProvider, string> = {
  TELEGRAM_CHANNEL: 'telegram',
  FACEBOOK_PAGE: 'facebook',
  INSTAGRAM_PRO: 'instagram',
}

const SLUG_TO_PROVIDER: Record<string, SocialProvider> = {
  telegram: 'TELEGRAM_CHANNEL',
  facebook: 'FACEBOOK_PAGE',
  facebook_page: 'FACEBOOK_PAGE',
  instagram: 'INSTAGRAM_PRO',
  instagram_pro: 'INSTAGRAM_PRO',
}

export function socialPlacementChannelKey(provider: SocialProvider, socialChannelId: string): string {
  return `social:${PROVIDER_SLUG[provider]}:${socialChannelId}`
}

export function parseSocialPlacementChannelKey(
  channelKey: string,
): { provider: SocialProvider; socialChannelId: string | null } | null {
  if (channelKey.startsWith('social:')) {
    const [, slug, id] = channelKey.split(':')
    const provider = SLUG_TO_PROVIDER[slug ?? '']
    if (!provider || !id) return null
    return { provider, socialChannelId: id }
  }
  const bareProvider = SLUG_TO_PROVIDER[channelKey]
  if (bareProvider) {
    return { provider: bareProvider, socialChannelId: null }
  }
  return null
}

function defaultSocialChannelLabel(channelKey: string): string {
  const parsed = parseSocialPlacementChannelKey(channelKey)
  if (parsed?.provider === 'TELEGRAM_CHANNEL') return 'Telegram Channel'
  if (parsed?.provider === 'FACEBOOK_PAGE') return 'Facebook Page'
  if (parsed?.provider === 'INSTAGRAM_PRO') return 'Instagram Pro'
  return channelKey
}

export type SocialPlacementMetadata = {
  displayName?: string
  priorExternalIds?: string[]
  message?: string
}

export function parseSocialPlacementNote(note: string | null | undefined): SocialPlacementMetadata {
  if (!note) return {}
  const trimmed = note.trim()
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const displayName = typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim()
          : undefined
        const message = typeof parsed.message === 'string' && parsed.message.trim()
          ? parsed.message.trim()
          : undefined
        const priorExternalIds = Array.isArray(parsed.priorExternalIds)
          ? parsed.priorExternalIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .map((id) => id.trim())
          : undefined
        return { displayName, priorExternalIds, message }
      }
    } catch {
      // Plain text note fallback
    }
  }
  return { displayName: trimmed }
}

export function encodeSocialPlacementNote(meta: SocialPlacementMetadata): string {
  const displayName = meta.displayName?.trim() || undefined
  const message = meta.message?.trim() || undefined
  const priorExternalIds = [
    ...new Set((meta.priorExternalIds ?? []).map((id) => id.trim()).filter(Boolean)),
  ]
  if (priorExternalIds.length === 0 && !message) {
    return displayName ?? ''
  }
  return JSON.stringify({
    ...(displayName ? { displayName } : {}),
    ...(priorExternalIds.length > 0 ? { priorExternalIds } : {}),
    ...(message ? { message } : {}),
  })
}

export function sanitizeProviderErrorMessage(raw: string, secretToken?: string): string {
  let out = raw
    .replace(/\/bot[^/\s?#]+/gi, '/bot[REDACTED]')
    .replace(/\bbot\d+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/([?&]access_token=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(access_token["']?\s*[:=]\s*["']?)[^&\s"',}]+/gi, '$1[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')

  if (secretToken) {
    const escaped = secretToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const escapedEncoded = encodeURIComponent(secretToken).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out
      .replace(new RegExp(escaped, 'g'), '[REDACTED]')
      .replace(new RegExp(escapedEncoded, 'g'), '[REDACTED]')
  }

  return cleanPublicText(out)
}

async function safeProviderFetch(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  options: {
    errorCode: 'social_publish_failed' | 'social_withdraw_failed'
    providerLabel: string
    secretToken?: string
    timeoutMs?: number
  },
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000)
  try {
    return await fetchFn(url, { ...init, signal: init.signal ?? controller.signal })
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error)
    const safeMsg = sanitizeProviderErrorMessage(rawMsg, options.secretToken)
    throw new SocialPublishError(
      options.errorCode,
      `${options.providerLabel} request failed: ${safeMsg || 'network error'}`,
      502,
    )
  } finally {
    clearTimeout(timer)
  }
}

async function hasActiveAccountDeletionRequest(
  actorId: string,
  client: Pick<Prisma.TransactionClient, 'accountDeletionRequest'> | typeof db = db,
): Promise<boolean> {
  if (!client.accountDeletionRequest?.findFirst) return false
  const existing = await client.accountDeletionRequest.findFirst({
    where: {
      stakeholderId: actorId,
      status: { in: ['REQUESTED', 'PROCESSING', 'COMPLETED'] },
    },
    select: { id: true },
  })
  return Boolean(existing)
}

async function assertNotDeletingAccount(
  actorId: string,
  client: Pick<Prisma.TransactionClient, 'accountDeletionRequest'> | typeof db = db,
): Promise<void> {
  if (await hasActiveAccountDeletionRequest(actorId, client)) {
    throw new SocialPublishError('account_deleting', 'Account is scheduled for deletion.', 409)
  }
}

function serializeSocialChannel(row: {
  id: string
  provider: string
  displayName: string
  externalTargetId: string
  enabled: boolean
  createdAt: Date
  updatedAt: Date
}): SafeAgentSocialChannel {
  return {
    id: row.id,
    provider: row.provider as SocialProvider,
    displayName: row.displayName,
    externalTargetId: row.externalTargetId,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

// AgentSocialChannel CRUD (strict actorId scoping, never returns tokens)

export async function listAgentSocialChannels(actorId: string): Promise<SafeAgentSocialChannel[]> {
  const rows = await db.agentSocialChannel.findMany({
    where: { stakeholderId: actorId },
    orderBy: [{ createdAt: 'asc' }],
    select: {
      id: true,
      provider: true,
      displayName: true,
      externalTargetId: true,
      enabled: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  return rows.map(serializeSocialChannel)
}

export async function upsertAgentSocialChannel(
  actorId: string,
  raw: unknown,
): Promise<SafeAgentSocialChannel> {
  await assertNotDeletingAccount(actorId)
  const input = upsertSocialChannelSchema.parse(raw)
  const cleanTargetId = validateExternalTargetId(input.provider, input.externalTargetId)
  const encryptedToken = encryptSocialToken(input.token)

  const saved = await db.agentSocialChannel.upsert({
    where: {
      stakeholderId_provider_externalTargetId: {
        stakeholderId: actorId,
        provider: input.provider,
        externalTargetId: cleanTargetId,
      },
    },
    create: {
      stakeholderId: actorId,
      provider: input.provider,
      displayName: input.displayName,
      externalTargetId: cleanTargetId,
      encryptedToken,
      enabled: input.enabled,
    },
    update: {
      displayName: input.displayName,
      encryptedToken,
      enabled: input.enabled,
    },
    select: {
      id: true,
      provider: true,
      displayName: true,
      externalTargetId: true,
      enabled: true,
      createdAt: true,
      updatedAt: true,
    },
  })

  return serializeSocialChannel(saved)
}

export async function deleteAgentSocialChannel(actorId: string, channelId: string): Promise<{ ok: true }> {
  const deleted = await db.agentSocialChannel.deleteMany({
    where: { id: channelId, stakeholderId: actorId },
  })
  if (deleted.count === 0) {
    throw new SocialPublishError('social_channel_not_found', 'Social channel not found', 404)
  }
  return { ok: true }
}

// Statutory Identity Validation & Caption Builder

export function missingStatutoryIdentityFields(input: {
  country: 'SG' | 'MY' | string
  agentName: string | null
  agentCea: string | null
  whatsappNumber: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone?: string | null
}): string[] {
  const missing: string[] = []
  if (!input.agentName?.trim()) missing.push('agentName')
  if (!input.agentCea?.trim()) missing.push('agentCea')
  if (!input.whatsappNumber?.trim()) missing.push('whatsappNumber')
  if (!input.agencyName?.trim()) missing.push('agencyName')
  if (!input.agencyLicence?.trim()) missing.push('agencyLicence')
  if (input.country === 'MY' && !input.agencyPhone?.trim()) missing.push('agencyPhone')
  return missing
}

function normalizeIdentifierForMatch(value: string): string {
  return value.toUpperCase().replace(/[\s-]+/g, '')
}

function normalizePhoneForMatch(value: string): string {
  return value.replace(/[\s()-]+/g, '')
}

export function buildSocialCaption(
  data: ListingFlyerData,
  options: { customCaption?: string; maxLength?: number; includeStagingNote?: boolean } = {},
): string {
  const limit = options.maxLength ?? TELEGRAM_CAPTION_LIMIT
  const hideUnit = data.hideUnitNumber !== false
  const statutoryLine = formatStatutoryAttributionLine(data)
  const stagingNote = options.includeStagingNote ? VIRTUAL_STAGING_DISCLOSURE : null

  const maskOrClean = (text: string) =>
    hideUnit ? maskPrivateUnitNumbers(text, data.unit) : cleanPublicText(text)

  let body: string
  if (options.customCaption?.trim()) {
    body = maskOrClean(options.customCaption.trim())
    if (!body) {
      body = resolvePublicListingTitle(data)
    }
  } else {
    const typeLabel = data.listingType === 'SALE' ? 'FOR SALE' : 'FOR RENT'
    const safeTitle = resolvePublicListingTitle(data)
    const price = formatListingPrice(data)
    const specs = [data.propertyTypeLabel?.trim() || null, ...formatListingSpecs(data)]
      .filter((s): s is string => Boolean(s))
      .join(' | ')
    const address = formatPublicListingAddress(data)
    const safeDescription = data.description?.trim() ? maskOrClean(data.description.trim()) : ''
    const lines = [
      `[${typeLabel}] ${safeTitle}`,
      `${price}${specs ? ` | ${specs}` : ''}`,
      address,
      safeDescription ? `\n${safeDescription}` : null,
      data.publicUrl ? `\nFull gallery & viewing: ${data.publicUrl}` : null,
    ].filter((line): line is string => Boolean(line))
    body = lines.join('\n')
  }

  // Only skip appending the statutory footer if ALL mandatory identifiers
  // (agentName, agencyName, agentCea, agencyLicence, whatsappNumber, and for MY agencyPhone)
  // are ALREADY present in text, so partial references never suppress attribution.
  const hasAllMandatoryStatutoryIds = (text: string): boolean => {
    if (!statutoryLine) return true
    if (text.includes(statutoryLine)) return true
    const normalized = normalizeIdentifierForMatch(text)
    const normalizedPhone = normalizePhoneForMatch(text)
    const hasAgentName = Boolean(
      data.agentName?.trim() && normalized.includes(normalizeIdentifierForMatch(data.agentName)),
    )
    const hasAgencyName = Boolean(
      data.agencyName?.trim() && normalized.includes(normalizeIdentifierForMatch(data.agencyName)),
    )
    const hasAgentCea = Boolean(
      data.agentCea?.trim() && normalized.includes(normalizeIdentifierForMatch(data.agentCea)),
    )
    const hasAgencyLicence = Boolean(
      data.agencyLicence?.trim() && normalized.includes(normalizeIdentifierForMatch(data.agencyLicence)),
    )
    const hasWhatsappNumber = Boolean(
      data.whatsappNumber?.trim() && normalizedPhone.includes(normalizePhoneForMatch(data.whatsappNumber)),
    )
    const hasAgencyPhone = data.country !== 'MY'
      ? true
      : Boolean(
          data.agencyPhone?.trim() && normalizedPhone.includes(normalizePhoneForMatch(data.agencyPhone)),
        )
    return (
      hasAgentName &&
      hasAgencyName &&
      hasAgentCea &&
      hasAgencyLicence &&
      hasWhatsappNumber &&
      hasAgencyPhone
    )
  }

  const hasFooterAlready = hasAllMandatoryStatutoryIds(body)
  const needsStagingNote = Boolean(stagingNote && !body.toLowerCase().includes('virtually staged'))
  const footerParts = [
    needsStagingNote ? stagingNote : null,
    !hasFooterAlready && statutoryLine ? statutoryLine : null,
  ].filter((part): part is string => Boolean(part))
  const footer = footerParts.join('\n')

  const combined = footer ? `${body}\n\n${footer}` : body

  if (combined.length <= limit) return combined

  // Always preserve both the virtual staging disclosure (when required) and the complete
  // mandatory statutory footer when trimming to provider limits (e.g. Telegram 1024 / Meta 2200).
  const preservedFooter = [
    stagingNote,
    statutoryLine,
  ].filter((part): part is string => Boolean(part)).join('\n')

  const trimWithFooter = (activeFooter: string): string => {
    const separator = activeFooter ? '\n\n' : ''
    const reserved = activeFooter.length + separator.length + 3
    if (activeFooter && limit > reserved + 20) {
      const bodyBudget = limit - reserved
      const trimmedBody = body.slice(0, bodyBudget).trimEnd()
      return `${trimmedBody}...${separator}${activeFooter}`
    }
    return `${combined.slice(0, Math.max(0, limit - 3)).trimEnd()}...`
  }

  const candidate = trimWithFooter(footer || preservedFooter)
  const missingRequiredStaging = Boolean(
    stagingNote && !candidate.toLowerCase().includes('virtually staged'),
  )
  const missingRequiredStatutory = Boolean(
    statutoryLine && !hasAllMandatoryStatutoryIds(candidate),
  )
  if ((missingRequiredStaging || missingRequiredStatutory) && preservedFooter) {
    return trimWithFooter(preservedFooter)
  }
  return candidate
}

// Official API Transport Helpers (with injectable fetchFn for unit testing)

export type OfficialPublishResult = {
  externalId: string
  externalUrl: string | null
}

export async function postToTelegramChannel(params: {
  token: string
  chatId: string
  photoBuffer: Buffer
  caption: string
  fetchFn?: typeof fetch
}): Promise<OfficialPublishResult> {
  const fetchFn = params.fetchFn ?? fetch
  const cappedCaption = params.caption.length > TELEGRAM_CAPTION_LIMIT
    ? `${params.caption.slice(0, TELEGRAM_CAPTION_LIMIT - 3).trimEnd()}...`
    : params.caption

  const form = new FormData()
  form.append('chat_id', params.chatId)
  form.append('caption', cappedCaption)
  form.append(
    'photo',
    new Blob([new Uint8Array(params.photoBuffer)], { type: 'image/jpeg' }),
    'listing-card.jpg',
  )

  const response = await safeProviderFetch(
    fetchFn,
    `https://api.telegram.org/bot${encodeURIComponent(params.token)}/sendPhoto`,
    { method: 'POST', body: form },
    {
      errorCode: 'social_publish_failed',
      providerLabel: 'Telegram publishing',
      secretToken: params.token,
    },
  )

  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean
    description?: string
    result?: { message_id?: number }
  } | null

  if (!response.ok || !payload?.ok || payload.result?.message_id == null) {
    const reason = payload?.description
      ? sanitizeProviderErrorMessage(payload.description, params.token)
      : `HTTP ${response.status}`
    throw new SocialPublishError(
      'social_publish_failed',
      `Telegram publishing failed: ${reason}`,
      502,
    )
  }

  const messageId = String(payload.result.message_id)
  const externalUrl = params.chatId.startsWith('@')
    ? `https://t.me/${params.chatId.slice(1)}/${messageId}`
    : null

  return { externalId: messageId, externalUrl }
}

export async function deleteFromTelegramChannel(params: {
  token: string
  chatId: string
  messageId: string
  fetchFn?: typeof fetch
}): Promise<{ ok: true }> {
  const fetchFn = params.fetchFn ?? fetch
  const numericId = Number(params.messageId)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new SocialPublishError('social_withdraw_failed', 'Invalid Telegram message ID.', 400)
  }

  const response = await safeProviderFetch(
    fetchFn,
    `https://api.telegram.org/bot${encodeURIComponent(params.token)}/deleteMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: params.chatId, message_id: numericId }),
    },
    {
      errorCode: 'social_withdraw_failed',
      providerLabel: 'Telegram withdrawal',
      secretToken: params.token,
    },
  )

  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean
    description?: string
  } | null

  // Telegram returns an error if the message was already deleted manually; treat as withdrawn.
  if (payload?.ok) return { ok: true }
  if (payload?.description && /message to delete not found/i.test(payload.description)) {
    return { ok: true }
  }

  const reason = payload?.description
    ? sanitizeProviderErrorMessage(payload.description, params.token)
    : `HTTP ${response.status}`
  throw new SocialPublishError(
    'social_withdraw_failed',
    `Telegram withdrawal failed: ${reason}`,
    502,
  )
}

export async function postToFacebookPage(params: {
  token: string
  pageId: string
  photoBuffer: Buffer
  caption: string
  fetchFn?: typeof fetch
}): Promise<OfficialPublishResult> {
  const fetchFn = params.fetchFn ?? fetch
  const form = new FormData()
  form.append(
    'source',
    new Blob([new Uint8Array(params.photoBuffer)], { type: 'image/jpeg' }),
    'listing-card.jpg',
  )
  form.append('message', params.caption.slice(0, META_CAPTION_LIMIT))

  const response = await safeProviderFetch(
    fetchFn,
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.pageId)}/photos`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${params.token}` },
      body: form,
    },
    {
      errorCode: 'social_publish_failed',
      providerLabel: 'Facebook Page publishing',
      secretToken: params.token,
    },
  )

  const payload = (await response.json().catch(() => null)) as {
    id?: string
    post_id?: string
    error?: { message?: string }
  } | null

  const postId = payload?.post_id ?? payload?.id
  if (!response.ok || !postId) {
    const reason = payload?.error?.message
      ? sanitizeProviderErrorMessage(payload.error.message, params.token)
      : `HTTP ${response.status}`
    throw new SocialPublishError(
      'social_publish_failed',
      `Facebook Page publishing failed: ${reason}`,
      502,
    )
  }

  return {
    externalId: String(postId),
    externalUrl: `https://www.facebook.com/${encodeURIComponent(String(postId))}`,
  }
}

export async function deleteFromFacebookPage(params: {
  token: string
  postId: string
  fetchFn?: typeof fetch
}): Promise<{ ok: true }> {
  const fetchFn = params.fetchFn ?? fetch
  const response = await safeProviderFetch(
    fetchFn,
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.postId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${params.token}` },
    },
    {
      errorCode: 'social_withdraw_failed',
      providerLabel: 'Facebook Page withdrawal',
      secretToken: params.token,
    },
  )

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean
    error?: { message?: string; code?: number }
  } | null

  if (response.ok && (payload?.success === true || payload == null)) {
    return { ok: true }
  }

  const reason = payload?.error?.message
    ? sanitizeProviderErrorMessage(payload.error.message, params.token)
    : `HTTP ${response.status}`
  throw new SocialPublishError(
    'social_withdraw_failed',
    `Facebook Page withdrawal failed: ${reason}`,
    502,
  )
}

export async function postToInstagramPro(params: {
  token: string
  igUserId: string
  imageUrl: string
  caption: string
  fetchFn?: typeof fetch
}): Promise<OfficialPublishResult> {
  const fetchFn = params.fetchFn ?? fetch
  const headers = {
    Authorization: `Bearer ${params.token}`,
    'Content-Type': 'application/json',
  }

  // Step 1: Create media container
  const createRes = await safeProviderFetch(
    fetchFn,
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.igUserId)}/media`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        image_url: params.imageUrl,
        caption: params.caption.slice(0, META_CAPTION_LIMIT),
      }),
    },
    {
      errorCode: 'social_publish_failed',
      providerLabel: 'Instagram media creation',
      secretToken: params.token,
    },
  )

  const createPayload = (await createRes.json().catch(() => null)) as {
    id?: string
    error?: { message?: string }
  } | null

  if (!createRes.ok || !createPayload?.id) {
    const reason = createPayload?.error?.message
      ? sanitizeProviderErrorMessage(createPayload.error.message, params.token)
      : `HTTP ${createRes.status}`
    throw new SocialPublishError(
      'social_publish_failed',
      `Instagram media creation failed: ${reason}`,
      502,
    )
  }

  // Step 2: Publish container
  const publishRes = await safeProviderFetch(
    fetchFn,
    `https://graph.facebook.com/v21.0/${encodeURIComponent(params.igUserId)}/media_publish`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ creation_id: createPayload.id }),
    },
    {
      errorCode: 'social_publish_failed',
      providerLabel: 'Instagram publish',
      secretToken: params.token,
    },
  )

  const publishPayload = (await publishRes.json().catch(() => null)) as {
    id?: string
    error?: { message?: string }
  } | null

  if (!publishRes.ok || !publishPayload?.id) {
    const reason = publishPayload?.error?.message
      ? sanitizeProviderErrorMessage(publishPayload.error.message, params.token)
      : `HTTP ${publishRes.status}`
    throw new SocialPublishError(
      'social_publish_failed',
      `Instagram publish failed: ${reason}`,
      502,
    )
  }

  // Step 3 (best-effort): Fetch the published Instagram permalink so agents can jump
  // directly to their post to edit or delete it (Instagram API does not support deletion).
  let externalUrl: string | null = null
  try {
    const permalinkRes = await safeProviderFetch(
      fetchFn,
      `https://graph.facebook.com/v21.0/${encodeURIComponent(String(publishPayload.id))}?fields=permalink`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${params.token}`,
        },
      },
      {
        errorCode: 'social_publish_failed',
        providerLabel: 'Instagram permalink',
        secretToken: params.token,
      },
    )
    if (permalinkRes.ok) {
      const permalinkPayload = (await permalinkRes.json().catch(() => null)) as {
        permalink?: string
      } | null
      const candidate = permalinkPayload?.permalink?.trim()
      if (candidate && /^https:\/\//i.test(candidate)) {
        externalUrl = candidate
      }
    }
  } catch {
    // Non-fatal: the post is already live on Instagram even if permalink lookup fails.
    externalUrl = null
  }

  return {
    externalId: String(publishPayload.id),
    externalUrl,
  }
}

// Orchestrated Listing Social Publishing & Withdrawal

export type PublishSocialOptions = {
  fetchFn?: typeof fetch
  uploadCardForInstagram?: (propertyId: string, bytes: Buffer) => Promise<string>
}

async function defaultUploadCardForInstagram(propertyId: string, bytes: Buffer): Promise<string> {
  const storagePath = `marketing/${propertyId}/social-cards/${randomUUID()}.jpg`
  await uploadBytes(storagePath, new Uint8Array(bytes), 'image/jpeg')
  await db.storagePurge.create({
    data: {
      path: storagePath,
      isPrefix: false,
      readyAt: new Date(Date.now() + SOCIAL_CARD_PURGE_DELAY_MS),
    },
  })
  return createDownloadUrl(storagePath, 3600)
}

function currentSingaporeDateIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(now)
}

function isInForceCeaRentalAgreement(
  agreement: {
    formCode: string
    status: string
    commencementDate?: Date | null
    expiryDate?: Date | null
  },
  todayIso: string,
): boolean {
  if (agreement.status !== 'COMPLETED') return false
  if (agreement.formCode !== 'FORM_3' && agreement.formCode !== 'FORM_7') return false
  const comm = agreement.commencementDate ? agreement.commencementDate.toISOString().slice(0, 10) : null
  const exp = agreement.expiryDate ? agreement.expiryDate.toISOString().slice(0, 10) : null
  if (comm && comm > todayIso) return false
  if (exp && exp < todayIso) return false
  return true
}

async function lockPropertyListingForUpdate(
  tx: Prisma.TransactionClient,
  propertyId: string,
): Promise<void> {
  if (typeof tx.$queryRaw !== 'function') return
  if (tx.property?.findUnique && tx.tenancy?.findMany) {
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
  }
  await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR KEY SHARE`
  await tx.$queryRaw`SELECT "id" FROM "PropertyListing" WHERE "propertyId" = ${propertyId} FOR UPDATE`
}

async function lockListingByIdForUpdate(
  tx: Prisma.TransactionClient,
  listingId: string,
  knownPropertyId?: string | null,
): Promise<void> {
  if (typeof tx.$queryRaw !== 'function') return
  let propertyId = knownPropertyId ?? null
  if (!propertyId && tx.propertyListing?.findUnique) {
    const row = await tx.propertyListing.findUnique({
      where: { id: listingId },
      select: { propertyId: true },
    })
    propertyId = row?.propertyId ?? null
  }
  if (propertyId) {
    await lockPropertyListingForUpdate(tx, propertyId)
  } else {
    await tx.$queryRaw`SELECT "id" FROM "PropertyListing" WHERE "id" = ${listingId} FOR UPDATE`
  }
}

function mergePlacementExternalIds(
  existing: { externalId: string | null; status: string; note: string | null } | null | undefined,
  newExternalId: string,
): string[] {
  const existingMeta = parseSocialPlacementNote(existing?.note)
  const merged = [...(existingMeta.priorExternalIds ?? [])]
  if (
    existing?.externalId &&
    existing.status !== 'REMOVED' &&
    existing.externalId !== newExternalId
  ) {
    merged.push(existing.externalId)
  }
  return [
    ...new Set(
      merged
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && id !== newExternalId),
    ),
  ]
}

async function readLockedPlacement(
  tx: Prisma.TransactionClient,
  listingId: string,
  channelKey: string,
): Promise<{ externalId: string | null; status: string; note: string | null } | null> {
  if (tx.listingPlacement.findUnique) {
    return tx.listingPlacement.findUnique({
      where: { listingId_channelKey: { listingId, channelKey } },
      select: { externalId: true, status: true, note: true },
    })
  }
  if (tx.listingPlacement.findFirst) {
    return tx.listingPlacement.findFirst({
      where: { listingId, channelKey },
      select: { externalId: true, status: true, note: true },
    })
  }
  return null
}

export async function publishListingToSocialChannel(
  propertyId: string,
  actorId: string,
  rawInput: unknown,
  options: PublishSocialOptions = {},
) {
  const input = publishSocialSchema.parse(rawInput)

  // Pre-flight check under exclusive PropertyListing row lock so we never initiate an
  // outbound provider post while stopListingMarketing is committing a closure.
  const property = await db.$transaction(async (tx) => {
    await assertNotDeletingAccount(actorId, tx)
    await lockPropertyListingForUpdate(tx, propertyId)
    return tx.property.findFirst({
      where: { AND: [{ id: propertyId }, { trashedAt: null }, marketingPropertyScope(actorId)] },
      include: { listing: true },
    })
  })

  if (!property) {
    throw new Error('Property not found')
  }
  if (!property.listing) {
    throw new SocialPublishError(
      'listing_not_found',
      'Save the property listing before publishing to social channels.',
      409,
    )
  }
  if (property.listing.closedReason != null) {
    throw new SocialPublishError(
      'listing_closed',
      'Cannot publish a closed listing. Reopen it before posting.',
      409,
    )
  }
  if (!property.listing.published) {
    throw new SocialPublishError(
      'listing_not_published',
      'Publish the property listing before posting to social channels.',
      409,
    )
  }

  const channel = await db.agentSocialChannel.findFirst({
    where: { id: input.socialChannelId, stakeholderId: actorId, enabled: true },
  })
  if (!channel) {
    throw new SocialPublishError('social_channel_not_found', 'Social channel not found', 404)
  }

  const flyerData = await loadListingFlyerData(propertyId, actorId)
  const missingFields = missingStatutoryIdentityFields(flyerData)
  if (missingFields.length > 0) {
    throw new SocialPublishError(
      'statutory_identity_incomplete',
      `Complete required statutory identity fields before publishing: ${missingFields.join(', ')}.`,
      409,
      { missingIdentityFields: missingFields },
    )
  }

  // Verify owner authority (external signed confirmation OR active in-force COMPLETED CEA Form 3/7
  // for SG rental listings) and enforce zero BLOCK preflight issues before any outbound API call.
  const todayIso = currentSingaporeDateIso()
  const listingType = property.listing.listingType === 'SALE' ? 'SALE' : 'RENT'
  const rawAgreements =
    flyerData.country === 'SG' && listingType === 'RENT' && db.ceaAgencyAgreement?.findMany
      ? await db.ceaAgencyAgreement.findMany({
          where: {
            AND: [
              {
                propertyId,
                formCode: { in: ['FORM_3', 'FORM_7'] },
                status: 'COMPLETED',
              },
              ceaAgreementScope(actorId),
            ],
          },
          orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
          select: {
            formCode: true,
            status: true,
            commencementDate: true,
            expiryDate: true,
          },
        })
      : []

  const activeCeaAgreements = rawAgreements
    .filter((a) => isInForceCeaRentalAgreement(a, todayIso))
    .map((a) => ({ formCode: a.formCode, status: a.status }))

  const preflight = runListingPreflight({
    country: flyerData.country,
    propertyType: property.type ?? null,
    propertyUnit: property.unit ?? flyerData.unit,
    hideUnitNumber: flyerData.hideUnitNumber,
    title: property.listing.title ?? flyerData.title,
    description: [property.listing.description ?? flyerData.description, input.caption]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join('\n'),
    agentName: flyerData.agentName,
    agentCea: flyerData.agentCea,
    whatsappNumber: flyerData.whatsappNumber,
    agencyName: flyerData.agencyName,
    agencyLicence: flyerData.agencyLicence,
    agencyPhone: flyerData.agencyPhone,
    authorityConfirmedAt: property.listing.authorityConfirmedAt ?? null,
    ceaAgreements: activeCeaAgreements,
  })

  if (preflight.hasBlocker || !preflight.authorityVerified) {
    const blockingIssues = preflight.issues.filter((issue) => issue.severity === 'BLOCK')
    throw new SocialPublishError(
      'compliance_blocked',
      blockingIssues[0]?.message || 'Resolve all compliance blockers before publishing to social channels.',
      409,
      {
        issues: blockingIssues,
        authorityVerified: preflight.authorityVerified,
      },
    )
  }

  const provider = channel.provider as SocialProvider
  const prePublishRevisionMs =
    property.listing.lastPublishedRevisionAt?.getTime() ??
    property.listing.publishedAt?.getTime() ??
    null
  const token = decryptSocialToken(channel.encryptedToken)
  const assetFormat = input.assetFormat

  // Prepare media asset (Bento/Story JPEG card or strictly non-staged original/enhanced photo).
  let photoBuffer: Buffer | null = null
  let instagramImageUrl: string | null = null
  let stagedUsed = false

  if (assetFormat === 'originals') {
    const nonStagedPool = [
      ...(flyerData.originalPhotos ?? []),
      ...flyerData.photos,
    ].filter((p) => !p.isVirtuallyStaged && p.variant !== 'STAGED')
    const hero = nonStagedPool[0]
    if (!hero) {
      throw new SocialPublishError(
        'social_media_missing',
        'Upload at least one original (non-staged) property photo before publishing originals.',
        409,
      )
    }
    stagedUsed = false
    if (provider === 'INSTAGRAM_PRO') {
      instagramImageUrl = hero.url ?? (hero.storagePath ? await createDownloadUrl(hero.storagePath, 3600) : null)
      if (!instagramImageUrl) {
        throw new SocialPublishError(
          'social_media_missing',
          'Could not generate a signed image URL for Instagram publishing.',
          502,
        )
      }
    } else {
      photoBuffer = await resolvePhotoBuffer(hero, { fetchFn: options.fetchFn })
      if (!photoBuffer) {
        throw new SocialPublishError(
          'social_media_missing',
          'Could not load the listing photo for social publishing.',
          502,
        )
      }
    }
  } else {
    stagedUsed = hasStagedPhoto(flyerData.photos.slice(0, 3))
    photoBuffer = await renderListingCardJpeg(flyerData, {
      format: assetFormat,
      mode: 'branded',
      fetchFn: options.fetchFn,
    })
    if (provider === 'INSTAGRAM_PRO') {
      const uploader = options.uploadCardForInstagram ?? defaultUploadCardForInstagram
      instagramImageUrl = await uploader(propertyId, photoBuffer)
    }
  }

  const captionLimit = provider === 'TELEGRAM_CHANNEL' ? TELEGRAM_CAPTION_LIMIT : META_CAPTION_LIMIT
  const caption = buildSocialCaption(flyerData, {
    customCaption: input.caption,
    maxLength: captionLimit,
    includeStagingNote: stagedUsed,
  })

  let publishResult: OfficialPublishResult
  if (provider === 'TELEGRAM_CHANNEL') {
    publishResult = await postToTelegramChannel({
      token,
      chatId: channel.externalTargetId,
      photoBuffer: photoBuffer!,
      caption,
      fetchFn: options.fetchFn,
    })
  } else if (provider === 'FACEBOOK_PAGE') {
    publishResult = await postToFacebookPage({
      token,
      pageId: channel.externalTargetId,
      photoBuffer: photoBuffer!,
      caption,
      fetchFn: options.fetchFn,
    })
  } else {
    publishResult = await postToInstagramPro({
      token,
      igUserId: channel.externalTargetId,
      imageUrl: instagramImageUrl!,
      caption,
      fetchFn: options.fetchFn,
    })
  }

  const initialListingId = property.listing.id
  const channelKey = socialPlacementChannelKey(provider, channel.id)
  const now = new Date()

  const persistRemovalRequiredUnderLock = async (
    tx: Prisma.TransactionClient,
    listingId: string,
    message: string,
  ) => {
    const existingPlacement = await readLockedPlacement(tx, listingId, channelKey)
    const mergedPrior = mergePlacementExternalIds(existingPlacement, publishResult.externalId)
    const encodedNote = encodeSocialPlacementNote({
      displayName: channel.displayName,
      priorExternalIds: mergedPrior,
      message,
    })
    return tx.listingPlacement.upsert({
      where: {
        listingId_channelKey: {
          listingId,
          channelKey,
        },
      },
      create: {
        listingId,
        channelKey,
        status: 'REMOVAL_REQUIRED',
        externalId: publishResult.externalId,
        externalUrl: publishResult.externalUrl,
        blastedAt: now,
        lastRefreshedAt: now,
        removedAt: null,
        note: encodedNote,
      },
      update: {
        status: 'REMOVAL_REQUIRED',
        externalId: publishResult.externalId,
        externalUrl: publishResult.externalUrl,
        lastRefreshedAt: now,
        removedAt: null,
        note: encodedNote,
      },
    })
  }

  const txOutcome = await db.$transaction(async (tx) => {
    await lockPropertyListingForUpdate(tx, propertyId)

    const deleting = await hasActiveAccountDeletionRequest(actorId, tx)
    const lockedProperty = tx.property?.findFirst
      ? await tx.property.findFirst({
          where: { AND: [{ id: propertyId }, { trashedAt: null }, marketingPropertyScope(actorId)] },
          include: { listing: true },
        })
      : property

    const lockedRevisionMs =
      lockedProperty?.listing?.lastPublishedRevisionAt?.getTime() ??
      lockedProperty?.listing?.publishedAt?.getTime() ??
      null
    const revisionShifted =
      prePublishRevisionMs != null &&
      lockedRevisionMs != null &&
      lockedRevisionMs !== prePublishRevisionMs

    const conflictReason = deleting
      ? 'Account is scheduled for deletion.'
      : (!lockedProperty ||
          !lockedProperty.listing ||
          !lockedProperty.listing.published ||
          lockedProperty.listing.closedReason != null ||
          revisionShifted)
        ? 'Listing was closed, reopened, or updated while the social upload was in flight.'
        : null

    if (conflictReason) {
      const targetListingId = lockedProperty?.listing?.id ?? initialListingId
      // Instagram Graph API does not support remote post deletion: persist REMOVAL_REQUIRED
      // immediately inside this locked transaction so the live externalId is never orphaned.
      if (provider === 'INSTAGRAM_PRO') {
        await persistRemovalRequiredUnderLock(
          tx,
          targetListingId,
          'Published while listing was closing. Instagram API does not support automatic deletion; remove this post directly in the Instagram app.',
        )
        return {
          conflict: true as const,
          reason: conflictReason,
          listingId: targetListingId,
          rollbackNeeded: false as const,
          removalRequiredPersisted: true as const,
        }
      }
      return {
        conflict: true as const,
        reason: conflictReason,
        listingId: targetListingId,
        rollbackNeeded: true as const,
        removalRequiredPersisted: false as const,
      }
    }

    const activeListingId = lockedProperty!.listing!.id
    const existingPlacement = await readLockedPlacement(tx, activeListingId, channelKey)
    const filteredPrior = mergePlacementExternalIds(existingPlacement, publishResult.externalId)
    const encodedNote = encodeSocialPlacementNote({
      displayName: channel.displayName,
      priorExternalIds: filteredPrior,
    })

    const savedPlacement = await tx.listingPlacement.upsert({
      where: {
        listingId_channelKey: {
          listingId: activeListingId,
          channelKey,
        },
      },
      create: {
        listingId: activeListingId,
        channelKey,
        status: 'LIVE',
        externalId: publishResult.externalId,
        externalUrl: publishResult.externalUrl,
        blastedAt: now,
        lastRefreshedAt: now,
        removedAt: null,
        note: encodedNote,
      },
      update: {
        status: 'LIVE',
        externalId: publishResult.externalId,
        externalUrl: publishResult.externalUrl,
        lastRefreshedAt: now,
        removedAt: null,
        note: encodedNote,
      },
    })

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'LISTING_SOCIAL_PUBLISHED',
      summary: `published listing to ${channel.displayName} (${PROVIDER_SLUG[provider]})`,
    })

    return { conflict: false as const, placement: savedPlacement }
  })

  if (txOutcome.conflict) {
    let rolledBack = false
    let removalRequired = txOutcome.removalRequiredPersisted

    if (txOutcome.rollbackNeeded) {
      // Best-effort rollback of the newly created external post outside the DB lock.
      try {
        if (provider === 'TELEGRAM_CHANNEL') {
          await deleteFromTelegramChannel({
            token,
            chatId: channel.externalTargetId,
            messageId: publishResult.externalId,
            fetchFn: options.fetchFn,
          })
          rolledBack = true
        } else if (provider === 'FACEBOOK_PAGE') {
          await deleteFromFacebookPage({
            token,
            postId: publishResult.externalId,
            fetchFn: options.fetchFn,
          })
          rolledBack = true
        }
      } catch {
        rolledBack = false
      }

      // If remote deletion failed, persist the newly created externalId (merged with any
      // priorExternalIds) onto ListingPlacement with status REMOVAL_REQUIRED under lock
      // before throwing ConflictError so zero untracked live ads remain.
      if (!rolledBack) {
        await db.$transaction(async (tx) => {
          await lockPropertyListingForUpdate(tx, propertyId)
          await persistRemovalRequiredUnderLock(
            tx,
            txOutcome.listingId,
            'Published while listing was closing and automatic rollback failed. Remove this post manually or retry withdrawal.',
          )
        })
        removalRequired = true
      }
    }

    throw new ConflictError(txOutcome.reason, {
      externalId: publishResult.externalId,
      provider,
      rolledBack,
      removalRequired,
    })
  }

  return {
    ok: true as const,
    placement: serializePlacement(txOutcome.placement, channel.displayName),
    externalId: publishResult.externalId,
    externalUrl: publishResult.externalUrl,
  }
}

export type SerializedSocialPlacement = ReturnType<typeof serializePlacement>

export type WithdrawSocialPlacementResult = {
  withdrawn: boolean
  status: 'REMOVED' | 'REMOVAL_REQUIRED'
  channelKey: string
  kind: 'social'
  label: string
  placement: SerializedSocialPlacement
  reason?: string
}

/// Withdraws an official social placement on Telegram or Facebook (including all prior tracked
/// external post IDs), or marks Instagram as REMOVAL_REQUIRED.
export async function withdrawSocialPlacement(
  actorId: string,
  placement: Pick<ListingPlacement, 'id' | 'listingId' | 'channelKey' | 'externalId'> & {
    note?: string | null
  },
  options: { fetchFn?: typeof fetch; propertyId?: string | null } = {},
): Promise<WithdrawSocialPlacementResult> {
  const parsed = parseSocialPlacementChannelKey(placement.channelKey)
  if (!parsed) {
    throw new SocialPublishError(
      'social_withdraw_failed',
      'Placement is not linked to an official social publishing channel.',
      400,
    )
  }

  // Callers such as stopListingMarketing may omit `note` or hold a slightly older snapshot,
  // so fetch the stored row to recover any priorExternalIds and the channel displayName.
  let storedRow: Partial<ListingPlacement> | null = null
  if (db.listingPlacement.findUnique) {
    storedRow = await db.listingPlacement.findUnique({
      where: { id: placement.id },
    })
  }
  const effectiveNote = placement.note !== undefined ? placement.note : storedRow?.note ?? null
  const meta = parseSocialPlacementNote(effectiveNote)
  const storedMeta = parseSocialPlacementNote(storedRow?.note)
  const allExternalIds = [
    ...new Set([
      ...(placement.externalId ? [placement.externalId] : []),
      ...(storedRow?.externalId ? [storedRow.externalId] : []),
      ...(meta.priorExternalIds ?? []),
      ...(storedMeta.priorExternalIds ?? []),
    ]),
  ]

  const channel = parsed.socialChannelId
    ? await db.agentSocialChannel.findFirst({
        where: { id: parsed.socialChannelId, stakeholderId: actorId },
      })
    : await db.agentSocialChannel.findFirst({
        where: { stakeholderId: actorId, provider: parsed.provider, enabled: true },
        orderBy: { updatedAt: 'desc' },
      })

  const label =
    channel?.displayName?.trim() ||
    meta.displayName?.trim() ||
    storedMeta.displayName?.trim() ||
    defaultSocialChannelLabel(placement.channelKey)

  const buildFallbackRow = (
    status: 'REMOVED' | 'REMOVAL_REQUIRED',
    note: string,
    removedAt: Date | null,
    updated?: Partial<ListingPlacement> | null,
    externalIdOverride?: string | null,
  ): ListingPlacement => ({
    id: updated?.id ?? placement.id,
    listingId: updated?.listingId ?? placement.listingId,
    channelKey: updated?.channelKey ?? placement.channelKey,
    status: updated?.status ?? status,
    externalUrl: updated?.externalUrl ?? storedRow?.externalUrl ?? null,
    externalId: updated?.externalId ?? externalIdOverride ?? placement.externalId,
    blastedAt: updated?.blastedAt ?? storedRow?.blastedAt ?? null,
    lastRefreshedAt: updated?.lastRefreshedAt ?? storedRow?.lastRefreshedAt ?? null,
    removedAt: updated?.removedAt ?? removedAt,
    note: updated?.note ?? note,
    createdAt: updated?.createdAt ?? storedRow?.createdAt ?? new Date(),
    updatedAt: updated?.updatedAt ?? new Date(),
  })

  const collectFreshIds = (freshRow: Partial<ListingPlacement> | null | undefined): string[] => {
    const freshMeta = parseSocialPlacementNote(freshRow?.note)
    return [
      ...new Set([
        ...(freshRow?.externalId ? [freshRow.externalId] : []),
        ...(freshMeta.priorExternalIds ?? []),
        ...allExternalIds,
      ]),
    ]
  }

  // Instagram Graph API does not support deleting published feed posts via API.
  if (parsed.provider === 'INSTAGRAM_PRO') {
    const reason = 'Instagram API does not support automatic post deletion. Remove this post directly in the Instagram app.'
    const { updated, note, primaryId } = await db.$transaction(async (tx) => {
      await lockListingByIdForUpdate(tx, placement.listingId, options.propertyId)
      const freshRow = tx.listingPlacement.findUnique
        ? await tx.listingPlacement.findUnique({ where: { id: placement.id } })
        : null
      const freshIds = collectFreshIds(freshRow)
      const [nextPrimary, ...remainingPrior] = freshIds
      const nextNote = encodeSocialPlacementNote({
        displayName: label,
        priorExternalIds: remainingPrior,
        message: reason,
      })
      const saved = await tx.listingPlacement.update({
        where: { id: placement.id },
        data: {
          status: 'REMOVAL_REQUIRED',
          ...(nextPrimary ? { externalId: nextPrimary } : {}),
          note: nextNote,
        },
      })
      return { updated: saved, note: nextNote, primaryId: nextPrimary ?? placement.externalId }
    })
    return {
      withdrawn: false,
      status: 'REMOVAL_REQUIRED',
      channelKey: placement.channelKey,
      kind: 'social',
      label,
      placement: serializePlacement(buildFallbackRow('REMOVAL_REQUIRED', note, null, updated, primaryId), label),
      reason,
    }
  }

  if (allExternalIds.length === 0) {
    const reason = 'No external post ID was recorded. Remove the post manually.'
    const { updated, note, primaryId } = await db.$transaction(async (tx) => {
      await lockListingByIdForUpdate(tx, placement.listingId, options.propertyId)
      const freshRow = tx.listingPlacement.findUnique
        ? await tx.listingPlacement.findUnique({ where: { id: placement.id } })
        : null
      const freshIds = collectFreshIds(freshRow)
      const [nextPrimary, ...remainingPrior] = freshIds
      const nextNote = encodeSocialPlacementNote({
        displayName: label,
        priorExternalIds: remainingPrior,
        message: reason,
      })
      const saved = await tx.listingPlacement.update({
        where: { id: placement.id },
        data: { status: 'REMOVAL_REQUIRED', note: nextNote },
      })
      return { updated: saved, note: nextNote, primaryId: nextPrimary ?? placement.externalId }
    })
    return {
      withdrawn: false,
      status: 'REMOVAL_REQUIRED',
      channelKey: placement.channelKey,
      kind: 'social',
      label,
      placement: serializePlacement(buildFallbackRow('REMOVAL_REQUIRED', note, null, updated, primaryId), label),
      reason,
    }
  }

  if (!channel) {
    const reason = 'Connected social channel is no longer linked. Remove this post manually.'
    const { updated, note, primaryId } = await db.$transaction(async (tx) => {
      await lockListingByIdForUpdate(tx, placement.listingId, options.propertyId)
      const freshRow = tx.listingPlacement.findUnique
        ? await tx.listingPlacement.findUnique({ where: { id: placement.id } })
        : null
      const freshIds = collectFreshIds(freshRow)
      const [nextPrimary, ...remainingPrior] = freshIds
      const nextNote = encodeSocialPlacementNote({
        displayName: label,
        priorExternalIds: remainingPrior,
        message: reason,
      })
      const saved = await tx.listingPlacement.update({
        where: { id: placement.id },
        data: { status: 'REMOVAL_REQUIRED', note: nextNote },
      })
      return { updated: saved, note: nextNote, primaryId: nextPrimary ?? placement.externalId }
    })
    return {
      withdrawn: false,
      status: 'REMOVAL_REQUIRED',
      channelKey: placement.channelKey,
      kind: 'social',
      label,
      placement: serializePlacement(buildFallbackRow('REMOVAL_REQUIRED', note, null, updated, primaryId), label),
      reason,
    }
  }

  const token = decryptSocialToken(channel.encryptedToken)
  const deletedIds = new Set<string>()
  const failedIds: string[] = []
  let lastError: unknown = null

  for (const externalId of allExternalIds) {
    try {
      if (parsed.provider === 'TELEGRAM_CHANNEL') {
        await deleteFromTelegramChannel({
          token,
          chatId: channel.externalTargetId,
          messageId: externalId,
          fetchFn: options.fetchFn,
        })
      } else if (parsed.provider === 'FACEBOOK_PAGE') {
        await deleteFromFacebookPage({
          token,
          postId: externalId,
          fetchFn: options.fetchFn,
        })
      }
      deletedIds.add(externalId)
    } catch (error) {
      failedIds.push(externalId)
      lastError = error
    }
  }

  const now = new Date()
  const writeOutcome = await db.$transaction(async (tx) => {
    await lockListingByIdForUpdate(tx, placement.listingId, options.propertyId)
    const freshRow = tx.listingPlacement.findUnique
      ? await tx.listingPlacement.findUnique({ where: { id: placement.id } })
      : null
    const freshIds = collectFreshIds(freshRow)
    const remainingIds = freshIds.filter((id) => !deletedIds.has(id))

    if (remainingIds.length > 0) {
      const [nextPrimary, ...remainingPrior] = remainingIds
      const reason = failedIds.length > 0
        ? 'Some posts could not be deleted automatically. Retry or remove manually.'
        : 'A newer post was published while withdrawing. Retry withdrawal or remove manually.'
      const note = encodeSocialPlacementNote({
        displayName: label,
        priorExternalIds: remainingPrior,
        message: reason,
      })
      const saved = await tx.listingPlacement.update({
        where: { id: placement.id },
        data: {
          status: 'REMOVAL_REQUIRED',
          externalId: nextPrimary,
          removedAt: null,
          note,
        },
      })
      return {
        status: 'REMOVAL_REQUIRED' as const,
        updated: saved,
        note,
        primaryId: nextPrimary,
        reason,
      }
    }

    const cleanNote = encodeSocialPlacementNote({ displayName: label })
    const saved = await tx.listingPlacement.update({
      where: { id: placement.id },
      data: {
        status: 'REMOVED',
        removedAt: now,
        note: cleanNote,
      },
    })
    return {
      status: 'REMOVED' as const,
      updated: saved,
      note: cleanNote,
      primaryId: placement.externalId,
      reason: undefined,
    }
  })

  if (failedIds.length > 0) {
    if (lastError instanceof SocialPublishError) {
      throw lastError
    }
    throw new SocialPublishError(
      'social_withdraw_failed',
      'Could not withdraw all tracked social posts.',
      502,
    )
  }

  if (writeOutcome.status === 'REMOVAL_REQUIRED') {
    return {
      withdrawn: false,
      status: 'REMOVAL_REQUIRED',
      channelKey: placement.channelKey,
      kind: 'social',
      label,
      placement: serializePlacement(
        buildFallbackRow('REMOVAL_REQUIRED', writeOutcome.note, null, writeOutcome.updated, writeOutcome.primaryId),
        label,
      ),
      reason: writeOutcome.reason,
    }
  }

  return {
    withdrawn: true,
    status: 'REMOVED',
    channelKey: placement.channelKey,
    kind: 'social',
    label,
    placement: serializePlacement(
      buildFallbackRow('REMOVED', writeOutcome.note, now, writeOutcome.updated, writeOutcome.primaryId),
      label,
    ),
  }
}

/// Authorized endpoint helper for withdrawing a single social placement on a property listing.
export async function withdrawListingSocialPlacement(
  propertyId: string,
  actorId: string,
  rawInput: unknown,
  options: { fetchFn?: typeof fetch } = {},
) {
  const input = withdrawSocialSchema.parse(rawInput)
  const property = await db.property.findFirst({
    where: { AND: [{ id: propertyId }, marketingPropertyScope(actorId)] },
    include: { listing: true },
  })
  if (!property) throw new Error('Property not found')
  if (!property.listing) {
    throw new SocialPublishError('listing_not_found', 'Property listing not found', 404)
  }

  let placement: ListingPlacement | null = null
  if (input.placementId) {
    placement = await db.listingPlacement.findFirst({
      where: { id: input.placementId, listingId: property.listing.id },
    })
  } else if (input.channelKey) {
    placement = await db.listingPlacement.findFirst({
      where: { listingId: property.listing.id, channelKey: input.channelKey },
    })
  } else if (input.socialChannelId) {
    const channel = await db.agentSocialChannel.findFirst({
      where: { id: input.socialChannelId, stakeholderId: actorId },
      select: { id: true, provider: true },
    })
    if (channel) {
      placement = await db.listingPlacement.findFirst({
        where: {
          listingId: property.listing.id,
          channelKey: socialPlacementChannelKey(channel.provider as SocialProvider, channel.id),
        },
      })
    }
  }

  if (!placement) {
    throw new Error('Placement not found')
  }

  const result = await withdrawSocialPlacement(actorId, placement, { ...options, propertyId })
  const refreshed = await db.listingPlacement.findUniqueOrThrow({ where: { id: placement.id } })

  await db.$transaction(async (tx) => {
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'LISTING_SOCIAL_WITHDRAWN',
      summary: result.withdrawn
        ? `withdrew social placement (${placement.channelKey})`
        : `flagged social placement for manual removal (${placement.channelKey})`,
    })
  })

  return {
    ok: true as const,
    ...result,
    placement: serializePlacement(refreshed, result.label),
  }
}

function serializePlacement(p: ListingPlacement, labelOverride?: string | null) {
  const parsedNote = parseSocialPlacementNote(p.note)
  const label =
    labelOverride?.trim() ||
    parsedNote.displayName?.trim() ||
    defaultSocialChannelLabel(p.channelKey)
  return {
    id: p.id,
    channelKey: p.channelKey,
    kind: 'social' as const,
    label,
    status: p.status,
    externalUrl: p.externalUrl,
    externalId: p.externalId,
    blastedAt: p.blastedAt?.toISOString() ?? null,
    lastRefreshedAt: p.lastRefreshedAt?.toISOString() ?? null,
    removedAt: p.removedAt?.toISOString() ?? null,
    note: p.note,
  }
}
