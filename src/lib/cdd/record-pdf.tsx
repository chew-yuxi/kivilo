/* eslint-disable jsx-a11y/alt-text */
import { createHash } from 'node:crypto'
import { Document, Font, Image, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer'
import { addendumHash } from '@/lib/addenda'
import { db } from '@/lib/db'
import { reportBranding } from '@/lib/report-agent'
import { createDownloadUrl, uploadBytes } from '@/lib/storage'
import { caseInScope, caseReference, currentBeneficialOwners } from './cases'
import {
  acknowledgementFor,
  ACTING_CAPACITY_LABELS,
  CEA_PMLPFTF_REGULATIONS,
  ENTITY_TYPE_LABELS,
  RED_FLAG_IMPORTANT_NOTE,
  RED_FLAG_INDICATORS,
  screeningChecklistQuestions,
} from './cea-forms'
import { decryptIdNumber, maskIdNumber } from './crypto'
import { CddStateError } from './errors'
import { signatureDataUrlProblem } from './particulars-rules'
import { completedRecord } from './review'
import {
  RISK_QUESTIONS,
  type RedFlagsInput,
  type StoredEnhancedDetails,
  type StoredOngoingReview,
} from './risk'

/// The official CEA PMLPFTF 30 June 2025 compliance pack PDF for a completed due-diligence
/// case: what an agent shows CEA or their agency's compliance officer. Everything it prints
/// comes from the locked rows, and it recomputes the case's SHA-256 fingerprint from them,
/// so the file proves whether the record it describes is unchanged. Full identity numbers
/// are decrypted strictly on the server for this official CEA submission pack, while API
/// responses and UI views remain masked.

Font.registerHyphenationCallback((word) => [word])

const TIME_ZONE = 'Asia/Singapore'
const when = new Intl.DateTimeFormat('en-SG', { dateStyle: 'medium', timeStyle: 'short', timeZone: TIME_ZONE })
const day = new Intl.DateTimeFormat('en-SG', { dateStyle: 'long', timeZone: 'UTC' })

const EVENTS: Record<string, string> = {
  STARTED: 'Deal started',
  REQUEST_SENT: 'Form emailed to the client',
  PARTICULARS_SUBMITTED: 'Particulars received',
  PARTICULARS_REJECTED: 'Particulars sent back for correction',
  SCREENED: 'Screened',
  SCREENING_FAILED: 'Screening could not run, retried',
  ID_SIGHTED: 'Original ID seen',
  MATCH_DECIDED: 'Possible match decided',
  RISK_ASSESSED: 'Risk assessed',
  RISK_APPROVAL_RESET: 'Prior approval cleared after reassessment',
  RISK_APPROVED: 'Higher-risk case approved by designated officer',
  RISK_NOT_APPROVED: 'Higher-risk case not approved by designated officer',
  ONGOING_EA_REVIEWED: 'Estate Agent ongoing review recorded',
  COMPLETED: 'Completed and locked',
}
const SOURCES: Record<string, string> = {
  UN: 'UN Security Council Consolidated List',
  SG: 'Terrorism (Suppression of Financing) Act, First Schedule',
  PEP: 'Politically exposed persons, Dilisense',
}
const PROPERTY_TYPE_LABELS: Record<string, string> = {
  HDB: 'HDB flat/room',
  PRIVATE_NON_LANDED: 'Condo / Private non-landed',
  LANDED: 'Landed Property',
  COMMERCIAL: 'Commercial / Others',
}
const PURPOSE_LABELS: Record<string, string> = {
  OWN_STAY: 'Own Stay',
  INVESTMENT: 'Investment',
  OTHERS: 'Others',
}

type StoredEntityDetails = {
  entityName?: string
  registrationNumberMasked?: string
  registeredAddress?: string
  principalBusinessAddress?: string | null
  telephone?: string | null
  email?: string | null
  incorporationDate?: string
  countryOfIncorporation?: string
  businessActivity?: string
  entityType?: string
  entityTypeOther?: string | null
  representativeAuthorised?: boolean
  representativeName?: string | null
  seniorManagementAreBeneficialOwners?: boolean
  seniorManagement?: Array<{
    designation: string
    fullName: string
    idType?: string | null
    idNumberEncrypted?: string | null
    idNumberMasked?: string | null
    idNumberDisplay?: string | null
    nationality: string
  }>
  beneficialOwnerExtras?: Array<{
    legalName: string
    address?: string | null
    occupation?: string | null
  }>
}

type StoredOnBehalfOfDetails = {
  authorised?: boolean
  name?: string | null
  idType?: string | null
  idNumberEncrypted?: string | null
  idNumberLast4?: string | null
  idNumberDisplay?: string | null
  dateOfBirth?: string | null
  entityName?: string | null
  registrationNumberEncrypted?: string | null
  registrationNumberLast4?: string | null
  registrationNumberMasked?: string | null
  registrationNumberDisplay?: string | null
  nationality?: string | null
  address?: string | null
  occupation?: string | null
  notes?: string | null
}

type StoredDeclaringResSnapshot = {
  id?: string
  name?: string
  ceaRegistration?: string | null
  agencyName?: string | null
  agencyLicence?: string | null
}

/// Detects characters outside basic Latin/WinAnsi so callers know whether a bundled
/// Unicode font is needed for full glyph coverage in Helvetica PDFs.
export function containsNonWinAnsi(value: string): boolean {
  return /[^\u0009\u000A\u000D\u0020-\u00FF\u2018\u2019\u201C\u201D\u2022]/u.test(value)
}

type ListVersionEntry = {
  source: string
  publishedAt: string | null
  checksum: string
  fetchedAt: string
  cached?: boolean
}

export type CddRecordModel = Awaited<ReturnType<typeof cddRecordModel>>

function safeSignatureDataUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  return signatureDataUrlProblem(trimmed) === null ? trimmed : null
}

function formatIdLabel(idType: string, idNumber: string) {
  const prefix =
    idType === 'PASSPORT'
      ? 'Passport'
      : idType === 'COMPANY_REGISTRATION'
        ? 'UEN/Reg No.'
        : idType
  return `${prefix} ${idNumber}`
}

function resolveFullIdNumber(
  encrypted: string | null | undefined,
  last4: string | null | undefined,
  maskedFallback?: string | null,
): string | null {
  if (encrypted) return decryptIdNumber(encrypted)
  if (maskedFallback) return maskedFallback
  return last4 ? maskIdNumber(last4) : null
}

function formatSources(listVersions: unknown) {
  const versions = Array.isArray(listVersions) ? (listVersions as ListVersionEntry[]) : []
  return versions.map((version) => {
    const fetched = new Date(version.fetchedAt)
    const checkedLabel = Number.isNaN(fetched.getTime()) ? 'Checked on file' : `Checked ${when.format(fetched)}`
    const versionText = version.publishedAt ? `Published ${version.publishedAt.slice(0, 10)}` : checkedLabel
    return {
      name: SOURCES[version.source] ?? version.source,
      version: version.cached ? `${versionText} (24h cached)` : versionText,
      fingerprint: version.checksum.slice(0, 12),
    }
  })
}

export async function cddRecordModel(caseId: string, agentId: string) {
  const scoped = await caseInScope(caseId, agentId)
  if (scoped.status !== 'COMPLETE') throw new CddStateError('Only a completed due diligence has a record to download')
  const found = await db.cddCase.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      agent: { select: { name: true, branding: true } },
      agency: { select: { name: true, updatedAt: true, branding: true } },
      property: { select: { line1: true, unit: true, postalCode: true, type: true } },
      tenancy: { select: { monthlyRent: true, monthlyRentEntered: true, property: { select: { line1: true, unit: true, postalCode: true, type: true } } } },
      particulars: true,
      riskAssessment: true,
      screeningRuns: { orderBy: { ranAt: 'desc' }, include: { candidates: { orderBy: { score: 'desc' } } } },
      events: { orderBy: { createdAt: 'asc' } },
    },
  })
  const completed = found.events.findLast((event) => event.kind === 'COMPLETED')!
  const completedDetail =
    completed.detail && typeof completed.detail === 'object' && !Array.isArray(completed.detail)
      ? (completed.detail as {
          snapshotFrozen?: boolean
          agentName?: string | null
          ceaRegistration?: string | null
          agencyName?: string | null
          agencyLicence?: string | null
          propertyAddress?: string | null
          propertyType?: string | null
          isHdb?: boolean
          monthlyRental?: string | null
          completedByName?: string | null
          assessedByName?: string | null
          approvedByName?: string | null
          approvingDesignation?: string | null
          actorNames?: Record<string, string> | null
          completionSnapshot?: {
            actorNames?: Record<string, string> | null
          } | null
        })
      : null
  const frozenActorNames = (() => {
    const raw = completedDetail?.completionSnapshot?.actorNames ?? completedDetail?.actorNames
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    return raw as Record<string, unknown>
  })()
  const recomputed = addendumHash(await completedRecord(db, caseId, completed.actorId!))
  const candidateDeciderIds = found.screeningRuns.flatMap((run) =>
    run.candidates.map((candidate) => candidate.decidedById),
  )
  const actorIds = found.events
    .map((event) => event.actorId)
    .concat([
      found.agentId,
      found.riskAssessment?.approvedById ?? null,
      found.riskAssessment?.assessedById ?? null,
      found.particulars?.idSightedById ?? null,
      found.particulars?.submittedById ?? null,
      ...candidateDeciderIds,
    ])
    .filter((id): id is string => Boolean(id))
  const peopleRows = await db.stakeholder.findMany({
    where: { id: { in: [...new Set(actorIds)] } },
    select: { id: true, name: true, branding: true },
  })
  const people = new Map(peopleRows.map((person) => [person.id, person.name]))
  const peopleById = new Map(peopleRows.map((person) => [person.id, person]))
  const name = (id: string | null | undefined) => {
    if (!id) return 'Unknown'
    const frozen = frozenActorNames?.[id]
    if (typeof frozen === 'string' && frozen.length > 0) return frozen
    return people.get(id) ?? 'Unknown'
  }
  const branding = reportBranding({
    reportAgentFrozen: true,
    reportAgent: found.agent,
    reportAgency: found.agency,
    tenancy: { agent: null, agency: null },
  })
  const p = found.particulars!
  const activeBos = await currentBeneficialOwners(caseId, p.kind, db)
  const currentRuns = found.screeningRuns.filter((run) => run.ranAt >= p.submittedAt)
  const primaryRun = currentRuns.find((run) => run.beneficialOwnerId === null)
  if (!primaryRun) throw new CddStateError('The client has not been screened yet. Screen them first')
  const primaryEarlierRuns = currentRuns.filter((run) => run.beneficialOwnerId === null).length - 1
  const risk = found.riskAssessment!
  const answers = risk.answers as Record<string, boolean | string | null>
  const redFlags = (risk.redFlags as RedFlagsInput | null) ?? null
  const rawEnhanced = (risk.enhancedDetails as StoredEnhancedDetails | null) ?? null
  const authoritativeApproval =
    risk.approvedById &&
    risk.approvedAt &&
    rawEnhanced?.approval?.approved === true &&
    (!rawEnhanced.approval.approverId || rawEnhanced.approval.approverId === risk.approvedById)
      ? {
          ...rawEnhanced.approval,
          approverSignatureDataUrl: safeSignatureDataUrl(rawEnhanced.approval.approverSignatureDataUrl),
        }
      : null
  const enhancedDetails: StoredEnhancedDetails | null = rawEnhanced
    ? { ...rawEnhanced, approval: authoritativeApproval }
    : null
  const ongoingReview = (risk.ongoingReview as StoredOngoingReview | null) ?? null
  const rawEntityDetails = (p.entityDetails as StoredEntityDetails | null) ?? null
  const entityDetails: StoredEntityDetails | null = rawEntityDetails
    ? {
        ...rawEntityDetails,
        seniorManagement: rawEntityDetails.seniorManagement?.map((sm) => {
          const { idNumberEncrypted, ...restSm } = sm
          return {
            ...restSm,
            idNumberDisplay: resolveFullIdNumber(idNumberEncrypted, null, sm.idNumberMasked),
          }
        }),
      }
    : null
  const rawOnBehalfOf = (p.onBehalfOfDetails as StoredOnBehalfOfDetails | null) ?? null
  const onBehalfOf: StoredOnBehalfOfDetails | null = rawOnBehalfOf
    ? (() => {
        const { idNumberEncrypted, registrationNumberEncrypted, ...restObo } = rawOnBehalfOf
        return {
          ...restObo,
          idNumberDisplay: resolveFullIdNumber(idNumberEncrypted, rawOnBehalfOf.idNumberLast4),
          registrationNumberDisplay: resolveFullIdNumber(
            registrationNumberEncrypted,
            rawOnBehalfOf.registrationNumberLast4,
            rawOnBehalfOf.registrationNumberMasked,
          ),
        }
      })()
    : null
  const prop = found.tenancy?.property ?? found.property
  const livePropertyAddress = prop
    ? [[prop.unit, prop.line1].filter(Boolean).join(' '), `Singapore ${prop.postalCode}`].join(', ')
    : null
  const livePropertyTypeLabel = prop ? (PROPERTY_TYPE_LABELS[prop.type] ?? prop.type) : null
  const liveMonthlyRental =
    enhancedDetails?.monthlyRental ||
    (found.tenancy?.monthlyRentEntered !== false && found.tenancy?.monthlyRent
      ? `S$${found.tenancy.monthlyRent.toString()}`
      : null)

  const frozenAgency =
    completedDetail?.agencyName !== undefined
      ? completedDetail.agencyName
      : (branding?.agencyName ?? null)
  const frozenAgencyLicence =
    completedDetail?.agencyLicence !== undefined
      ? completedDetail.agencyLicence
      : (branding?.agencyLicence ?? null)
  const frozenAgent =
    completedDetail?.agentName ||
    (found.agent.name && found.agent.name !== 'Deleted user' ? found.agent.name : null) ||
    found.agent.name
  const frozenCeaRegistration =
    completedDetail?.ceaRegistration !== undefined
      ? completedDetail.ceaRegistration
      : (branding?.ceaRegistration ?? null)
  const propertyAddress =
    completedDetail?.propertyAddress !== undefined ? completedDetail.propertyAddress : livePropertyAddress
  const propertyTypeLabel =
    completedDetail?.propertyType !== undefined ? completedDetail.propertyType : livePropertyTypeLabel
  const isHdb = completedDetail?.isHdb !== undefined ? Boolean(completedDetail.isHdb) : prop?.type === 'HDB'
  const monthlyRental =
    completedDetail?.monthlyRental !== undefined ? completedDetail.monthlyRental : liveMonthlyRental

  const storedDeclaring =
    risk.declaringResSnapshot && typeof risk.declaringResSnapshot === 'object' && !Array.isArray(risk.declaringResSnapshot)
      ? (risk.declaringResSnapshot as StoredDeclaringResSnapshot)
      : null
  const assessorPerson = peopleById.get(risk.assessedById)
  const assessorBranding = assessorPerson
    ? reportBranding({
        reportAgentFrozen: true,
        reportAgent: assessorPerson,
        reportAgency: found.agency,
        tenancy: { agent: null, agency: null },
      })
    : null
  const declaringRes = storedDeclaring?.name
    ? {
        name: storedDeclaring.name,
        ceaRegistration: storedDeclaring.ceaRegistration ?? null,
        agencyName: storedDeclaring.agencyName ?? null,
        agencyLicence: storedDeclaring.agencyLicence ?? null,
      }
    : risk.assessedById === found.agentId
      ? {
          name: frozenAgent,
          ceaRegistration: frozenCeaRegistration,
          agencyName: frozenAgency,
          agencyLicence: frozenAgencyLicence,
        }
      : {
          name: completedDetail?.assessedByName || name(risk.assessedById),
          ceaRegistration: assessorBranding?.ceaRegistration ?? null,
          agencyName: assessorBranding?.agencyName ?? frozenAgency,
          agencyLicence: assessorBranding?.agencyLicence ?? frozenAgencyLicence,
        }

  const formatMatches = (candidates: typeof primaryRun.candidates) =>
    candidates.map((candidate) => ({
      source: SOURCES[candidate.source] ?? candidate.source,
      sourceCode: candidate.source,
      reference: candidate.reference,
      name: candidate.matchedName,
      score: Math.round(candidate.score * 100),
      decision:
        candidate.decision === 'CONFIRMED_MATCH'
          ? 'Confirmed: same person'
          : candidate.decision === 'NOT_A_MATCH'
            ? 'Not the same person'
            : 'Pending review',
      confirmed: candidate.decision === 'CONFIRMED_MATCH',
      reason: candidate.reason ?? '',
      decided: candidate.decidedAt ? `${name(candidate.decidedById)}, ${when.format(candidate.decidedAt)}` : '',
    }))

  const boScreenings = activeBos.map((bo, index) => {
    const boRun = currentRuns.find((run) => run.beneficialOwnerId === bo.id) ?? null
    const legacyExtras = entityDetails?.beneficialOwnerExtras ?? []
    const indexedExtra = legacyExtras[index]
    const legacyFallback =
      bo.address == null &&
      bo.occupation == null &&
      bo.ordinal === 0 &&
      indexedExtra &&
      (!indexedExtra.legalName ||
        indexedExtra.legalName.trim().toLowerCase() === bo.legalName.trim().toLowerCase())
        ? indexedExtra
        : undefined
    return {
      id: bo.id,
      legalName: bo.legalName,
      idLabel: formatIdLabel(bo.idType, decryptIdNumber(bo.idNumberEncrypted)),
      nationality: bo.nationality,
      dateOfBirth: bo.dateOfBirth ? day.format(bo.dateOfBirth) : 'Not given',
      ownershipPercent: bo.ownershipPercent !== null ? `${Number(bo.ownershipPercent)}%` : null,
      pepDeclared: bo.pepDeclared,
      address: bo.address ?? legacyFallback?.address ?? null,
      occupation: bo.occupation ?? legacyFallback?.occupation ?? null,
      ranAt: boRun?.ranAt ?? null,
      sources: boRun ? formatSources(boRun.listVersions) : [],
      matches: boRun ? formatMatches(boRun.candidates) : [],
    }
  })

  const allLatestCandidates = [
    ...primaryRun.candidates,
    ...activeBos.flatMap((bo) => currentRuns.find((run) => run.beneficialOwnerId === bo.id)?.candidates ?? []),
  ]
  const hasConfirmedTsofa = allLatestCandidates.some((c) => c.source === 'SG' && c.decision === 'CONFIRMED_MATCH')
  const hasConfirmedUn = allLatestCandidates.some((c) => c.source === 'UN' && c.decision === 'CONFIRMED_MATCH')
  const hasConfirmedPep = allLatestCandidates.some((c) => c.source === 'PEP' && c.decision === 'CONFIRMED_MATCH')
  const anyRedFlagYes = Boolean(redFlags?.indicators && Object.values(redFlags.indicators).some(Boolean))
  const q1Yes = Boolean(answers.pep || p.pepDeclared || hasConfirmedPep)
  const q2Yes = risk.level === 'HIGHER' || anyRedFlagYes
  const q3Yes = Boolean(answers.highRiskCountry)
  const q4Yes = hasConfirmedTsofa
  const q5Yes = hasConfirmedUn
  const q6Value =
    redFlags?.exemptionOrder === 'YES'
      ? 'Yes'
      : redFlags?.exemptionOrder === 'NO'
        ? 'No'
        : q4Yes || q5Yes
          ? 'No'
          : 'N/A'

  const section1Checklist = screeningChecklistQuestions(found.partyRelation).map((item) => {
    const result =
      item.no === 1
        ? q1Yes ? 'Yes' : 'No'
        : item.no === 2
          ? q2Yes ? 'Yes' : 'No'
          : item.no === 3
            ? q3Yes ? 'Yes' : 'No'
            : item.no === 4
              ? q4Yes ? 'Yes' : 'No'
              : item.no === 5
                ? q5Yes ? 'Yes' : 'No'
                : q6Value
    return { ...item, result }
  })

  const flaggedRedFlags = RED_FLAG_INDICATORS.filter((rf) => redFlags?.indicators?.[rf.code] === true).map((rf) => ({
    no: rf.no,
    text: found.partyRelation === 'UNREPRESENTED_COUNTERPARTY' ? rf.ucpText : rf.text,
  }))
  const checkedRedFlagCount = redFlags?.indicators ? Object.keys(redFlags.indicators).length : 0

  return {
    reference: caseReference(found.id),
    version: found.version,
    partyRelation: found.partyRelation,
    renewedFromReference: found.renewedFromCaseId ? caseReference(found.renewedFromCaseId) : null,
    completedAt: found.completedAt!,
    completedBy: completedDetail?.completedByName || name(completed.actorId),
    contentHash: found.contentHash ?? null,
    verified: Boolean(found.contentHash) && recomputed === found.contentHash,
    agency: frozenAgency,
    agencyLicence: frozenAgencyLicence,
    agent: frozenAgent,
    ceaRegistration: frozenCeaRegistration,
    clientRole: found.clientRole === 'LANDLORD' ? 'Landlord' : 'Tenant',
    property: propertyAddress,
    propertyType: propertyTypeLabel,
    isHdb,
    monthlyRental,
    acknowledgement: acknowledgementFor(found.partyRelation),
    client: {
      kind: p.kind,
      legalName: p.legalName,
      id: formatIdLabel(p.idType, decryptIdNumber(p.idNumberEncrypted)),
      nationality: p.nationality,
      dateOfBirth: p.dateOfBirth ? day.format(p.dateOfBirth) : 'Not given',
      address: p.address,
      occupation: p.occupation ?? 'Not stated',
      actingCapacity: ACTING_CAPACITY_LABELS[p.actingCapacity] ?? p.actingCapacity,
      onBehalfOf,
      entityDetails,
      signatureDataUrl: safeSignatureDataUrl(p.clientSignatureDataUrl),
      pep: p.pepDeclared ? `Declared: ${p.pepDetails ?? 'Yes'}` : 'None declared',
      submittedInPerson: p.submittedInPerson,
      obtained: p.submittedInPerson
        ? `Taken in person by ${name(p.submittedById)}`
        : 'Sent by the client through their own signed-in account',
      submittedAt: p.submittedAt,
      idSeen: p.idSightedAt ? `${name(p.idSightedById)}, ${when.format(p.idSightedAt)}` : 'Not recorded',
    },
    beneficialOwners: boScreenings,
    screening: {
      ranAt: primaryRun.ranAt,
      earlierRuns: Math.max(0, primaryEarlierRuns),
      sources: formatSources(primaryRun.listVersions),
      matches: formatMatches(primaryRun.candidates),
      section1Checklist,
    },
    risk: {
      version: risk.checklistVersion,
      levelCode: risk.level,
      level: risk.level === 'HIGHER' ? 'Higher risk' : 'Standard risk',
      answers: RISK_QUESTIONS.map((question) => ({ question: question.text, answer: answers[question.key] ? 'Yes' : 'No' })),
      sourceOfFunds: typeof answers.sourceOfFunds === 'string' ? answers.sourceOfFunds : null,
      redFlags,
      flaggedRedFlags,
      checkedRedFlagCount,
      enhancedDetails,
      ongoingReview,
      resSignatureDataUrl: safeSignatureDataUrl(risk.resSignatureDataUrl),
      declaringRes,
      assessed: `${declaringRes.name}, ${when.format(risk.assessedAt)}`,
      assessedAt: risk.assessedAt,
      approvedById: risk.approvedById,
      approvedBy: completedDetail?.approvedByName || (risk.approvedById ? name(risk.approvedById) : null),
      approvedAt: risk.approvedAt,
    },
    trail: found.events.map((event) => ({
      at: event.createdAt,
      what: EVENTS[event.kind] ?? event.kind,
      by: event.actorId ? name(event.actorId) : 'Kivilo',
    })),
  }
}

const INK = '#111827'
const MUTED = '#6b7280'
const RULE = '#e5e7eb'
const GREEN = '#047857'
const RED = '#b91c1c'
const AMBER = '#92400e'
const SOFT_BG = '#f9fafb'

// No `lineHeight` on the page style: in @react-pdf 4.9 it stops the page numbers drawing.
const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 52, paddingHorizontal: 42, fontFamily: 'Helvetica', fontSize: 8.5, color: INK },
  footer: { position: 'absolute', bottom: 22, left: 42, right: 42, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: MUTED, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 5 },
  eyebrow: { fontSize: 8, color: MUTED, letterSpacing: 0.8, textTransform: 'uppercase' },
  title: { fontSize: 16, fontFamily: 'Helvetica-Bold', marginTop: 4 },
  subtitle: { fontSize: 8, color: MUTED, marginTop: 2 },
  section: { marginTop: 14 },
  heading: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', marginBottom: 5, paddingBottom: 3, borderBottomWidth: 0.75, borderBottomColor: INK },
  subheading: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginTop: 8, marginBottom: 4, color: INK },
  row: { flexDirection: 'row', paddingVertical: 2.5, borderBottomWidth: 0.5, borderBottomColor: RULE },
  label: { width: 148, color: MUTED },
  value: { flex: 1 },
  bold: { fontFamily: 'Helvetica-Bold' },
  small: { fontSize: 7.5, color: MUTED },
  card: { marginTop: 5, padding: 7, borderWidth: 0.75, borderColor: RULE, borderRadius: 4 },
  box: { marginTop: 6, padding: 8, backgroundColor: SOFT_BG, borderWidth: 0.75, borderColor: RULE, borderRadius: 4 },
  tableHeader: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 0.75, borderBottomColor: INK, backgroundColor: SOFT_BG },
  tableRow: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 0.5, borderBottomColor: RULE },
  rfHeader: { flexDirection: 'row', paddingVertical: 2, borderBottomWidth: 0.75, borderBottomColor: INK, backgroundColor: SOFT_BG, fontSize: 7.2 },
  rfRow: { flexDirection: 'row', paddingVertical: 1.5, borderBottomWidth: 0.4, borderBottomColor: RULE, fontSize: 7.2 },
  sigImage: { height: 42, maxWidth: 180, objectFit: 'contain', objectPosition: 'left', marginTop: 4 },
})

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row} wrap={value.length > 250}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.value}>{value}</Text>
    </View>
  )
}

function OnBehalfOfRows({ details }: { details: StoredOnBehalfOfDetails }) {
  const resolvedReg =
    details.registrationNumberDisplay ||
    details.registrationNumberMasked ||
    (details.registrationNumberLast4 ? maskIdNumber(details.registrationNumberLast4) : null)
  const resolvedIdValue =
    details.idNumberDisplay ||
    (details.idNumberLast4 ? maskIdNumber(details.idNumberLast4) : null)
  const resolvedId = resolvedIdValue
    ? formatIdLabel(details.idType ?? 'ID', resolvedIdValue)
    : null
  return (
    <>
      <Row
        label="Authorised to act on behalf"
        value={details.authorised === true ? 'Yes' : details.authorised === false ? 'No' : 'Not stated'}
      />
      {details.entityName && <Row label="Principal entity name" value={details.entityName} />}
      {details.name && <Row label="Principal full name" value={details.name} />}
      {resolvedReg && <Row label="Principal UEN / Reg. No." value={resolvedReg} />}
      {resolvedId && <Row label="Principal identity document" value={resolvedId} />}
      {details.nationality && <Row label="Principal nationality" value={details.nationality} />}
      {details.dateOfBirth && <Row label="Principal date of birth" value={details.dateOfBirth} />}
      {details.occupation && <Row label="Principal occupation" value={details.occupation} />}
      {details.address && <Row label="Principal address" value={details.address} />}
      {details.notes && <Row label="Acting on behalf notes" value={details.notes} />}
    </>
  )
}

export function CddRecordDocument({ model }: { model: CddRecordModel }) {
  const m = model
  const isUcp = m.partyRelation === 'UNREPRESENTED_COUNTERPARTY'
  const isEntity = m.client.kind === 'ENTITY'
  const isHigherRisk = m.risk.levelCode === 'HIGHER'
  const hasOngoing = Boolean(m.risk.ongoingReview || m.renewedFromReference)

  const formPackCodes = isUcp
    ? [isEntity ? 'Form U2' : 'Form U1', 'Form U5', ...(isHigherRisk ? ['Form U6'] : []), ...(hasOngoing ? ['Form D'] : [])]
    : [isEntity ? 'Form A2' : 'Form A1', 'Form B', ...(isHigherRisk ? ['Form C'] : []), ...(hasOngoing ? ['Form D'] : [])]
  const annexLabel = isUcp ? 'Annex G (UCPDD)' : 'Annex F (CDD)'
  const docTitle = isUcp ? 'Unrepresented counterparty due diligence record' : 'Customer due diligence record'

  const e = m.client.entityDetails
  const ecdd = m.risk.enhancedDetails
  const ongoing = m.risk.ongoingReview
  const hasAuthoritativeApproval = Boolean((m.risk.approvedById || m.risk.approvedBy) && m.risk.approvedAt)
  const approval = hasAuthoritativeApproval && ecdd?.approval?.approved === true ? ecdd.approval : null
  const clientSigUrl = safeSignatureDataUrl(m.client.signatureDataUrl)
  const resSigUrl = safeSignatureDataUrl(m.risk.resSignatureDataUrl)
  const approverSigUrl = safeSignatureDataUrl(approval?.approverSignatureDataUrl)
  const declaringRes = m.risk.declaringRes ?? {
    name: m.agent,
    ceaRegistration: m.ceaRegistration,
    agencyName: m.agency,
    agencyLicence: m.agencyLicence,
  }
  const hashLabel = m.contentHash ?? 'Unverified'
  const shortHash = m.contentHash ? m.contentHash.slice(0, 16) : 'Unverified'
  const allRedFlags = RED_FLAG_INDICATORS.map((rf) => {
    const val = m.risk.redFlags?.indicators?.[rf.code]
    return {
      no: rf.no,
      text: isUcp ? rf.ucpText : rf.text,
      status: val === true ? 'Yes' : val === false ? 'No' : 'Not reviewed',
    }
  })

  let sectionNum = 1
  const nextSection = () => sectionNum++

  return (
    <Document title={`${docTitle} ${m.reference}`} author={m.agency ?? m.agent}>
      <Page size="A4" style={s.page}>
        <Text style={s.eyebrow}>
          {m.agency ?? 'Kivilo'}{m.agencyLicence ? `, Licence ${m.agencyLicence}` : ''}
        </Text>
        <Text style={s.title}>{docTitle}</Text>
        <Text style={s.subtitle}>
          {annexLabel}: {formPackCodes.join(' + ')} under the {CEA_PMLPFTF_REGULATIONS}
        </Text>

        <View style={s.section}>
          <Row label="Reference" value={`${m.reference}, version ${m.version}`} />
          <Row label="Completed" value={`${when.format(m.completedAt)} by ${m.completedBy}`} />
          <Row label="RES Name & Reg. No." value={[m.agent, m.ceaRegistration && `CEA ${m.ceaRegistration}`].filter(Boolean).join(', ')} />
          {m.agency && <Row label="Estate Agent" value={[m.agency, m.agencyLicence && `Licence ${m.agencyLicence}`].filter(Boolean).join(', ')} />}
          <Row label="Relationship" value={isUcp ? 'Unrepresented Counterparty (UCP)' : 'Client (client-agent relationship established)'} />
          <Row label={isUcp ? 'UCP is a' : 'RES is representing'} value={m.clientRole} />
          {m.property && <Row label="Address of Property" value={m.property} />}
          {m.propertyType && (
            <Row
              label="Type of Property"
              value={m.isHdb ? `${m.propertyType} (Note: HDB residential rental)` : m.propertyType}
            />
          )}
          {m.renewedFromReference && <Row label="Prior CDD Reference" value={m.renewedFromReference} />}
        </View>

        <View style={s.section}>
          <Text style={s.heading} minPresenceAhead={48}>
            {nextSection()}. {isUcp
              ? (isEntity ? 'Form U2: Unrepresented counterparty particulars (Entity / Legal Arrangement)' : 'Form U1: Unrepresented counterparty particulars (Individual)')
              : (isEntity ? 'Form A2: Customer particulars (Entity / Legal Arrangement)' : 'Form A1: Customer particulars (Individual)')}
          </Text>

          {isEntity && e ? (
            <>
              <Text style={s.subheading}>Section 1: Information on Entity / Legal Arrangement</Text>
              <Row label="Representative authorised" value={e.representativeAuthorised ? 'Yes' : 'No'} />
              {e.representativeName && <Row label="Authorised representative" value={e.representativeName} />}
              <Row label="Full name of entity (ACRA)" value={e.entityName ?? m.client.legalName} />
              <Row label="UEN / Registration No." value={m.client.id} />
              <Row
                label="Type of entity"
                value={
                  e.entityType === 'OTHERS' && e.entityTypeOther
                    ? `Others: ${e.entityTypeOther}`
                    : (e.entityType ? ENTITY_TYPE_LABELS[e.entityType as keyof typeof ENTITY_TYPE_LABELS] ?? e.entityType : 'Entity')
                }
              />
              {e.incorporationDate && <Row label="Date of incorporation" value={e.incorporationDate} />}
              <Row label="Country of incorporation" value={e.countryOfIncorporation ?? m.client.nationality} />
              <Row label="Main business activity" value={e.businessActivity ?? m.client.occupation} />
              <Row label="Registered office address" value={e.registeredAddress ?? m.client.address} />
              {e.principalBusinessAddress && <Row label="Principal business address" value={e.principalBusinessAddress} />}
              {e.telephone && <Row label="Telephone number" value={e.telephone} />}
              {e.email && <Row label="Email address" value={e.email} />}

              <Text style={s.subheading}>Section 2: Particulars of Senior Management Personnel</Text>
              <Row
                label="Senior management are BOs"
                value={e.seniorManagementAreBeneficialOwners ? 'Yes' : 'No'}
              />
              {(e.seniorManagement ?? []).length === 0 ? (
                <Text style={s.small}>No additional senior management entries listed.</Text>
              ) : (
                (e.seniorManagement ?? []).map((sm, idx) => (
                  <View key={idx} style={s.card} wrap={false}>
                    <Text style={s.bold}>Person {idx + 1}: {sm.fullName} ({sm.designation})</Text>
                    <Text style={s.small}>
                      Nationality: {sm.nationality}
                      {(sm.idNumberDisplay ?? sm.idNumberMasked)
                        ? `, ID: ${sm.idType ?? 'ID'} ${sm.idNumberDisplay ?? sm.idNumberMasked}`
                        : ''}
                    </Text>
                  </View>
                ))
              )}

              <Text style={s.subheading}>Section 3: Particulars of Beneficial Owner(s)</Text>
              {m.beneficialOwners.map((bo, idx) => (
                <View key={bo.id} style={s.card} wrap={false}>
                  <Text style={s.bold}>Beneficial Owner {idx + 1}: {bo.legalName}</Text>
                  <Text style={s.small}>
                    ID: {bo.idLabel}, DOB: {bo.dateOfBirth}, Nationality: {bo.nationality}
                    {bo.ownershipPercent ? `, Ownership: ${bo.ownershipPercent}` : ''}
                  </Text>
                  {(bo.address || bo.occupation) && (
                    <Text style={s.small}>
                      {[bo.occupation && `Occupation: ${bo.occupation}`, bo.address && `Address: ${bo.address}`].filter(Boolean).join(', ')}
                    </Text>
                  )}
                  <Text style={s.small}>PEP Declared: {bo.pepDeclared ? 'Yes' : 'No'}</Text>
                </View>
              ))}
              {m.client.onBehalfOf && (
                <>
                  <Text style={s.subheading}>Acting on Behalf Details</Text>
                  <Row label="Acting capacity" value={m.client.actingCapacity} />
                  <OnBehalfOfRows details={m.client.onBehalfOf} />
                </>
              )}
            </>
          ) : (
            <>
              <Row label="Full name (as per ID)" value={m.client.legalName} />
              <Row label="Identity document" value={m.client.id} />
              <Row label="Date of birth" value={m.client.dateOfBirth} />
              <Row label="Nationality" value={m.client.nationality} />
              <Row label="Occupation" value={m.client.occupation} />
              <Row label="Residential address" value={m.client.address} />
              <Row label="Acting capacity" value={m.client.actingCapacity} />
              {m.client.onBehalfOf && <OnBehalfOfRows details={m.client.onBehalfOf} />}
              <Row label="Public position" value={m.client.pep} />
            </>
          )}

          <Row label="How obtained" value={`${m.client.obtained}, ${when.format(m.client.submittedAt)}`} />

          <View style={s.box} wrap={false}>
            <Text style={[s.bold, { marginBottom: 4 }]}>
              {isUcp
                ? (isEntity ? 'Section 4: Unrepresented Counterparty’s Acknowledgement and Declaration' : "Unrepresented Counterparty's Acknowledgement")
                : (isEntity ? 'Section 4: Client’s Acknowledgement and Declaration' : "Client's Acknowledgement")}
            </Text>
            <Text style={{ marginBottom: 3 }}>{m.acknowledgement[0]}</Text>
            <Text style={{ marginBottom: 6 }}>{m.acknowledgement[1]}</Text>
            <Row label="Name" value={isEntity ? (e?.representativeName || m.client.legalName) : m.client.legalName} />
            <Row label="Date" value={when.format(m.client.submittedAt)} />
            {clientSigUrl ? (
              <View style={{ marginTop: 4 }}>
                <Text style={s.small}>Signature:</Text>
                <Image src={clientSigUrl} style={s.sigImage} />
              </View>
            ) : (
              <Row
                label="Signature"
                value={
                  m.client.submittedInPerson
                    ? 'Particulars taken in person by RES (signature not captured on device)'
                    : 'Acknowledged electronically via signed-in account'
                }
              />
            )}
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.heading} minPresenceAhead={48}>{nextSection()}. Identity verification</Text>
          <Row label="Original document seen by" value={m.client.idSeen} />
        </View>

        <View style={s.section} break>
          <Text style={s.heading} minPresenceAhead={48}>
            {nextSection()}. {isUcp ? 'Form U5: Risk determination and screening checklist' : 'Form B: Risk determination and screening checklist'}
          </Text>
          <Row label="Screening performed on" value={`${m.client.legalName} (${m.client.id})`} />

          <Text style={s.subheading}>
            {isUcp
              ? 'Section 1: Check Against Lists on Terrorist Designation and Designated Individuals and Entities'
              : 'Section 1: Check for PEPs and Lists on Terrorist Designation and Designated Individuals and Entities'}
          </Text>
          <View style={s.tableHeader} wrap={false}>
            <Text style={[s.bold, { width: 22 }]}>No.</Text>
            <Text style={[s.bold, { flex: 1, paddingRight: 6 }]}>Description</Text>
            <Text style={[s.bold, { width: 42 }]}>Result</Text>
            <Text style={[s.bold, { width: 155 }]}>Follow-Up</Text>
          </View>
          {m.screening.section1Checklist.map((item) => (
            <View key={item.no} style={s.tableRow} wrap={false}>
              <Text style={{ width: 22 }}>{item.no}</Text>
              <Text style={{ flex: 1, paddingRight: 6 }}>{item.description}</Text>
              <Text style={[s.bold, { width: 42, color: item.result === 'Yes' ? RED : INK }]}>{item.result}</Text>
              <Text style={[s.small, { width: 155 }]}>{item.followUp}</Text>
            </View>
          ))}

          <Text style={s.subheading}>Automated Screening Runs & List Versions</Text>
          <Row
            label="Primary subject screened"
            value={`${when.format(m.screening.ranAt)}${m.screening.earlierRuns ? `, ${m.screening.earlierRuns} earlier run(s) superseded` : ''}`}
          />
          {m.screening.sources.map((source) => (
            <View key={source.name} style={s.row} wrap={false}>
              <View style={s.value}>
                <Text style={s.bold}>{source.name}</Text>
                <Text style={s.small}>{source.version}, version fingerprint {source.fingerprint}</Text>
              </View>
            </View>
          ))}
          {m.screening.matches.length === 0 ? (
            <Text style={{ marginTop: 5, color: GREEN }}>No possible match on any source.</Text>
          ) : (
            m.screening.matches.map((match) => (
              <View key={match.reference} style={s.card} wrap={false}>
                <Text style={s.bold}>{match.name} ({match.score}% name similarity)</Text>
                <Text style={s.small}>{match.source}, {match.reference}</Text>
                <Text style={{ marginTop: 3, color: match.confirmed ? RED : INK }}>
                  {match.decision}: {match.reason}
                </Text>
                <Text style={s.small}>Decided by {match.decided}</Text>
              </View>
            ))
          )}

          {m.beneficialOwners.map((bo, idx) => (
            <View key={bo.id} style={s.card}>
              <View wrap={false}>
                <Text style={s.bold}>Beneficial Owner {idx + 1} Screening: {bo.legalName} ({bo.idLabel})</Text>
                <Text style={s.small}>
                  {bo.ranAt ? `Screened ${when.format(bo.ranAt)}` : 'Not screened'}
                </Text>
                {bo.sources.map((src) => (
                  <Text key={src.name} style={s.small}>
                    {src.name}: {src.version}, fingerprint {src.fingerprint}
                  </Text>
                ))}
              </View>
              {!bo.ranAt ? (
                <Text style={{ marginTop: 3, color: AMBER }}>Screening not completed for this subject.</Text>
              ) : bo.matches.length === 0 ? (
                <Text style={{ marginTop: 3, color: GREEN }}>No possible match on any source.</Text>
              ) : (
                bo.matches.map((match) => (
                  <View key={match.reference} style={{ marginTop: 4 }} wrap={false}>
                    <Text style={s.bold}>{match.name} ({match.score}% name similarity)</Text>
                    <Text style={s.small}>{match.source}, {match.reference}</Text>
                    <Text style={{ color: match.confirmed ? RED : INK }}>
                      {match.decision}: {match.reason}
                    </Text>
                    <Text style={s.small}>Decided by {match.decided}</Text>
                  </View>
                ))
              )}
            </View>
          ))}

          <Text style={s.subheading}>Section 2: Core Risk Factors & Red Flag Indicators</Text>
          {m.risk.answers.map((answer) => (
            <View key={answer.question} style={s.row} wrap={false}>
              <Text style={s.value}>{answer.question}</Text>
              <Text style={[s.bold, { width: 40, textAlign: 'right' }]}>{answer.answer}</Text>
            </View>
          ))}
          <Text style={s.subheading}>CEA Annex A Red Flag Indicators (All 29 Indicators)</Text>
          {m.risk.checkedRedFlagCount > 0 && (
            <Row
              label="Red Flag Summary"
              value={
                m.risk.flaggedRedFlags.length === 0
                  ? `${m.risk.checkedRedFlagCount} of 29 indicator(s) reviewed, none flagged`
                  : `${m.risk.flaggedRedFlags.length} of ${m.risk.checkedRedFlagCount} reviewed indicator(s) flagged Yes`
              }
            />
          )}
          <View style={s.rfHeader} wrap={false}>
            <Text style={[s.bold, { width: 20 }]}>No.</Text>
            <Text style={[s.bold, { flex: 1, paddingRight: 6 }]}>Red Flag Indicator</Text>
            <Text style={[s.bold, { width: 52, textAlign: 'right' }]}>Status</Text>
          </View>
          {allRedFlags.map((rf) => (
            <View key={rf.no} style={s.rfRow} wrap={false}>
              <Text style={{ width: 20, color: rf.status === 'Yes' ? AMBER : MUTED }}>{rf.no}</Text>
              <Text style={{ flex: 1, paddingRight: 6, color: rf.status === 'Yes' ? AMBER : INK }}>{rf.text}</Text>
              <Text
                style={[
                  rf.status === 'Yes' ? s.bold : {},
                  { width: 52, textAlign: 'right', color: rf.status === 'Yes' ? AMBER : rf.status === 'No' ? INK : MUTED },
                ]}
              >
                {rf.status}
              </Text>
            </View>
          ))}
          <Text style={[s.small, { marginTop: 4 }]}>{RED_FLAG_IMPORTANT_NOTE}</Text>

          <Text style={s.subheading}>Section 3: RES Risk Determination and Declaration</Text>
          <Row label="Result" value={m.risk.level} />
          {m.risk.redFlags?.strConsidered !== undefined && (
            <Row label="STR Considered" value={m.risk.redFlags.strConsidered ? 'Yes' : 'No'} />
          )}
          {m.risk.redFlags?.strFiled !== undefined && (
            <Row label="STR Filed (SONAR)" value={m.risk.redFlags.strFiled ? 'Yes' : 'No'} />
          )}
          {m.risk.redFlags?.riskConclusion && (
            <Row label="Reasons for Conclusion" value={m.risk.redFlags.riskConclusion} />
          )}
          {m.risk.sourceOfFunds && <Row label="Source of funds" value={m.risk.sourceOfFunds} />}
          <Row label="Assessed by" value={`${m.risk.assessed}, checklist ${m.risk.version}`} />
          <View style={s.box} wrap={false}>
            <Text>
              I, {declaringRes.name} (RES Name), {declaringRes.ceaRegistration ?? 'N/A'} (Registration No.), declare that the above
              information provided are true, accurate and complete to the best of my knowledge and understanding.
            </Text>
            <View style={{ marginTop: 4 }}>
              <Row label="Estate Agent Name" value={declaringRes.agencyName ?? 'Personal practice'} />
              <Row label="Date of Completion" value={when.format(m.risk.assessedAt)} />
              {m.risk.redFlags?.submittedToEaAt && (
                <Row label="Date of Submitting to EA" value={m.risk.redFlags.submittedToEaAt} />
              )}
            </View>
            {resSigUrl && (
              <View style={{ marginTop: 4 }}>
                <Text style={s.small}>Signature of RES:</Text>
                <Image src={resSigUrl} style={s.sigImage} />
              </View>
            )}
          </View>
        </View>

        {isHigherRisk && (
          <View style={s.section}>
            <Text style={s.heading} minPresenceAhead={48}>
              {nextSection()}. {isUcp ? 'Form U6: Enhanced due diligence on unrepresented counterparty' : 'Form C: Enhanced customer due diligence (ECDD)'}
            </Text>

            <Text style={s.subheading}>Section A: Transaction Details</Text>
            <Row label="Property Address" value={m.property ?? 'Not linked yet'} />
            {m.monthlyRental && <Row label="Monthly Rental" value={m.monthlyRental} />}
            <Row
              label="Purpose of Transaction"
              value={
                ecdd?.transactionPurpose === 'OTHERS' && ecdd.transactionPurposeOther
                  ? `Others: ${ecdd.transactionPurposeOther}`
                  : ecdd?.transactionPurpose
                    ? (PURPOSE_LABELS[ecdd.transactionPurpose] ?? ecdd.transactionPurpose)
                    : 'Not stated'
              }
            />

            <Text style={s.subheading}>Section B: Source of Funds (For This Transaction)</Text>
            {ecdd?.totalTransactionAmount && <Row label="Total Transaction Amount" value={ecdd.totalTransactionAmount} />}
            <Row
              label="Primary source of funds"
              value={
                ecdd?.sourceOfFundsCategories?.length
                  ? ecdd.sourceOfFundsCategories.join(', ')
                  : (m.risk.sourceOfFunds ?? 'Recorded in assessment')
              }
            />
            {ecdd?.sourceOfFundsLoanInstitution && <Row label="Loan Bank / Institution" value={ecdd.sourceOfFundsLoanInstitution} />}
            {ecdd?.sourceOfFundsOther && <Row label="Other source of funds" value={ecdd.sourceOfFundsOther} />}
            {ecdd?.sourceOfFundsDocuments?.length ? (
              <Row
                label="Supporting Documents"
                value={ecdd.sourceOfFundsDocuments.join(', ')}
              />
            ) : null}
            {ecdd?.sourceOfFundsBankStatementMonths && (
              <Row label="Bank Statement Period" value={ecdd.sourceOfFundsBankStatementMonths} />
            )}
            {ecdd?.sourceOfFundsDocumentsOther && (
              <Row label="Other Supporting Documents" value={ecdd.sourceOfFundsDocumentsOther} />
            )}

            <Text style={s.subheading}>Section C: Source of Wealth (Overall Financial Profile)</Text>
            {ecdd?.estimatedNetWorth && <Row label="Estimated Total Net Worth" value={ecdd.estimatedNetWorth} />}
            <Row
              label="Primary sources of wealth"
              value={ecdd?.sourceOfWealthCategories?.length ? ecdd.sourceOfWealthCategories.join(', ') : 'Not stated'}
            />
            {ecdd?.sourceOfWealthCompany && <Row label="Business Company" value={ecdd.sourceOfWealthCompany} />}
            {ecdd?.sourceOfWealthInvestmentType && <Row label="Investment Type" value={ecdd.sourceOfWealthInvestmentType} />}
            {ecdd?.sourceOfWealthOther && <Row label="Other source of wealth" value={ecdd.sourceOfWealthOther} />}
            {ecdd?.sourceOfWealthDocuments?.length ? (
              <Row label="Supporting Documents" value={ecdd.sourceOfWealthDocuments.join(', ')} />
            ) : null}
            {ecdd?.sourceOfWealthDocumentsOther && (
              <Row label="Other Supporting Documents" value={ecdd.sourceOfWealthDocumentsOther} />
            )}
            <Text style={[s.small, { marginTop: 4 }]}>
              {isUcp
                ? 'Note: To consider terminating the transaction if unable to establish source of income and lodging an STR.'
                : 'Note: To consider terminating the transaction if unable to establish source of income and source of wealth and lodging an STR.'}
            </Text>

            <Text style={s.subheading}>Section D: Prior Approval from Designated Officer</Text>
            <Text style={[s.small, { marginBottom: 4 }]}>
              {isUcp
                ? 'RES must obtain approval from a designated officer of estate agent before continuing to facilitate the entering of an agreement by the client with a higher-risk unrepresented counterparty.'
                : 'RES must obtain approval from a designated officer of the estate agent before establishing/continuing the business relationship with a higher-risk client.'}
            </Text>
            <Row
              label="Basis for High-Risk Rating"
              value={ecdd?.highRiskBasis || m.risk.redFlags?.riskConclusion || m.risk.level}
            />
            <Row
              label="RES Recommendation"
              value={
                ecdd?.resRecommendation === 'RECOMMENDED'
                  ? 'Recommended to proceed'
                  : ecdd?.resRecommendation === 'NOT_RECOMMENDED'
                    ? 'Not recommended to proceed'
                    : 'Not stated'
              }
            />
            {ecdd?.resRecommendationReason && <Row label="Reasons" value={ecdd.resRecommendationReason} />}
            <Row
              label="Estate Agent Approval"
              value={hasAuthoritativeApproval ? 'Approved to proceed' : 'Pending designated officer approval'}
            />
            {hasAuthoritativeApproval && (m.risk.approvedBy || approval?.approverName) && (
              <Row label="Approving Officer" value={m.risk.approvedBy ?? approval!.approverName} />
            )}
            {approval?.designation && <Row label="Designation" value={approval.designation} />}
            {hasAuthoritativeApproval && m.risk.approvedAt && (
              <Row label="Approval Date" value={when.format(m.risk.approvedAt)} />
            )}
            {approval && (
              <Row
                label="Aligns with RES recommendation"
                value={approval.alignsWithResRecommendation ? 'Yes' : 'No'}
              />
            )}
            {approval?.reason && (
              <Row label="Approving Officer Remarks" value={approval.reason} />
            )}
            {approval?.separationOfDutiesWarning && (
              <Text style={[s.small, { marginTop: 3, color: AMBER }]}>
                {approval.soleProprietor
                  ? 'Note: Risk assessment and approval were performed by the same person (sole proprietor).'
                  : 'Note: Risk assessment and approval were performed by the same person (agency owner or manager acting as both RES and approving officer).'}
              </Text>
            )}
            {approverSigUrl && (
              <View style={{ marginTop: 4 }}>
                <Text style={s.small}>Approving Officer Signature:</Text>
                <Image src={approverSigUrl} style={s.sigImage} />
              </View>
            )}
          </View>
        )}

        {hasOngoing && (
          <View style={s.section}>
            <Text style={s.heading} minPresenceAhead={48}>
              {nextSection()}. Form D: Ongoing due diligence
            </Text>
            {m.renewedFromReference && <Row label="Prior CDD Reference" value={m.renewedFromReference} />}
            <Row label="Nature of Relationship" value={ongoing?.natureOfRelationship ?? `${m.clientRole} rental renewal`} />
            {ongoing?.relationshipCommencedAt && <Row label="Date Relationship Commenced" value={ongoing.relationshipCommencedAt} />}
            {ongoing?.transactionFrequency && <Row label="Transaction Frequency" value={ongoing.transactionFrequency} />}
            {ongoing?.reviewFrequency && <Row label="Frequency of Review" value={ongoing.reviewFrequency} />}
            {ongoing?.lastReviewDate && <Row label="Last Review Date" value={ongoing.lastReviewDate} />}
            {ongoing?.nextReviewDate && <Row label="Next Review Due" value={ongoing.nextReviewDate} />}
            <Row
              label="Documents still current"
              value={
                ongoing?.informationStillCurrent === true
                  ? 'Yes'
                  : ongoing?.informationStillCurrent === false
                    ? 'No'
                    : 'Not stated'
              }
            />
            {ongoing?.changedItems?.length ? (
              <Row label="Changed Information" value={ongoing.changedItems.join(', ')} />
            ) : null}
            {ongoing?.changedDetails && <Row label="Change Details" value={ongoing.changedDetails} />}
            {ongoing?.updatedDocumentObtained !== null && ongoing?.updatedDocumentObtained !== undefined && (
              <Row
                label="Updated document obtained"
                value={ongoing.updatedDocumentObtained ? 'Yes' : 'No'}
              />
            )}
            <Row
              label="Transactions consistent"
              value={
                ongoing?.transactionsConsistent === true
                  ? 'Yes'
                  : ongoing?.transactionsConsistent === false
                    ? 'No'
                    : 'Not stated'
              }
            />
            {ongoing?.unusualPatterns && <Row label="Unusual Patterns Identified" value={ongoing.unusualPatterns} />}
            {ongoing?.actionsTaken && <Row label="Actions Taken" value={ongoing.actionsTaken} />}
            {ongoing?.resFollowUpAction && (
              <Row
                label="RES Follow-Up Action"
                value={
                  ongoing.resFollowUpAction === 'NO_CHANGES'
                    ? "No changes to Client's Profile and no updates required. To continue monitoring."
                    : `Updates required: ${ongoing.resFollowUpDetails ?? 'See details'}`
                }
              />
            )}
            {ongoing?.eaReview && (
              <>
                <Text style={s.subheading}>Section D.4: Estate Agent Review</Text>
                <Row
                  label="Estate Agent Review"
                  value={`${ongoing.eaReview.agreesWithRes ? 'Agrees' : 'Disagrees'} with RES recommendation; Risk rating ${ongoing.eaReview.riskRatingAction.toLowerCase()}`}
                />
                {ongoing.eaReview.followUpActions && (
                  <Row label="EA Follow-Up Actions" value={ongoing.eaReview.followUpActions} />
                )}
                {ongoing.eaReview.approverName && (
                  <Row label="Approving Officer" value={ongoing.eaReview.approverName} />
                )}
                {ongoing.eaReview.designation && (
                  <Row label="Designation" value={ongoing.eaReview.designation} />
                )}
                {ongoing.eaReview.reviewedAt && (
                  <Row label="Review Date" value={ongoing.eaReview.reviewedAt} />
                )}
              </>
            )}
          </View>
        )}

        <View style={s.section}>
          <Text style={s.heading} minPresenceAhead={48}>{nextSection()}. Audit trail</Text>
          {m.trail.map((event, i) => <Row key={i} label={when.format(event.at)} value={`${event.what}, ${event.by}`} />)}
        </View>

        <View style={s.section} wrap={false}>
          <Text style={s.heading} minPresenceAhead={48}>{nextSection()}. Fingerprint</Text>
          <Text>SHA-256 of the locked record:</Text>
          <Text style={{ fontFamily: 'Courier', marginTop: 3 }}>{hashLabel}</Text>
          <Text style={{ marginTop: 6, color: m.verified ? GREEN : RED }}>
            {m.verified
              ? 'Recomputed from the stored record when this file was made: it matches, so nothing has changed since completion.'
              : 'Recomputed from the stored record when this file was made: it DOES NOT match. Report this to Kivilo.'}
          </Text>
          <Text style={[s.small, { marginTop: 8 }]}>
            Keep this record for at least five years after the completion of the estate agency work (Regulation 14,
            Estate Agents (PMLPFTF) Regulations 2021). Identity numbers are stored encrypted at rest and printed in
            full for CEA compliance submission; store and transmit this record securely under the PDPA.
          </Text>
        </View>

        <View fixed style={s.footer}>
          <Text>{m.reference}, {shortHash}, Prepared with Kivilo</Text>
          <Text fixed render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

/// Draws the record, stores it privately once on completion, and returns a ten-minute link.
export async function cddRecordPdfUrl(caseId: string, agentId: string) {
  const scoped = await caseInScope(caseId, agentId)
  if (scoped.status !== 'COMPLETE') throw new CddStateError('Only a completed due diligence has a record to download')
  const model = await cddRecordModel(caseId, agentId)
  if (scoped.pdfPath && model.verified) {
    return { url: await createDownloadUrl(scoped.pdfPath, 10 * 60, `Kivilo due diligence ${model.reference}.pdf`) }
  }
  const pdf = await renderToBuffer(<CddRecordDocument model={model} />)
  const digest = createHash('sha256').update(pdf).digest('hex').slice(0, 16)
  const path = await uploadBytes(`cdd/${caseId}/${digest}.pdf`, pdf, 'application/pdf')
  if (model.verified) {
    await db.cddCase.updateMany({
      where: { id: caseId, status: 'COMPLETE', pdfPath: null },
      data: { pdfPath: path },
    })
  }
  return { url: await createDownloadUrl(path, 10 * 60, `Kivilo due diligence ${model.reference}.pdf`) }
}
