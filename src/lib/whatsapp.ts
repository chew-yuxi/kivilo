import { formatAgencyLicenceTag, formatAgentRegistrationTag } from '@/lib/listing-compliance'

const DEFAULT_APP_URL = 'https://kivilo.app/app'
const DEFAULT_LOGIN_URL = 'https://my.kivilo.app/login'
const DEFAULT_ORIGIN = 'https://my.kivilo.app'

export type WhatsAppReportKind = 'CHECK_IN' | 'CHECK_OUT'

function cleanText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function reportKindLabel(kind?: WhatsAppReportKind): string {
  if (kind === 'CHECK_IN') return 'check-in condition report'
  if (kind === 'CHECK_OUT') return 'check-out condition report'
  return 'condition report'
}

/// Builds a safe WhatsApp click-to-chat URL with an encoded plain-English message.
export function buildWhatsAppShareUrl(text: string): string {
  const cleaned = cleanText(text)
  return `https://wa.me/?text=${encodeURIComponent(cleaned)}`
}

/// Builds the remote signing URL matching `report-email-delivery.ts`.
export function buildSigningUrl({
  origin,
  inspectionId,
  email,
  round,
}: {
  origin?: string | null
  inspectionId: string
  email?: string | null
  round?: number | null
}): string {
  const trimmedOrigin = origin?.trim() ?? ''
  let base = DEFAULT_ORIGIN
  if (/^https?:\/\//i.test(trimmedOrigin)) {
    try {
      const parsed = new URL(trimmedOrigin)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        base = parsed.origin
      }
    } catch {
      base = DEFAULT_ORIGIN
    }
  }
  const url = new URL(`/sign/${encodeURIComponent(inspectionId)}`, base)
  const trimmedEmail = email?.trim()
  if (trimmedEmail) url.searchParams.set('email', trimmedEmail)
  if (round && round > 0) url.searchParams.set('round', String(round))
  return url.toString()
}

export function signingInviteWhatsAppMessage({
  recipientName,
  address,
  reportKind,
  signingUrl,
}: {
  recipientName?: string | null
  role?: 'LANDLORD' | 'TENANT'
  address: string
  reportKind: WhatsAppReportKind
  signingUrl: string
}): string {
  const name = recipientName ? cleanText(recipientName) : ''
  const greeting = name ? `Hi ${name}, ` : 'Hi, '
  return `${greeting}your ${reportKindLabel(reportKind)} for ${cleanText(address)} is ready to review and sign on Kivilo: ${signingUrl.trim()}`
}

export function signingInviteWhatsAppUrl(params: Parameters<typeof signingInviteWhatsAppMessage>[0]): string {
  return buildWhatsAppShareUrl(signingInviteWhatsAppMessage(params))
}

export function completedReportWhatsAppMessage({
  address,
  reportKind,
  reportUrl,
}: {
  address?: string | null
  reportKind?: WhatsAppReportKind
  reportUrl: string
}): string {
  const place = address ? cleanText(address) : ''
  const label = reportKindLabel(reportKind)
  if (place) {
    return `Here is the signed ${label} for ${place} on Kivilo: ${reportUrl.trim()}`
  }
  return `Here is the signed ${label} on Kivilo: ${reportUrl.trim()}`
}

export function completedReportWhatsAppUrl(params: Parameters<typeof completedReportWhatsAppMessage>[0]): string {
  return buildWhatsAppShareUrl(completedReportWhatsAppMessage(params))
}

export function partyInviteWhatsAppMessage({
  role,
  partyName,
  partyEmail,
  address,
  appUrl = DEFAULT_APP_URL,
  loginUrl = DEFAULT_LOGIN_URL,
}: {
  role: 'LANDLORD' | 'TENANT'
  partyName: string
  partyEmail: string
  address: string
  appUrl?: string
  loginUrl?: string
}): string {
  const name = cleanText(partyName)
  const place = cleanText(address)
  const email = partyEmail.trim()
  if (role === 'LANDLORD') {
    return `Hi ${name}, I added ${place} on Kivilo. Sign in with ${email} on the Kivilo app (${appUrl}) or at ${loginUrl} to see it under Homes I own.`
  }
  return `Hi ${name}, I added your tenancy at ${place} on Kivilo. Sign in with ${email} on the Kivilo app (${appUrl}) or at ${loginUrl} to see it under Homes I rent.`
}

export function partyInviteWhatsAppUrl(params: Parameters<typeof partyInviteWhatsAppMessage>[0]): string {
  return buildWhatsAppShareUrl(partyInviteWhatsAppMessage(params))
}

function formatStatutoryAdvertiserBlock({
  country,
  agentName,
  agentCea,
  whatsappNumber,
  agencyName,
  agencyLicence,
  agencyPhone,
}: {
  country?: string | null
  agentName?: string | null
  agentCea?: string | null
  whatsappNumber?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
}): string | null {
  const isMy = country === 'MY'
  const cleanName = agentName ? cleanText(agentName) : ''
  const cleanCea = formatAgentRegistrationTag(agentCea, country) ?? ''
  const cleanPhone = whatsappNumber ? cleanText(whatsappNumber) : ''
  const cleanAgency = agencyName ? cleanText(agencyName) : ''
  const cleanLicence = formatAgencyLicenceTag(agencyLicence, country) ?? ''
  const cleanOffice = isMy && agencyPhone ? `Office ${cleanText(agencyPhone)}` : ''

  const parts = [
    cleanName || null,
    cleanCea || null,
    cleanPhone || null,
    cleanAgency || null,
    cleanLicence || null,
    cleanOffice || null,
  ].filter((part): part is string => Boolean(part))

  return parts.length > 0 ? parts.join(' | ') : null
}

export function listingBlastWhatsAppMessage({
  address,
  listingUrl,
  title,
  listingType,
  country,
  agentName,
  agentCea,
  whatsappNumber,
  agencyName,
  agencyLicence,
  agencyPhone,
}: {
  address: string
  listingUrl: string
  title?: string | null
  listingType?: string | null
  country?: string | null
  agentName?: string | null
  agentCea?: string | null
  whatsappNumber?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
}): string {
  const place = cleanText(address)
  const heading = title ? cleanText(title) : ''
  const prefix =
    listingType === 'SALE'
      ? 'For sale'
      : listingType === 'RENT'
        ? 'For rent'
        : 'Property listing'
  const subject =
    heading && heading.toLowerCase() !== place.toLowerCase()
      ? `${heading} (${place})`
      : place
  const base = `${prefix}: ${subject}. View photos, floor plan and full details on Kivilo: ${listingUrl.trim()}`
  const advertiserBlock = formatStatutoryAdvertiserBlock({
    country,
    agentName,
    agentCea,
    whatsappNumber,
    agencyName,
    agencyLicence,
    agencyPhone,
  })
  return advertiserBlock ? `${base} Advertised by: ${advertiserBlock}.` : base
}

export function listingBlastWhatsAppUrl(params: Parameters<typeof listingBlastWhatsAppMessage>[0]): string {
  return buildWhatsAppShareUrl(listingBlastWhatsAppMessage(params))
}
