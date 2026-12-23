export const FLOOR_LEVELS = [
  'GROUND',
  'LOW_FLOOR',
  'MID_FLOOR',
  'HIGH_FLOOR',
  'PENTHOUSE',
] as const

export type FloorLevel = (typeof FLOOR_LEVELS)[number]

export type AuthoritySource = 'FORM_3' | 'FORM_7' | 'EXTERNAL_SIGNED' | null

export type PreflightSeverity = 'BLOCK' | 'WARN'

export type PreflightIssue = {
  id: string
  severity: PreflightSeverity
  field: string
  message: string
  suggestion?: string
}

export type ListingPreflightResult = {
  ready: boolean
  hasBlocker: boolean
  identityComplete: boolean
  missingIdentityFields: string[]
  authorityVerified: boolean
  authoritySource: AuthoritySource
  portalOriginalsCount: number
  stagedPhotosCount: number
  issues: PreflightIssue[]
}

export type CeaAuthorityAgreementInput = {
  formCode: string
  status: string
  completedAt?: Date | string | null
  updatedAt?: Date | string | null
  commencementDate?: Date | string | null
  expiryDate?: Date | string | null
}

export type ListingComplianceInput = {
  country: string
  listingType?: string | null
  propertyType?: string | null
  propertyUnit?: string | null
  hideUnitNumber?: boolean
  title?: string | null
  description?: string | null
  agentName?: string | null
  agentCea?: string | null
  whatsappNumber?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
  authorityConfirmedAt?: Date | string | null
  authorityEndedAt?: Date | string | null
  ceaAgreements?: CeaAuthorityAgreementInput[]
  portalOriginalsCount?: number
  stagedPhotosCount?: number
  allowStagedOnPortals?: boolean
  now?: Date
}

const SG_CEA_REGEX = /^[RP]\d{6}[A-Z]$/i
const SG_LICENCE_REGEX = /^[LW]\d{6,7}[A-Z]?$/i
const MY_REN_REGEX = /^(?:REN|REA|PEA)\s*-?\s*\d{4,6}$/i
const MY_FIRM_REGEX = /^(?:V?E(?:PM)?)\s*\(\d\)\s*\d{3,5}$/i

const EXTERNAL_URL_REGEX =
  /(?:https?:\/\/[^\s,;)>\]]+|\bwww\.[^\s,;)>\]]+|\b(?:kivilo\.app|wa\.me|t\.me|bit\.ly|tinyurl\.com|linktr\.ee|instagram\.com|facebook\.com|fb\.com|youtube\.com|youtu\.be|tiktok\.com|propertyguru\.com(?:\.sg|\.my)?|99\.co|edgeprop\.(?:sg|my)|iproperty\.com\.my|mudah\.my)(?:\/[^\s,;)>\]]*)?)/gi

const PHONE_NUMBER_REGEX =
  /(?:\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,3}|(?<![\d$,.])\b[689]\d{3}[\s.-]?\d{4}\b(?!\d)|(?<![\d$,.])\b0[1-9]\d?[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b(?!\d))/g

const UNIT_WITH_PREFIX_REGEX =
  /\b(?:unit|apt|apartment|suite)\s*#?(?:[A-Za-z0-9]{1,3}-)?[A-Za-z]?\d{1,3}[A-Za-z]?-\d{1,4}[A-Za-z]?\b/gi

const HASH_UNIT_REGEX = /#(?:[A-Za-z0-9]{1,3}-)?[A-Za-z]?\d{1,3}[A-Za-z]?-\d{1,4}[A-Za-z]?\b/g

const THREE_SEGMENT_UNIT_REGEX =
  /(^|[\s,(])[A-Za-z]\d?-\d{1,3}-\d{1,4}[A-Za-z]?(?=$|[\s,.)!?;:])/g

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function explicitUnitCandidates(explicitUnit?: string | null): string[] {
  const trimmed = explicitUnit?.trim()
  if (!trimmed) return []
  const candidates: string[] = []
  if (trimmed.length >= 3 || /^#[A-Za-z0-9]/.test(trimmed)) {
    candidates.push(trimmed)
  }
  const stripped = trimmed
    .replace(/^(?:unit|apt|apartment|suite)\s*/i, '')
    .replace(/^#+/, '')
    .trim()
  if (
    stripped &&
    stripped !== trimmed &&
    (stripped.length >= 3 || (stripped.length >= 2 && /[-/]/.test(stripped)))
  ) {
    candidates.push(stripped)
  }
  return candidates
}

export function formatAgentRegistrationTag(
  raw: string | null | undefined,
  country?: string | null,
): string | null {
  const clean = raw?.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  if (country === 'MY') {
    return /^(?:REN|REA|PEA)(?:[\s-]|\d)/i.test(clean) ? clean : `REN ${clean}`
  }
  return /^CEA\b/i.test(clean) ? clean : `CEA ${clean}`
}

export function formatAgencyLicenceTag(
  raw: string | null | undefined,
  country?: string | null,
): string | null {
  const clean = raw?.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  if (country === 'MY') return clean
  return /^Licence\b/i.test(clean) ? clean : `Licence ${clean}`
}

export function floorLevelLabel(level?: string | null): string | null {
  switch (level) {
    case 'GROUND':
      return 'Ground Floor'
    case 'LOW_FLOOR':
      return 'Low Floor'
    case 'MID_FLOOR':
      return 'Mid Floor'
    case 'HIGH_FLOOR':
      return 'High Floor'
    case 'PENTHOUSE':
      return 'Penthouse'
    default:
      return null
  }
}

export function cleanForbiddenPunctuation(text: string): string {
  return text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s*\u2013\s*/g, ' to ')
    .replace(/\s*--\s*/g, ', ')
    .replace(/\u00b7/g, ',')
}

export function containsPrivateUnitNumber(
  text: string | null | undefined,
  explicitUnit?: string | null,
): boolean {
  if (!text) return false
  HASH_UNIT_REGEX.lastIndex = 0
  if (HASH_UNIT_REGEX.test(text)) {
    HASH_UNIT_REGEX.lastIndex = 0
    return true
  }
  HASH_UNIT_REGEX.lastIndex = 0

  UNIT_WITH_PREFIX_REGEX.lastIndex = 0
  if (UNIT_WITH_PREFIX_REGEX.test(text)) {
    UNIT_WITH_PREFIX_REGEX.lastIndex = 0
    return true
  }
  UNIT_WITH_PREFIX_REGEX.lastIndex = 0

  THREE_SEGMENT_UNIT_REGEX.lastIndex = 0
  if (THREE_SEGMENT_UNIT_REGEX.test(text)) {
    THREE_SEGMENT_UNIT_REGEX.lastIndex = 0
    return true
  }
  THREE_SEGMENT_UNIT_REGEX.lastIndex = 0

  for (const candidate of explicitUnitCandidates(explicitUnit)) {
    const escaped = escapeRegex(candidate)
    const boundaryPattern = new RegExp(`(?:^|[\\s,(\\[#])${escaped}(?=$|[\\s,.)\\]!?;:])`, 'i')
    if (boundaryPattern.test(text)) return true
  }
  return false
}

export function maskUnitFromText(
  text: string,
  explicitUnit?: string | null,
): string {
  let out = text
    .replace(UNIT_WITH_PREFIX_REGEX, '')
    .replace(HASH_UNIT_REGEX, '')
    .replace(THREE_SEGMENT_UNIT_REGEX, '$1')

  for (const candidate of explicitUnitCandidates(explicitUnit)) {
    const escaped = escapeRegex(candidate)
    out = out.replace(
      new RegExp(`(^|[\\s,(\\[#])${escaped}(?=$|[\\s,.)\\]!?;:])`, 'gi'),
      '$1',
    )
  }

  return out
    .replace(/[ \t]+([,.;!?])/g, '$1')
    .replace(/,[ \t]*,/g, ',')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/^[ \t]*,[ \t]*/gm, '')
    .replace(/[ \t]*,[ \t]*$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function publicMarketingAddress(
  property: {
    line1: string
    unit?: string | null
    postalCode: string
    country: string
  },
  options: {
    hideUnitNumber?: boolean | null
    floorLevel?: string | null
  } = {},
): string {
  const hideUnitNumber = options.hideUnitNumber !== false
  const floorText = floorLevelLabel(options.floorLevel)
  const rawLine1 = cleanForbiddenPunctuation(property.line1).trim()
  const safeLine1 = hideUnitNumber
    ? maskUnitFromText(rawLine1, property.unit)
    : rawLine1
  const unitPart = !hideUnitNumber && property.unit?.trim()
    ? cleanForbiddenPunctuation(property.unit.trim())
    : null
  const postalPart =
    property.country === 'MY'
      ? `${property.postalCode} Malaysia`
      : `Singapore ${property.postalCode}`

  return [unitPart, safeLine1, floorText, postalPart]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(', ')
}

export function sanitizePortalDescription(
  text: string | null | undefined,
  options: { hideUnitNumber?: boolean; unit?: string | null } = {},
): string {
  if (!text) return ''
  let out = cleanForbiddenPunctuation(text)
    .replace(EXTERNAL_URL_REGEX, '')
    .replace(PHONE_NUMBER_REGEX, '')

  if (options.hideUnitNumber !== false) {
    out = maskUnitFromText(out, options.unit)
  }

  return out
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]+/g, ' ')
        .replace(/\s+([,.;!?])/g, '$1')
        .replace(/,\s*,+/g, ',')
        .replace(/^(?:call|whatsapp|contact|visit|see)\s*(?:me\s*)?(?:at|on)?\s*[:.]?\s*$/i, '')
        .trim(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function sanitizePortalHeadline(
  title: string | null | undefined,
  options: { hideUnitNumber?: boolean; unit?: string | null; maxLength?: number } = {},
): string {
  const maxLength = options.maxLength ?? 100
  const cleaned = sanitizePortalDescription(title, options)
    .replace(/\n+/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
  if (cleaned.length <= maxLength) return cleaned
  return cleaned.slice(0, maxLength).trimEnd()
}

function toCalendarDay(value: Date | string): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10)
  }
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10)
}

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (value == null) return null
  const parsed = value instanceof Date ? value : new Date(value)
  const ms = parsed.getTime()
  return Number.isNaN(ms) ? null : ms
}

function singaporeCalendarDay(now = new Date()): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function isCeaAgreementInForce(
  agreement: CeaAuthorityAgreementInput,
  options: {
    country?: string | null
    listingType?: string | null
    authorityEndedAt?: Date | string | null
    now?: Date
  } = {},
): boolean {
  const country = options.country ?? 'SG'
  const listingType = options.listingType ?? 'RENT'
  if (country !== 'SG' || listingType !== 'RENT') return false
  if (agreement.status !== 'COMPLETED') return false
  if (agreement.formCode !== 'FORM_3' && agreement.formCode !== 'FORM_7') return false

  if (options.authorityEndedAt != null) {
    const endedAtMs = toTimestamp(options.authorityEndedAt)
    if (endedAtMs != null) {
      const completedMs = toTimestamp(agreement.completedAt)
      const updatedMs = toTimestamp(agreement.updatedAt)
      if (completedMs == null || completedMs <= endedAtMs) return false
      if (updatedMs != null && updatedMs <= endedAtMs) return false
    }
  }

  const today = singaporeCalendarDay(options.now ?? new Date())
  if (agreement.commencementDate != null) {
    const startDay = toCalendarDay(agreement.commencementDate)
    if (!startDay || startDay > today) return false
  }
  if (agreement.expiryDate != null) {
    const expiryDay = toCalendarDay(agreement.expiryDate)
    if (!expiryDay || expiryDay < today) return false
  }
  return true
}

export function resolveAuthoritySource(
  ceaAgreements: CeaAuthorityAgreementInput[] = [],
  authorityConfirmedAt?: Date | string | null,
  options: {
    country?: string | null
    listingType?: string | null
    authorityEndedAt?: Date | string | null
    now?: Date
  } = {},
): AuthoritySource {
  const valid = ceaAgreements.filter((agreement) =>
    isCeaAgreementInForce(agreement, options),
  )
  if (valid.some((agreement) => agreement.formCode === 'FORM_7')) return 'FORM_7'
  if (valid.some((agreement) => agreement.formCode === 'FORM_3')) return 'FORM_3'
  if (authorityConfirmedAt) return 'EXTERNAL_SIGNED'
  return null
}

type BannedClaimRule = {
  id: string
  pattern: RegExp
  message: string
  suggestion: string
}

const BANNED_CLAIM_RULES: readonly BannedClaimRule[] = [
  {
    id: 'banned_claim_king',
    pattern: /\b(?:king|queen)\s+of\s+(?:d\d{1,2}|district\s*\d{1,2}|[a-z]+\s+d\d{1,2})\b/i,
    message: 'Unverified superlative title ("King of District") is prohibited in property ads.',
    suggestion: 'Remove the superlative claim and state factual property highlights instead.',
  },
  {
    id: 'banned_claim_specialist',
    pattern: /\b(?:specialist|expert)\b/i,
    message: 'Unverified "Specialist" or "Expert" claims are restricted under CEA and BOVAEP advertising rules.',
    suggestion: 'Remove "Specialist" or "Expert" from the listing copy.',
  },
  {
    id: 'banned_claim_rank',
    pattern: /(?:#\s*1|no\.?\s*1|number\s+(?:1|one))\s+(?:agent|realtor|salesperson|negotiator|producer|broker)\b/i,
    message: 'Unverified "#1 agent" ranking claims are prohibited without official substantiation.',
    suggestion: 'Remove ranking claims from the listing copy.',
  },
  {
    id: 'banned_claim_guaranteed_return',
    pattern: /\bguaranteed\s+(?:returns?|yields?|rental|income|profit|roi)\b/i,
    message: 'Guaranteed return or yield promises are prohibited in property advertisements.',
    suggestion: 'Remove guaranteed return language and quote factual historical figures only if verified.',
  },
  {
    id: 'banned_claim_risk_free',
    pattern: /\brisk[\s-]+free\b/i,
    message: 'Risk-free investment claims are prohibited in property advertisements.',
    suggestion: 'Remove "risk-free" from the listing copy.',
  },
  {
    id: 'banned_claim_no_cobroke',
    pattern: /\bno\s+co[\s-]?brok(?:e|ing|ers?)\b/i,
    message: '"No co-broke" wording breaches industry co-broking rules unless explicitly instructed by the client.',
    suggestion: 'Remove "no co-broke" wording from the advertisement.',
  },
  {
    id: 'banned_claim_no_agents',
    pattern: /\bno\s+agents?\b/i,
    message: '"No agents" wording restricts co-broking and violates portal and CEA guidelines.',
    suggestion: 'Remove "no agents" from the listing copy.',
  },
]

const ALWAYS_BANNED_DISCRIMINATORY_REGEX =
  /\b(?:no\s+prc|no\s+indians?|no\s+malays?|no\s+chinese)\b/i

const CONTEXTUAL_RACE_PHRASE_REGEX =
  /\b(?:chinese\s+only|indian\s+only|malay\s+only|locals?\s+only)\b/i

const HDB_QUOTA_ALLOWLIST_REGEX =
  /\b(?:ethnic\s+integration\s+policy|eip|non[\s-]citizen\s+quota|nc\s+quota|all\s+races\s+eligible)\b/i

function detectDiscriminatoryPhrasing(
  text: string,
  options: { country?: string | null; propertyType?: string | null } = {},
): boolean {
  const allowHdbQuotaException =
    options.country === 'SG' && options.propertyType === 'HDB'
  const segments = text.split(/[\n.!?]+/)
  for (const segment of segments) {
    const trimmed = segment.trim()
    if (!trimmed) continue
    if (ALWAYS_BANNED_DISCRIMINATORY_REGEX.test(trimmed)) {
      return true
    }
    if (CONTEXTUAL_RACE_PHRASE_REGEX.test(trimmed)) {
      if (!allowHdbQuotaException || !HDB_QUOTA_ALLOWLIST_REGEX.test(trimmed)) {
        return true
      }
    }
  }
  return false
}

export function runListingPreflight(input: ListingComplianceInput): ListingPreflightResult {
  const isMy = input.country === 'MY'
  const issues: PreflightIssue[] = []
  const missingIdentityFields: string[] = []

  const agentName = input.agentName?.trim() || ''
  const agentCea = input.agentCea?.trim() || ''
  const whatsappNumber = input.whatsappNumber?.trim() || ''
  const agencyName = input.agencyName?.trim() || ''
  const agencyLicence = input.agencyLicence?.trim() || ''
  const agencyPhone = input.agencyPhone?.trim() || ''

  const requireField = (field: string, value: string, message: string, suggestion: string) => {
    if (!value) {
      missingIdentityFields.push(field)
      issues.push({
        id: `missing_${field}`,
        severity: 'BLOCK',
        field,
        message,
        suggestion,
      })
    }
  }

  requireField(
    'agentName',
    agentName,
    'Add your registered name before publishing.',
    'Enter your full name as registered with your estate agency.',
  )
  requireField(
    'agentCea',
    agentCea,
    isMy
      ? 'Add your BOVAEP REN, REA, or PEA tag number before publishing.'
      : 'Add your CEA registration number before publishing.',
    isMy ? 'Example: REN12345.' : 'Example: R012345A.',
  )
  requireField(
    'whatsappNumber',
    whatsappNumber,
    'Add your mobile contact number before publishing.',
    isMy ? 'Example: +60 12 345 6789.' : 'Example: +65 9123 4567.',
  )
  requireField(
    'agencyName',
    agencyName,
    isMy
      ? 'Add your real estate firm name before publishing.'
      : 'Add your estate agent (agency) name before publishing.',
    'Set your agency name in Settings or on this listing.',
  )
  requireField(
    'agencyLicence',
    agencyLicence,
    isMy
      ? 'Add your firm registration number (E / VE / VEPM) before publishing.'
      : 'Add your estate agent licence number before publishing.',
    isMy ? 'Example: E(1)1234.' : 'Example: L3008022J.',
  )

  if (isMy) {
    requireField(
      'agencyPhone',
      agencyPhone,
      'Add your firm office phone number before publishing (required under MEAS 6.2).',
      'Example: +60 3 2123 4567.',
    )
  }

  if (agentCea) {
    if (!isMy && !SG_CEA_REGEX.test(agentCea)) {
      issues.push({
        id: 'malformed_agent_cea',
        severity: 'WARN',
        field: 'agentCea',
        message: `CEA registration "${agentCea}" does not match the standard SG format.`,
        suggestion: 'Use 1 letter (R or P), 6 digits, and 1 check letter, such as R012345A.',
      })
    } else if (isMy && !MY_REN_REGEX.test(agentCea)) {
      issues.push({
        id: 'malformed_agent_cea',
        severity: 'WARN',
        field: 'agentCea',
        message: `Registration tag "${agentCea}" does not match the standard MY REN/REA/PEA format.`,
        suggestion: 'Use REN, REA, or PEA followed by your registration digits, such as REN12345.',
      })
    }
  }

  if (agencyLicence) {
    if (!isMy && !SG_LICENCE_REGEX.test(agencyLicence)) {
      issues.push({
        id: 'malformed_agency_licence',
        severity: 'WARN',
        field: 'agencyLicence',
        message: `Agency licence "${agencyLicence}" does not match the standard SG format.`,
        suggestion: 'Use L or W followed by 6 to 7 digits and an optional check letter, such as L3008022J.',
      })
    } else if (isMy && !MY_FIRM_REGEX.test(agencyLicence)) {
      issues.push({
        id: 'malformed_agency_licence',
        severity: 'WARN',
        field: 'agencyLicence',
        message: `Firm registration "${agencyLicence}" does not match the standard BOVAEP format.`,
        suggestion: 'Use a firm registration such as E(1)1234 or VE(1)0123.',
      })
    }
  }

  const listingType = input.listingType ?? 'RENT'
  const authoritySource = resolveAuthoritySource(
    input.ceaAgreements ?? [],
    input.authorityConfirmedAt ?? null,
    {
      country: input.country,
      listingType,
      authorityEndedAt: input.authorityEndedAt ?? null,
      now: input.now,
    },
  )
  const authorityVerified = authoritySource !== null
  if (!authorityVerified) {
    issues.push({
      id: 'missing_owner_authority',
      severity: 'BLOCK',
      field: 'authority',
      message: isMy
        ? 'Confirm written owner authority to market this property before publishing.'
        : listingType === 'SALE'
          ? 'Confirm signed written owner authority to market this sale property before publishing.'
          : 'Complete a CEA Form 3 or Form 7 landlord agreement, or confirm signed external owner authority before publishing.',
      suggestion: 'Tick the owner authority confirmation once you hold signed written consent.',
    })
  }

  const title = input.title ?? ''
  const description = input.description ?? ''
  const combinedCopy = [title, description].filter(Boolean).join('\n')

  if (combinedCopy) {
    for (const rule of BANNED_CLAIM_RULES) {
      const inTitle = rule.pattern.test(title)
      const inDesc = rule.pattern.test(description)
      if (inTitle || inDesc) {
        issues.push({
          id: rule.id,
          severity: 'BLOCK',
          field: inTitle ? 'title' : 'description',
          message: rule.message,
          suggestion: rule.suggestion,
        })
      }
    }

    const discriminationOptions = {
      country: input.country,
      propertyType: input.propertyType,
    }
    if (detectDiscriminatoryPhrasing(combinedCopy, discriminationOptions)) {
      issues.push({
        id: 'discriminatory_phrasing',
        severity: 'BLOCK',
        field: detectDiscriminatoryPhrasing(title, discriminationOptions) ? 'title' : 'description',
        message: 'Discriminatory race or nationality wording is prohibited in property ads.',
        suggestion:
          'Remove race or nationality restrictions. For Singapore HDB flats, state only official HDB Ethnic Integration Policy (EIP) or Non-Citizen Quota eligibility.',
      })
    }

    EXTERNAL_URL_REGEX.lastIndex = 0
    const urlInTitle = EXTERNAL_URL_REGEX.test(title)
    EXTERNAL_URL_REGEX.lastIndex = 0
    const urlInDesc = EXTERNAL_URL_REGEX.test(description)
    EXTERNAL_URL_REGEX.lastIndex = 0
    if (urlInTitle || urlInDesc) {
      issues.push({
        id: 'external_url_in_copy',
        severity: 'WARN',
        field: urlInTitle ? 'title' : 'description',
        message: 'External links are rejected by portals like PropertyGuru and 99.co.',
        suggestion: 'Links are removed automatically in portal copy, or remove them from the description.',
      })
    }

    PHONE_NUMBER_REGEX.lastIndex = 0
    const phoneInTitle = PHONE_NUMBER_REGEX.test(title)
    PHONE_NUMBER_REGEX.lastIndex = 0
    const phoneInDesc = PHONE_NUMBER_REGEX.test(description)
    PHONE_NUMBER_REGEX.lastIndex = 0
    if (phoneInTitle || phoneInDesc) {
      issues.push({
        id: 'phone_in_copy',
        severity: 'WARN',
        field: phoneInTitle ? 'title' : 'description',
        message: 'Phone numbers in listing descriptions are flagged by portals.',
        suggestion: 'Phone numbers are removed automatically in portal copy.',
      })
    }

    if (input.hideUnitNumber !== false) {
      const unitInTitle = containsPrivateUnitNumber(title, input.propertyUnit)
      const unitInDesc = containsPrivateUnitNumber(description, input.propertyUnit)
      if (unitInTitle || unitInDesc) {
        issues.push({
          id: 'private_unit_number_in_copy',
          severity: 'WARN',
          field: unitInTitle ? 'title' : 'description',
          message: 'Exact unit number found in marketing copy while unit privacy is enabled.',
          suggestion: 'Remove the unit number and show Floor Level (such as High Floor) instead.',
        })
      }
    }
  }

  const portalOriginalsCount = input.portalOriginalsCount ?? 0
  const stagedPhotosCount = input.stagedPhotosCount ?? 0

  if (input.allowStagedOnPortals && stagedPhotosCount > 0) {
    issues.push({
      id: 'staged_photos_on_portals',
      severity: 'WARN',
      field: 'portalPhotos',
      message: 'Virtually staged photos are included in the portal photo set.',
      suggestion: 'Check portal rules on staged images and keep unwatermarked originals ready.',
    })
  }

  const hasBlocker = issues.some((issue) => issue.severity === 'BLOCK')
  const identityComplete = missingIdentityFields.length === 0

  return {
    ready: !hasBlocker,
    hasBlocker,
    identityComplete,
    missingIdentityFields,
    authorityVerified,
    authoritySource,
    portalOriginalsCount,
    stagedPhotosCount,
    issues,
  }
}
