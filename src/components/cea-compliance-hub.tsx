'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SignatureCanvas } from '@/components/signature-pad'
import type { CeaAgencyFormCode, CeaDocumentStatus } from '@/generated/prisma'
import type { SerializedCeaAgreement } from '@/lib/cea/agency-agreements'
import type { TenancyCeaPack } from '@/lib/cea/pack-overview'
import { ANNEX_A_CHECKLIST } from '@/lib/cea/statutory-text'
import type {
  CheckAnswer,
  ChecklistChecks,
  OccupierPassType,
  OccupierResidency,
  SerializedChecklistOccupier,
  SerializedRentalChecklist,
  VerificationPortal,
} from '@/lib/cea/rental-checklist'

type TermOption = {
  tenancyId: string
  tenant: string
  startDate: string
  endDate: string
}

type DraftClient = {
  slot: 1 | 2 | 3 | 4
  name: string
  idNumber: string
  existingMaskedId: string | null
  address: string
  email: string
  hasInterpreter: boolean
  interpreterName: string
  interpreterIdNumber: string
  existingInterpreterMaskedId: string | null
}

type AgreementFormState = {
  formCode: CeaAgencyFormCode
  isRenewalAgreement: boolean
  renewalOrdinal: string
  agreementDate: string
  commencementOnAgreementDate: boolean
  commencementDate: string
  expiryDate: string
  propertyDescription: string
  expectedRentalNumeric: string
  expectedRentalWords: string
  expectedRentalPeriod: string
  leasePeriod: string
  commissionMode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT'
  fixedAmount: string
  rentEquivalent: string
  gstPayable: boolean
  gstTreatment: 'INCLUSIVE' | 'EXCLUSIVE'
  leaseRecord: string
  renewalPayable: boolean
  renewalCommissionOrdinal: string
  renewalCommissionMode: 'FIXED_AMOUNT' | 'RENT_EQUIVALENT'
  renewalFixedAmount: string
  renewalRentEquivalent: string
  renewalLeasePeriod: string
  hasConflict: boolean
  conflictDetails: string
  coBrokingAllowed: boolean
  landlordWarranty: 'OWNER' | 'DULY_AUTHORISED'
  additionalTerms: string
  additionalTermsDate: string
  estateAgentName: string
  estateAgentLicenceNo: string
  estateAgentAddress: string
  salespersonCapacity: 'SALESPERSON' | 'ESTATE_AGENT'
  salespersonName: string
  salespersonIdNumber: string
  existingSalespersonMaskedId: string | null
  salespersonAddress: string
  salespersonRegistrationNo: string
  salespersonTelephone: string
  clients: DraftClient[]
}

type DraftOccupier = {
  id?: string
  fullName: string
  role: 'MAIN_TENANT' | 'CO_TENANT' | 'OCCUPIER'
  residency: OccupierResidency
  idOrPassType: OccupierPassType
  idNumber: string
  idNumberMasked: string | null
  isDigitalLtp: boolean
  passExpiryDate: string
  passportExpiryDate: string
  faceToFaceVerified: boolean
  verifiedAt: string
  verificationPortal: VerificationPortal | ''
  verificationRef: string
  remarks: string
}

const FORM_OPTIONS: Array<{
  code: CeaAgencyFormCode
  number: '3' | '4' | '7' | '8'
  title: string
  subtitle: string
  role: 'LANDLORD' | 'TENANT'
  exclusive: boolean
}> = [
  {
    code: 'FORM_3',
    number: '3',
    title: 'Form 3: Landlord (Non-exclusive)',
    subtitle: 'Representing the landlord without exclusivity',
    role: 'LANDLORD',
    exclusive: false,
  },
  {
    code: 'FORM_4',
    number: '4',
    title: 'Form 4: Tenant (Non-exclusive)',
    subtitle: 'Representing the tenant without exclusivity',
    role: 'TENANT',
    exclusive: false,
  },
  {
    code: 'FORM_7',
    number: '7',
    title: 'Form 7: Landlord (Exclusive)',
    subtitle: 'Exclusive landlord appointment, up to 3 months',
    role: 'LANDLORD',
    exclusive: true,
  },
  {
    code: 'FORM_8',
    number: '8',
    title: 'Form 8: Tenant (Exclusive)',
    subtitle: 'Exclusive tenant appointment, up to 3 months',
    role: 'TENANT',
    exclusive: true,
  },
]

const PASS_TYPE_LABELS: Record<OccupierPassType, string> = {
  NRIC: 'NRIC (SC / SPR)',
  EMPLOYMENT_PASS: 'Employment Pass',
  S_PASS: 'S Pass',
  WORK_PERMIT: 'Work Permit',
  DEPENDANT_PASS: 'Dependant Pass',
  STUDENT_PASS: 'Student Pass',
  LTVP: 'Long-Term Visit Pass (LTVP)',
  IMMIGRATION_EXEMPTION: 'Immigration Exemption',
  OTHER: 'Other Pass',
}

const PORTAL_LABELS: Record<VerificationPortal, string> = {
  ICA_NRIC: 'ICA NRIC Enquiry',
  ICA_PHYSICAL_LTP: 'ICA Physical Pass Enquiry',
  FILESG_DIGITAL_LTP: 'FileSG Digital LTP',
  MOM_SGWORKPASS: 'MOM SGWorkPass',
}

const DEFAULT_CHECKS: ChecklistChecks = {
  sc1: { checked: 'NA', remarks: '' },
  sc2: { checked: 'NA', remarks: '' },
  sc3: { checked: 'NA', remarks: '' },
  fg1: { checked: 'NA', remarks: '' },
  fg2: { checked: 'NA', remarks: '' },
  fg3: { checked: 'NA', remarks: '' },
}

const ALLOWED_PROOF_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
])

function singaporeTodayIso(): string {
  const sg = new Date(Date.now() + 8 * 3_600_000)
  return sg.toISOString().slice(0, 10)
}

function maxExclusiveExpiryIso(startIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso)
  if (!match) return startIso
  const y = Number(match[1])
  const m = Number(match[2]) - 1
  const d = Number(match[3])
  const rawMonth = m + 3
  const targetYear = y + Math.floor(rawMonth / 12)
  const targetMonth = rawMonth % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(d, daysInTargetMonth)))
    .toISOString()
    .slice(0, 10)
}

function clampExclusiveExpiry(startIso: string, expiryIso: string): string {
  const maxIso = maxExclusiveExpiryIso(startIso)
  if (!expiryIso || expiryIso < startIso) return maxIso
  if (expiryIso > maxIso) return maxIso
  return expiryIso
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00.000Z` : iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Singapore',
  })
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'NA'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return parts
    .slice(0, 4)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
}

function leaseDurationLabel(startIso: string, endIso: string): string {
  const start = new Date(`${startIso}T00:00:00.000Z`)
  const end = new Date(`${endIso}T00:00:00.000Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '12 months'
  const months = Math.round((end.getTime() - start.getTime()) / (30.4375 * 86_400_000))
  if (months >= 22 && months <= 26) return '24 months'
  if (months >= 10 && months <= 14) return '12 months'
  if (months > 0) return `${months} months`
  return '12 months'
}

const VALID_MONEY_GROUPING_RE = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/

function sanitizeMoneyInput(raw: string): string {
  const withoutPrefix = raw
    .trim()
    .replace(/^(?:s\$|sgd|\$)\s*/i, '')
    .trim()
  if (!VALID_MONEY_GROUPING_RE.test(withoutPrefix)) {
    return withoutPrefix
  }
  return withoutPrefix.replace(/,/g, '')
}

function expectedRentalInputProblem(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withoutPrefix = trimmed.replace(/^(?:s\$|sgd|\$)\s*/i, '').trim()
  if (!VALID_MONEY_GROUPING_RE.test(withoutPrefix)) {
    return 'Enter a valid SGD amount (for example, 3800, 3,800 or 3800.50).'
  }
  const cleaned = withoutPrefix.replace(/,/g, '')
  const numeric = Number(cleaned)
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric >= 1_000_000) {
    return 'Enter an amount greater than 0 and under 1,000,000.'
  }
  return null
}

function amountToWords(raw: string): string {
  const cleaned = sanitizeMoneyInput(raw)
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return ''
  const numeric = Number(cleaned)
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric >= 1_000_000) return ''
  let whole = Math.floor(numeric)
  let cents = Math.round((numeric - whole) * 100)
  if (cents === 100) {
    whole += 1
    cents = 0
  }
  if (whole >= 1_000_000) return ''
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ]
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const chunkToWords = (n: number): string => {
    const out: string[] = []
    if (n >= 100) {
      out.push(`${ones[Math.floor(n / 100)]} Hundred`)
      n %= 100
    }
    if (n >= 20) {
      out.push(tens[Math.floor(n / 10)])
      if (n % 10 > 0) out.push(ones[n % 10])
    } else if (n > 0) {
      out.push(ones[n])
    }
    return out.join(' ')
  }
  const thousands = Math.floor(whole / 1000)
  const remainder = whole % 1000
  const wholeParts: string[] = []
  if (thousands > 0) wholeParts.push(`${chunkToWords(thousands)} Thousand`)
  if (remainder > 0) wholeParts.push(chunkToWords(remainder))
  const wholeWords = wholeParts.join(' ')
  const centsWords = cents > 0 ? chunkToWords(cents) : ''
  if (wholeWords && centsWords) return `${wholeWords} and Cents ${centsWords} Only`
  if (wholeWords) return `${wholeWords} Only`
  if (centsWords) return `Cents ${centsWords} Only`
  return ''
}

type CddCaseDetailSummary = {
  idSighted: boolean
  screened: boolean
  openMatches: number
  riskAssessed: boolean
  assessmentRevision: number | null
  submissionSeq: number | null
  resRecommendation: 'RECOMMENDED' | 'NOT_RECOMMENDED' | null
  resRecommendationReason: string | null
  approvedAt: string | null
  loaded: boolean
  loadFailed?: boolean
}

function parseCddCaseDetailSummary(raw: unknown): CddCaseDetailSummary {
  const data = (raw && typeof raw === 'object' ? raw : {}) as {
    submissionSeq?: unknown
    particulars?: { kind?: string; idSighted?: boolean } | null
    beneficialOwners?: Array<{ id: string }>
    screeningRuns?: Array<{
      beneficialOwnerId?: string | null
      candidates?: Array<{ decision?: string | null }>
    }>
    riskAssessment?: {
      assessmentRevision?: unknown
      approvedAt?: string | null
      enhancedDetails?: {
        resRecommendation?: unknown
        resRecommendationReason?: unknown
      } | null
    } | null
  }
  const particulars = data.particulars ?? null
  const activeBos = particulars?.kind === 'ENTITY' && Array.isArray(data.beneficialOwners)
    ? data.beneficialOwners
    : []
  const runs = Array.isArray(data.screeningRuns) ? data.screeningRuns : []
  const primaryScreened = runs.some((run) => !run.beneficialOwnerId)
  const allBosScreened = activeBos.every((bo) =>
    runs.some((run) => run.beneficialOwnerId === bo.id),
  )
  const seenSubjects = new Set<string>()
  let openMatches = 0
  for (const run of runs) {
    const key = run.beneficialOwnerId ?? '__PRIMARY__'
    if (seenSubjects.has(key)) continue
    seenSubjects.add(key)
    const candidates = Array.isArray(run.candidates) ? run.candidates : []
    openMatches += candidates.filter((c) => c.decision == null).length
  }
  const rawRec = data.riskAssessment?.enhancedDetails?.resRecommendation
  const resRecommendation =
    rawRec === 'RECOMMENDED' || rawRec === 'NOT_RECOMMENDED' ? rawRec : null
  const rawReason = data.riskAssessment?.enhancedDetails?.resRecommendationReason
  const resRecommendationReason =
    typeof rawReason === 'string' && rawReason.trim() ? rawReason.trim() : null
  const rawAssessmentRevision = data.riskAssessment?.assessmentRevision
  const assessmentRevision =
    typeof rawAssessmentRevision === 'number' &&
    Number.isInteger(rawAssessmentRevision) &&
    rawAssessmentRevision > 0
      ? rawAssessmentRevision
      : null
  const rawSubmissionSeq = data.submissionSeq
  const submissionSeq =
    typeof rawSubmissionSeq === 'number' &&
    Number.isInteger(rawSubmissionSeq) &&
    rawSubmissionSeq > 0
      ? rawSubmissionSeq
      : null

  return {
    idSighted: Boolean(particulars?.idSighted),
    screened: Boolean(particulars) && primaryScreened && allBosScreened,
    openMatches,
    riskAssessed: Boolean(data.riskAssessment),
    assessmentRevision,
    submissionSeq,
    resRecommendation,
    resRecommendationReason,
    approvedAt:
      typeof data.riskAssessment?.approvedAt === 'string'
        ? data.riskAssessment.approvedAt
        : null,
    loaded: true,
  }
}

function formRoleForCode(formCode: CeaAgencyFormCode): 'LANDLORD' | 'TENANT' {
  return formCode === 'FORM_3' || formCode === 'FORM_7' ? 'LANDLORD' : 'TENANT'
}

function formLabel(formCode: CeaAgencyFormCode): string {
  return FORM_OPTIONS.find((item) => item.code === formCode)?.title ?? formCode
}

function documentStatusBadge(status: CeaDocumentStatus | 'NOT_STARTED'): {
  label: string
  className: string
} {
  switch (status) {
    case 'COMPLETED':
      return { label: 'Completed', className: 'bg-emerald-100 text-emerald-900' }
    case 'AWAITING_SIGNATURE':
      return { label: 'Awaiting signature', className: 'bg-amber-100 text-amber-900' }
    case 'VOIDED':
      return { label: 'Voided', className: 'bg-gray-200 text-gray-700' }
    case 'DRAFT':
      return { label: 'Draft', className: 'bg-slate-200 text-slate-800' }
    default:
      return { label: 'Not started', className: 'bg-slate-100 text-slate-700' }
  }
}

function cddStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'COMPLETE':
      return { label: 'Complete', className: 'bg-emerald-100 text-emerald-900' }
    case 'ESCALATED':
      return { label: 'Escalated', className: 'bg-red-100 text-red-900' }
    case 'NEEDS_REVIEW':
      return { label: 'Needs your review', className: 'bg-amber-100 text-amber-900' }
    default:
      return { label: 'Waiting for client', className: 'bg-slate-200 text-slate-800' }
  }
}

function resolveIsSoleProprietor(pack: TenancyCeaPack, propFlag?: boolean): boolean {
  if (typeof propFlag === 'boolean') return propFlag
  const raw = pack as Record<string, unknown>
  if ('isSoleProprietor' in raw && typeof raw.isSoleProprietor === 'boolean') {
    return raw.isSoleProprietor
  }
  if ('agencyId' in raw) {
    return !raw.agencyId
  }
  if (
    'tenancy' in raw &&
    raw.tenancy &&
    typeof raw.tenancy === 'object' &&
    'agencyId' in (raw.tenancy as Record<string, unknown>)
  ) {
    return !(raw.tenancy as { agencyId?: unknown }).agencyId
  }
  if (pack.checklist) {
    return !pack.checklist.agencyId
  }
  if (pack.agreements.length > 0) {
    return !pack.agreements.some((a) => Boolean(a.agencyId))
  }
  return !pack.defaults.estateAgent.name.trim()
}

function getCddApprovedAt(item: TenancyCeaPack['cddCases'][number]): string | null {
  if ('approvedAt' in item && typeof item.approvedAt === 'string') {
    return item.approvedAt
  }
  return null
}

function buildInitialAgreementForm(
  pack: TenancyCeaPack,
  formCode: CeaAgencyFormCode,
  existing?: SerializedCeaAgreement | null,
): AgreementFormState {
  if (existing) {
    const p = existing.payload
    return {
      formCode: existing.formCode,
      isRenewalAgreement: existing.isRenewalAgreement,
      renewalOrdinal: existing.renewalOrdinal ?? '1st',
      agreementDate: existing.agreementDate,
      commencementOnAgreementDate: p.commencementOnAgreementDate,
      commencementDate: existing.commencementDate ?? existing.agreementDate,
      expiryDate:
        existing.expiryDate ?? maxExclusiveExpiryIso(existing.commencementDate ?? existing.agreementDate),
      propertyDescription: p.propertyDescription,
      expectedRentalNumeric: p.expectedRental?.amountNumeric ?? '',
      expectedRentalWords: p.expectedRental?.amountWords ?? '',
      expectedRentalPeriod: p.expectedRental?.period ?? 'month',
      leasePeriod: p.commission.leasePeriod,
      commissionMode: p.commission.mode,
      fixedAmount: p.commission.fixedAmount ?? '',
      rentEquivalent: p.commission.rentEquivalent ?? '',
      gstPayable: p.commission.gstPayable,
      gstTreatment: p.commission.gstTreatment ?? 'EXCLUSIVE',
      leaseRecord: p.commission.leaseRecord ?? '',
      renewalPayable: p.commission.renewalPayable,
      renewalCommissionOrdinal: p.commission.renewalOrdinal ?? '1st',
      renewalCommissionMode: p.commission.renewalMode ?? 'RENT_EQUIVALENT',
      renewalFixedAmount: p.commission.renewalFixedAmount ?? '',
      renewalRentEquivalent: p.commission.renewalRentEquivalent ?? '',
      renewalLeasePeriod: p.commission.renewalLeasePeriod ?? p.commission.leasePeriod,
      hasConflict: p.disclosure.hasConflict,
      conflictDetails: p.disclosure.conflictDetails ?? '',
      coBrokingAllowed: p.coBroking.allowed,
      landlordWarranty: p.landlordWarranty ?? 'OWNER',
      additionalTerms: p.additionalTerms ?? '',
      additionalTermsDate: p.additionalTermsDate ?? '',
      estateAgentName: p.estateAgent.name,
      estateAgentLicenceNo: p.estateAgent.licenceNo,
      estateAgentAddress: p.estateAgent.address,
      salespersonCapacity: p.salesperson.capacity,
      salespersonName: p.salesperson.name,
      salespersonIdNumber: '',
      existingSalespersonMaskedId: p.salesperson.idNumberMasked,
      salespersonAddress: p.salesperson.address,
      salespersonRegistrationNo: p.salesperson.registrationNo,
      salespersonTelephone: p.salesperson.telephone,
      clients: p.clients.map((c) => ({
        slot: c.slot,
        name: c.name,
        idNumber: '',
        existingMaskedId: c.idNumberMasked,
        address: c.address,
        email: c.email ?? '',
        hasInterpreter: c.hasInterpreter,
        interpreterName: c.interpreterName ?? '',
        interpreterIdNumber: '',
        existingInterpreterMaskedId: c.interpreterIdNumberMasked,
      })),
    }
  }

  const today = singaporeTodayIso()
  const isLandlord = formCode === 'FORM_3' || formCode === 'FORM_7'
  const defaultParty = isLandlord ? pack.defaults.landlord : pack.defaults.tenant
  const rent = Number(pack.defaults.monthlyRent) > 0 ? pack.defaults.monthlyRent : ''
  const period = leaseDurationLabel(pack.defaults.rentalStartDate, pack.defaults.rentalEndDate)

  return {
    formCode,
    isRenewalAgreement: false,
    renewalOrdinal: '1st',
    agreementDate: today,
    commencementOnAgreementDate: true,
    commencementDate: today,
    expiryDate: maxExclusiveExpiryIso(today),
    propertyDescription: pack.defaults.propertyAddress,
    expectedRentalNumeric: rent,
    expectedRentalWords: rent ? amountToWords(rent) : '',
    expectedRentalPeriod: 'month',
    leasePeriod: period,
    commissionMode: 'RENT_EQUIVALENT',
    fixedAmount: '',
    rentEquivalent: period === '24 months' ? '1 month' : 'half a month',
    gstPayable: true,
    gstTreatment: 'EXCLUSIVE',
    leaseRecord: '',
    renewalPayable: false,
    renewalCommissionOrdinal: '1st',
    renewalCommissionMode: 'RENT_EQUIVALENT',
    renewalFixedAmount: '',
    renewalRentEquivalent: 'half a month',
    renewalLeasePeriod: '12 months',
    hasConflict: false,
    conflictDetails: '',
    coBrokingAllowed: true,
    landlordWarranty: 'OWNER',
    additionalTerms: '',
    additionalTermsDate: '',
    estateAgentName: pack.defaults.estateAgent.name,
    estateAgentLicenceNo: pack.defaults.estateAgent.licenceNo,
    estateAgentAddress: pack.defaults.estateAgent.address,
    salespersonCapacity: 'SALESPERSON',
    salespersonName: pack.defaults.salesperson.name,
    salespersonIdNumber: '',
    existingSalespersonMaskedId: null,
    salespersonAddress: '',
    salespersonRegistrationNo: pack.defaults.salesperson.registrationNo,
    salespersonTelephone: pack.defaults.salesperson.telephone,
    clients: [
      {
        slot: 1,
        name: defaultParty.name,
        idNumber: '',
        existingMaskedId: null,
        address: isLandlord ? pack.defaults.propertyAddress : '',
        email: defaultParty.email ?? '',
        hasInterpreter: false,
        interpreterName: '',
        interpreterIdNumber: '',
        existingInterpreterMaskedId: null,
      },
    ],
  }
}

function toDraftOccupier(o: SerializedChecklistOccupier): DraftOccupier {
  return {
    id: o.id,
    fullName: o.fullName,
    role: o.role,
    residency: o.residency,
    idOrPassType: o.idOrPassType,
    idNumber: '',
    idNumberMasked: o.idNumberMasked,
    isDigitalLtp: o.isDigitalLtp,
    passExpiryDate: o.passExpiryDate ?? '',
    passportExpiryDate: o.passportExpiryDate ?? '',
    faceToFaceVerified: o.faceToFaceVerified,
    verifiedAt: o.verifiedAt ?? '',
    verificationPortal: o.verificationPortal ?? '',
    verificationRef: o.verificationRef ?? '',
    remarks: o.remarks ?? '',
  }
}

function emptyDraftOccupier(role: DraftOccupier['role'] = 'OCCUPIER', fullName = ''): DraftOccupier {
  return {
    fullName,
    role,
    residency: 'FOREIGNER',
    idOrPassType: 'EMPLOYMENT_PASS',
    idNumber: '',
    idNumberMasked: null,
    isDigitalLtp: false,
    passExpiryDate: '',
    passportExpiryDate: '',
    faceToFaceVerified: false,
    verifiedAt: '',
    verificationPortal: '',
    verificationRef: '',
    remarks: '',
  }
}

export function CeaComplianceHub({
  initialPack,
  terms,
  canApproveHighRisk,
  isSoleProprietor,
}: {
  initialPack: TenancyCeaPack
  terms: TermOption[]
  canApproveHighRisk: boolean
  isSoleProprietor?: boolean
}) {
  const router = useRouter()
  const [pack, setPack] = useState<TenancyCeaPack>(initialPack)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [errorSeq, setErrorSeq] = useState(0)
  const errorRef = useRef<HTMLDivElement>(null)

  // Pack 1 state
  const [agreementEditorOpen, setAgreementEditorOpen] = useState(false)
  const [editingAgreementId, setEditingAgreementId] = useState<string | null>(null)
  const [editingOriginalRole, setEditingOriginalRole] = useState<'LANDLORD' | 'TENANT' | null>(null)
  const [editingOriginalSalespersonName, setEditingOriginalSalespersonName] = useState<
    string | null
  >(null)
  const [editingOriginalClientsBySlot, setEditingOriginalClientsBySlot] = useState<
    Partial<Record<1 | 2 | 3 | 4, { name: string; interpreterName: string | null }>>
  >({})
  const [agreementForm, setAgreementForm] = useState<AgreementFormState>(() =>
    buildInitialAgreementForm(initialPack, 'FORM_3'),
  )
  const [savingAgreement, setSavingAgreement] = useState(false)
  const [agreementBusyId, setAgreementBusyId] = useState<string | null>(null)
  const [signingAgreementId, setSigningAgreementId] = useState<string | null>(null)
  const [signingTarget, setSigningTarget] = useState<'SALESPERSON' | 1 | 2 | 3 | 4>('SALESPERSON')
  const [signingInitials, setSigningInitials] = useState('')
  const [interpreterSigData, setInterpreterSigData] = useState<string | null>(null)
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null)

  // Pack 2 state
  const [hasScSpr, setHasScSpr] = useState<boolean>(initialPack.checklist?.hasScSpr ?? false)
  const [hasForeigner, setHasForeigner] = useState<boolean>(
    initialPack.checklist?.hasForeigner ?? false,
  )
  const [checks, setChecks] = useState<ChecklistChecks>(
    initialPack.checklist?.checks ?? DEFAULT_CHECKS,
  )
  const [occupiers, setOccupiers] = useState<DraftOccupier[]>(
    () => (initialPack.checklist?.occupiers ?? []).map(toDraftOccupier),
  )
  const [occupierFormOpen, setOccupierFormOpen] = useState(false)
  const [editingOccupierIndex, setEditingOccupierIndex] = useState<number | null>(null)
  const [occupierDraft, setOccupierDraft] = useState<DraftOccupier>(() =>
    emptyDraftOccupier('MAIN_TENANT', initialPack.defaults.tenant.name),
  )
  const [occupierError, setOccupierError] = useState<string | null>(null)
  const [savingChecklist, setSavingChecklist] = useState(false)
  const [uploadingProof, setUploadingProof] = useState(false)
  const [proofLabel, setProofLabel] = useState('')
  const [proofOccupierId, setProofOccupierId] = useState('')
  const proofInputRef = useRef<HTMLInputElement>(null)
  const [checklistSigningRole, setChecklistSigningRole] = useState<
    'LANDLORD_RES' | 'TENANT_RES' | 'LANDLORD' | 'MAIN_TENANT' | null
  >(null)
  const [resSignName, setResSignName] = useState(initialPack.defaults.salesperson.name)
  const [resSignRegNo, setResSignRegNo] = useState(initialPack.defaults.salesperson.registrationNo)
  const [resSignAgency, setResSignAgency] = useState(initialPack.defaults.estateAgent.name)
  const [checklistBusy, setChecklistBusy] = useState(false)

  // Pack 3 state
  const [cddStarterOpen, setCddStarterOpen] = useState(false)
  const [cddRole, setCddRole] = useState<'LANDLORD' | 'TENANT'>('LANDLORD')
  const [cddRelation, setCddRelation] = useState<'CLIENT' | 'UNREPRESENTED_COUNTERPARTY'>('CLIENT')
  const [cddName, setCddName] = useState(initialPack.defaults.landlord.name)
  const [cddEmail, setCddEmail] = useState(initialPack.defaults.landlord.email ?? '')
  const [cddBusy, setCddBusy] = useState(false)
  const [approvingCaseId, setApprovingCaseId] = useState<string | null>(null)
  const [approverApproved, setApproverApproved] = useState(true)
  const [approverAlignsWithRes, setApproverAlignsWithRes] = useState(true)
  const defaultApproverDesignation = resolveIsSoleProprietor(pack, isSoleProprietor)
    ? 'Sole Proprietor / Designated Officer'
    : 'Key Executive Officer / Manager'
  const [approverDesignation, setApproverDesignation] = useState(() =>
    resolveIsSoleProprietor(initialPack, isSoleProprietor)
      ? 'Sole Proprietor / Designated Officer'
      : 'Key Executive Officer / Manager',
  )
  const [approverNote, setApproverNote] = useState('')
  const [approvedCases, setApprovedCases] = useState<Record<string, string>>({})
  const [cddCaseMessages, setCddCaseMessages] = useState<Record<string, string>>({})
  const [cddCaseDetails, setCddCaseDetails] = useState<Record<string, CddCaseDetailSummary>>({})

  const checklistCompleted = pack.checklist?.status === 'COMPLETED'
  const checklistLocked = Boolean(pack.checklist && pack.checklist.status !== 'DRAFT')
  const canRecallChecklist = Boolean(pack.checklist?.canRecall)
  const activeAgreementMeta = useMemo(
    () => FORM_OPTIONS.find((item) => item.code === agreementForm.formCode) ?? FORM_OPTIONS[0],
    [agreementForm.formCode],
  )
  const effectiveCommencementDate = agreementForm.commencementOnAgreementDate
    ? agreementForm.agreementDate
    : agreementForm.commencementDate || agreementForm.agreementDate
  const maxAllowedExpiry = useMemo(
    () => maxExclusiveExpiryIso(effectiveCommencementDate),
    [effectiveCommencementDate],
  )

  useEffect(() => {
    if (errorBanner) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [errorBanner, errorSeq])

  const reviewCddIdsKey = useMemo(
    () =>
      pack.cddCases
        .filter((c) => c.status === 'NEEDS_REVIEW')
        .map((c) => `${c.id}:${c.updatedAt}`)
        .join('|'),
    [pack.cddCases],
  )

  useEffect(() => {
    const ids = pack.cddCases
      .filter((c) => c.status === 'NEEDS_REVIEW')
      .map((c) => c.id)
    if (ids.length === 0) return
    let cancelled = false
    async function loadReviewCaseDetails() {
      const results = await Promise.all(
        ids.map(async (id) => {
          try {
            const res = await fetch(`/api/v1/cdd/${encodeURIComponent(id)}`)
            if (!res.ok) {
              return [
                id,
                {
                  idSighted: false,
                  screened: false,
                  openMatches: 0,
                  riskAssessed: false,
                  assessmentRevision: null,
                  submissionSeq: null,
                  resRecommendation: null,
                  resRecommendationReason: null,
                  approvedAt: null,
                  loaded: true,
                  loadFailed: true,
                } satisfies CddCaseDetailSummary,
              ] as const
            }
            const data: unknown = await res.json()
            return [id, parseCddCaseDetailSummary(data)] as const
          } catch {
            return [
              id,
              {
                idSighted: false,
                screened: false,
                openMatches: 0,
                riskAssessed: false,
                assessmentRevision: null,
                submissionSeq: null,
                resRecommendation: null,
                resRecommendationReason: null,
                approvedAt: null,
                loaded: true,
                loadFailed: true,
              } satisfies CddCaseDetailSummary,
            ] as const
          }
        }),
      )
      if (cancelled) return
      setCddCaseDetails((prev) => {
        const next = { ...prev }
        for (const entry of results) {
          if (entry) next[entry[0]] = entry[1]
        }
        return next
      })
    }
    void loadReviewCaseDetails()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewCddIdsKey])

  function showNotice(msg: string) {
    setErrorBanner(null)
    setStatusMessage(msg)
  }

  function showError(msg: string) {
    setStatusMessage(null)
    setErrorBanner(msg)
    setErrorSeq((n) => n + 1)
  }

  async function refreshPack(syncChecklistForm = false) {
    const [packRes, checklistRes] = await Promise.all([
      fetch(`/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea`),
      fetch(`/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist`),
    ])
    if (!packRes.ok) {
      throw new Error('Could not refresh CEA compliance status.')
    }
    const freshPack = (await packRes.json()) as TenancyCeaPack
    let freshChecklist: SerializedRentalChecklist | null = freshPack.checklist
    if (checklistRes.ok) {
      const clPayload = (await checklistRes.json()) as {
        checklist?: SerializedRentalChecklist | null
      }
      if (clPayload.checklist) freshChecklist = clPayload.checklist
    }
    const merged: TenancyCeaPack = { ...freshPack, checklist: freshChecklist }
    setPack(merged)
    if (syncChecklistForm && freshChecklist) {
      setHasScSpr(freshChecklist.hasScSpr)
      setHasForeigner(freshChecklist.hasForeigner)
      setChecks(freshChecklist.checks)
      setOccupiers(freshChecklist.occupiers.map(toDraftOccupier))
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      showNotice(`${label} copied to clipboard.`)
    } catch {
      showError(`Copy failed. Share this link manually: ${text}`)
    }
  }

  // Pack 1 handlers

  const currentAgreementRole = formRoleForCode(agreementForm.formCode)

  function canReuseSavedClientId(client: DraftClient): boolean {
    if (!editingAgreementId || editingOriginalRole !== currentAgreementRole) return false
    const orig = editingOriginalClientsBySlot[client.slot]
    if (!orig || !client.existingMaskedId) return false
    return (
      orig.name.trim().length > 0 &&
      orig.name.trim().toLowerCase() === client.name.trim().toLowerCase()
    )
  }

  function canReuseSavedInterpreterId(client: DraftClient): boolean {
    if (!canReuseSavedClientId(client)) return false
    const orig = editingOriginalClientsBySlot[client.slot]
    if (!orig?.interpreterName || !client.existingInterpreterMaskedId) return false
    return (
      orig.interpreterName.trim().length > 0 &&
      orig.interpreterName.trim().toLowerCase() === client.interpreterName.trim().toLowerCase()
    )
  }

  function canReuseSavedSalespersonId(): boolean {
    if (
      !editingAgreementId ||
      !editingOriginalSalespersonName ||
      !agreementForm.existingSalespersonMaskedId
    ) {
      return false
    }
    return (
      editingOriginalSalespersonName.trim().length > 0 &&
      editingOriginalSalespersonName.trim().toLowerCase() ===
        agreementForm.salespersonName.trim().toLowerCase()
    )
  }

  function closeAgreementEditor() {
    setAgreementEditorOpen(false)
    setEditingAgreementId(null)
    setEditingOriginalRole(null)
    setEditingOriginalSalespersonName(null)
    setEditingOriginalClientsBySlot({})
  }

  function openNewAgreement(code: CeaAgencyFormCode) {
    setEditingAgreementId(null)
    setEditingOriginalRole(null)
    setEditingOriginalSalespersonName(null)
    setEditingOriginalClientsBySlot({})
    setAgreementForm(buildInitialAgreementForm(pack, code))
    setAgreementEditorOpen(true)
    setErrorBanner(null)
  }

  function openEditAgreement(agreement: SerializedCeaAgreement) {
    setEditingAgreementId(agreement.id)
    setEditingOriginalRole(formRoleForCode(agreement.formCode))
    setEditingOriginalSalespersonName(agreement.payload.salesperson.name)
    const bySlot: Partial<Record<1 | 2 | 3 | 4, { name: string; interpreterName: string | null }>> =
      {}
    for (const c of agreement.payload.clients) {
      bySlot[c.slot] = { name: c.name, interpreterName: c.interpreterName }
    }
    setEditingOriginalClientsBySlot(bySlot)
    setAgreementForm(buildInitialAgreementForm(pack, agreement.formCode, agreement))
    setAgreementEditorOpen(true)
    setErrorBanner(null)
  }

  function switchAgreementFormCode(nextCode: CeaAgencyFormCode) {
    const nextIsLandlord = nextCode === 'FORM_3' || nextCode === 'FORM_7'
    const nextExclusive = nextCode === 'FORM_7' || nextCode === 'FORM_8'
    setAgreementForm((cur) => {
      const prevIsLandlord = cur.formCode === 'FORM_3' || cur.formCode === 'FORM_7'
      const nextClients =
        prevIsLandlord !== nextIsLandlord && !editingAgreementId
          ? [
              {
                slot: 1 as const,
                name: nextIsLandlord ? pack.defaults.landlord.name : pack.defaults.tenant.name,
                idNumber: '',
                existingMaskedId: null,
                address: nextIsLandlord ? pack.defaults.propertyAddress : '',
                email:
                  (nextIsLandlord ? pack.defaults.landlord.email : pack.defaults.tenant.email) ?? '',
                hasInterpreter: false,
                interpreterName: '',
                interpreterIdNumber: '',
                existingInterpreterMaskedId: null,
              },
            ]
          : cur.clients
      const startIso = cur.commencementOnAgreementDate
        ? cur.agreementDate
        : cur.commencementDate || cur.agreementDate
      return {
        ...cur,
        formCode: nextCode,
        clients: nextClients,
        expectedRentalWords:
          nextCode === 'FORM_7' && cur.expectedRentalNumeric && !cur.expectedRentalWords.trim()
            ? amountToWords(cur.expectedRentalNumeric)
            : cur.expectedRentalWords,
        expiryDate: nextExclusive ? clampExclusiveExpiry(startIso, cur.expiryDate) : cur.expiryDate,
      }
    })
  }

  function addClientSlot() {
    setAgreementForm((cur) => {
      if (cur.clients.length >= 4) return cur
      const used = new Set(cur.clients.map((c) => c.slot))
      const nextSlot = ([1, 2, 3, 4] as const).find((s) => !used.has(s))
      if (!nextSlot) return cur
      return {
        ...cur,
        clients: [
          ...cur.clients,
          {
            slot: nextSlot,
            name: '',
            idNumber: '',
            existingMaskedId: null,
            address: '',
            email: '',
            hasInterpreter: false,
            interpreterName: '',
            interpreterIdNumber: '',
            existingInterpreterMaskedId: null,
          },
        ],
      }
    })
  }

  function removeClientSlot(slot: 1 | 2 | 3 | 4) {
    setAgreementForm((cur) => {
      if (cur.clients.length <= 1) return cur
      const remaining = cur.clients
        .filter((c) => c.slot !== slot)
        .map((c, idx) => ({ ...c, slot: (idx + 1) as 1 | 2 | 3 | 4 }))
      return { ...cur, clients: remaining }
    })
  }

  async function saveAgreementDraft(event: React.FormEvent) {
    event.preventDefault()
    if (savingAgreement) return
    const form = activeAgreementMeta
    if (agreementForm.formCode === 'FORM_7') {
      const rentalProblem = expectedRentalInputProblem(agreementForm.expectedRentalNumeric)
      if (rentalProblem) {
        showError(rentalProblem)
        return
      }
    }
    const seenClientEmails = new Set<string>()
    for (const c of agreementForm.clients) {
      if (!c.idNumber.trim() && !canReuseSavedClientId(c)) {
        showError(
          `Enter the NRIC, FIN, Passport, or UEN for ${form.role === 'LANDLORD' ? 'Landlord' : 'Tenant'} ${c.slot}.`,
        )
        return
      }
      if (c.hasInterpreter && !c.interpreterIdNumber.trim() && !canReuseSavedInterpreterId(c)) {
        showError(
          `Enter the interpreter NRIC or Passport for ${form.role === 'LANDLORD' ? 'Landlord' : 'Tenant'} ${c.slot}.`,
        )
        return
      }
      const normalizedEmail = c.email.trim().toLowerCase()
      if (normalizedEmail) {
        if (seenClientEmails.has(normalizedEmail)) {
          showError(
            `Each ${form.role === 'LANDLORD' ? 'landlord' : 'tenant'} must use a unique email address. ${normalizedEmail} is entered more than once.`,
          )
          return
        }
        seenClientEmails.add(normalizedEmail)
      }
    }
    if (!agreementForm.salespersonIdNumber.trim() && !canReuseSavedSalespersonId()) {
      showError('Enter the NRIC, FIN, Passport, or UEN for the salesperson.')
      return
    }
    setSavingAgreement(true)
    setErrorBanner(null)
    try {
      const payload = {
        formCode: agreementForm.formCode,
        isRenewalAgreement: form.exclusive ? agreementForm.isRenewalAgreement : false,
        renewalOrdinal:
          form.exclusive && agreementForm.isRenewalAgreement
            ? agreementForm.renewalOrdinal.trim() || null
            : null,
        agreementDate: agreementForm.agreementDate,
        commencementOnAgreementDate: form.exclusive
          ? agreementForm.commencementOnAgreementDate
          : true,
        commencementDate: form.exclusive ? effectiveCommencementDate : null,
        expiryDate: form.exclusive ? agreementForm.expiryDate : null,
        clients: agreementForm.clients.map((c) => ({
          slot: c.slot,
          name: c.name.trim(),
          ...(c.idNumber.trim() ? { idNumber: c.idNumber.trim() } : {}),
          address: c.address.trim(),
          email: c.email.trim() ? c.email.trim().toLowerCase() : null,
          hasInterpreter: c.hasInterpreter,
          interpreterName: c.hasInterpreter ? c.interpreterName.trim() || null : null,
          ...(c.hasInterpreter && c.interpreterIdNumber.trim()
            ? { interpreterIdNumber: c.interpreterIdNumber.trim() }
            : {}),
        })),
        estateAgent: {
          name: agreementForm.estateAgentName.trim(),
          licenceNo: agreementForm.estateAgentLicenceNo.trim(),
          address: agreementForm.estateAgentAddress.trim(),
        },
        propertyDescription: agreementForm.propertyDescription.trim(),
        expectedRental:
          agreementForm.formCode === 'FORM_7'
            ? {
                amountNumeric: sanitizeMoneyInput(agreementForm.expectedRentalNumeric),
                amountWords:
                  agreementForm.expectedRentalWords.trim() ||
                  amountToWords(agreementForm.expectedRentalNumeric) ||
                  sanitizeMoneyInput(agreementForm.expectedRentalNumeric),
                period: agreementForm.expectedRentalPeriod.trim() || 'month',
              }
            : null,
        commission: {
          leasePeriod: agreementForm.leasePeriod.trim(),
          mode: agreementForm.commissionMode,
          fixedAmount:
            agreementForm.commissionMode === 'FIXED_AMOUNT'
              ? agreementForm.fixedAmount.trim()
              : null,
          rentEquivalent:
            agreementForm.commissionMode === 'RENT_EQUIVALENT'
              ? agreementForm.rentEquivalent.trim()
              : null,
          gstPayable: agreementForm.gstPayable,
          gstTreatment: agreementForm.gstPayable ? agreementForm.gstTreatment : null,
          leaseRecord: !form.exclusive ? agreementForm.leaseRecord.trim() || null : null,
          renewalPayable: agreementForm.renewalPayable,
          renewalOrdinal: agreementForm.renewalPayable
            ? agreementForm.renewalCommissionOrdinal.trim()
            : null,
          renewalMode: agreementForm.renewalPayable ? agreementForm.renewalCommissionMode : null,
          renewalFixedAmount:
            agreementForm.renewalPayable && agreementForm.renewalCommissionMode === 'FIXED_AMOUNT'
              ? agreementForm.renewalFixedAmount.trim()
              : null,
          renewalRentEquivalent:
            agreementForm.renewalPayable &&
            agreementForm.renewalCommissionMode === 'RENT_EQUIVALENT'
              ? agreementForm.renewalRentEquivalent.trim()
              : null,
          renewalLeasePeriod: agreementForm.renewalPayable
            ? agreementForm.renewalLeasePeriod.trim()
            : null,
        },
        disclosure: {
          hasConflict: agreementForm.hasConflict,
          conflictDetails: agreementForm.hasConflict
            ? agreementForm.conflictDetails.trim()
            : null,
        },
        coBroking: { allowed: agreementForm.coBrokingAllowed },
        landlordWarranty: form.role === 'LANDLORD' ? agreementForm.landlordWarranty : null,
        additionalTerms: agreementForm.additionalTerms.trim() || null,
        additionalTermsDate: agreementForm.additionalTermsDate.trim() || null,
        salesperson: {
          capacity: agreementForm.salespersonCapacity,
          name: agreementForm.salespersonName.trim(),
          ...(agreementForm.salespersonIdNumber.trim()
            ? { idNumber: agreementForm.salespersonIdNumber.trim() }
            : {}),
          address: agreementForm.salespersonAddress.trim(),
          registrationNo: agreementForm.salespersonRegistrationNo.trim(),
          telephone: agreementForm.salespersonTelephone.trim(),
        },
      }

      const url = editingAgreementId
        ? `/api/v1/cea/agreements/${encodeURIComponent(editingAgreementId)}`
        : `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/agreements`
      const method = editingAgreementId ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not save the estate agency agreement.')
      }
      await refreshPack()
      const wasEditing = Boolean(editingAgreementId)
      closeAgreementEditor()
      showNotice(
        wasEditing
          ? `Updated CEA Form ${form.number} draft.`
          : `Created CEA Form ${form.number} draft.`,
      )
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not save agreement.')
    } finally {
      setSavingAgreement(false)
    }
  }

  async function openAgreementPdf(agreementId: string) {
    setAgreementBusyId(agreementId)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cea/agreements/${encodeURIComponent(agreementId)}/pdf`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string }
      if (!res.ok || !data.url) {
        throw new Error(data.message ?? 'Could not generate the official CEA PDF.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not generate PDF.')
    } finally {
      setAgreementBusyId(null)
    }
  }

  async function sendAgreementForSigning(agreementId: string) {
    setAgreementBusyId(agreementId)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cea/agreements/${encodeURIComponent(agreementId)}/send`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as {
        signingLinks?: Array<{ name: string; email: string | null; emailed: boolean }>
        message?: string
      }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not send signing link.')
      }
      await refreshPack()
      const emailedCount = (data.signingLinks ?? []).filter((item) => item.emailed).length
      showNotice(
        emailedCount > 0
          ? `Signing link sent by email to ${emailedCount} ${emailedCount === 1 ? 'client' : 'clients'}.`
          : 'Agreement is ready for signature. Use Copy signing link to share via WhatsApp or email.',
      )
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not send signing link.')
    } finally {
      setAgreementBusyId(null)
    }
  }

  async function runAgreementAction(agreementId: string, action: 'recall' | 'void') {
    setAgreementBusyId(agreementId)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cea/agreements/${encodeURIComponent(agreementId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        throw new Error(data.message ?? `Could not ${action} agreement.`)
      }
      setConfirmVoidId(null)
      await refreshPack()
      showNotice(action === 'recall' ? 'Agreement returned to draft.' : 'Agreement voided.')
    } catch (err) {
      showError(err instanceof Error ? err.message : `Could not ${action} agreement.`)
    } finally {
      setAgreementBusyId(null)
    }
  }

  function openInPersonSigning(agreement: SerializedCeaAgreement) {
    setSigningAgreementId(agreement.id)
    setInterpreterSigData(null)
    const signedSlots = new Set(agreement.clientSignatures.map((s) => s.slot))
    if (!agreement.salespersonSignature) {
      setSigningTarget('SALESPERSON')
      setSigningInitials(initialsFromName(agreement.payload.salesperson.name))
    } else {
      const nextClient =
        agreement.payload.clients.find((c) => !signedSlots.has(c.slot)) ??
        agreement.payload.clients[0]
      if (nextClient) {
        setSigningTarget(nextClient.slot)
        setSigningInitials(initialsFromName(nextClient.name))
      }
    }
  }

  async function submitAgreementInPersonSignature(
    agreement: SerializedCeaAgreement,
    imageData: string,
  ) {
    const body =
      signingTarget === 'SALESPERSON'
        ? {
            role: 'SALESPERSON' as const,
            imageData,
            initialsText:
              signingInitials.trim() || initialsFromName(agreement.payload.salesperson.name),
            expectedUpdatedAt: agreement.updatedAt,
          }
        : {
            role: 'CLIENT' as const,
            slot: signingTarget,
            imageData,
            initialsText:
              signingInitials.trim() ||
              initialsFromName(
                agreement.payload.clients.find((c) => c.slot === signingTarget)?.name ?? '',
              ),
            ...(interpreterSigData ? { interpreterImageData: interpreterSigData } : {}),
            expectedUpdatedAt: agreement.updatedAt,
          }
    const res = await fetch(`/api/v1/cea/agreements/${encodeURIComponent(agreement.id)}/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as {
      agreement?: SerializedCeaAgreement
      message?: string
    }
    if (!res.ok) {
      throw new Error(data.message ?? 'Could not record signature.')
    }
    await refreshPack()
    setInterpreterSigData(null)
    const updated = data.agreement
    if (!updated || updated.status === 'COMPLETED') {
      setSigningAgreementId(null)
      showNotice(
        updated?.status === 'COMPLETED'
          ? `CEA Form ${agreement.formNumber} is now fully signed and locked.`
          : 'Signature saved on the agreement.',
      )
      return
    }
    const signedSlots = new Set(updated.clientSignatures.map((s) => s.slot))
    if (!updated.salespersonSignature) {
      setSigningTarget('SALESPERSON')
      setSigningInitials(initialsFromName(updated.payload.salesperson.name))
      showNotice('Signature saved on the agreement.')
    } else {
      const nextClient = updated.payload.clients.find((c) => !signedSlots.has(c.slot))
      if (nextClient) {
        setSigningTarget(nextClient.slot)
        setSigningInitials(initialsFromName(nextClient.name))
        showNotice('Signature saved on the agreement.')
      } else {
        setSigningAgreementId(null)
        showNotice('Signature saved on the agreement.')
      }
    }
  }

  // Pack 2 handlers

  function openAddOccupier(defaultRole: DraftOccupier['role'] = 'OCCUPIER', defaultName = '') {
    setEditingOccupierIndex(null)
    setOccupierDraft(emptyDraftOccupier(defaultRole, defaultName))
    setOccupierError(null)
    setOccupierFormOpen(true)
  }

  function openEditOccupier(index: number) {
    setEditingOccupierIndex(index)
    setOccupierDraft({ ...occupiers[index] })
    setOccupierError(null)
    setOccupierFormOpen(true)
  }

  function commitOccupierDraft() {
    if (!occupierDraft.fullName.trim()) {
      const msg = 'Enter the tenant or occupier full name.'
      setOccupierError(msg)
      showError(msg)
      return
    }
    const trimmedId = occupierDraft.idNumber.trim()
    if (trimmedId.length > 0 && trimmedId.length < 4) {
      const msg = 'ID or FIN number must be at least 4 characters, or leave it blank.'
      setOccupierError(msg)
      showError(msg)
      return
    }
    const isForeigner = occupierDraft.residency === 'FOREIGNER'
    if (
      isForeigner &&
      occupierDraft.isDigitalLtp &&
      occupierDraft.verificationPortal &&
      occupierDraft.verificationPortal !== 'FILESG_DIGITAL_LTP'
    ) {
      const msg = 'Digital Long-Term Passes must be verified via FileSG Digital LTP.'
      setOccupierError(msg)
      showError(msg)
      return
    }
    setOccupierError(null)
    setOccupiers((prev) => {
      const next = prev.slice()
      const cleaned: DraftOccupier = {
        ...occupierDraft,
        fullName: occupierDraft.fullName.trim(),
        idOrPassType: isForeigner ? occupierDraft.idOrPassType : 'NRIC',
        idNumber: trimmedId,
        isDigitalLtp: isForeigner ? occupierDraft.isDigitalLtp : false,
        passExpiryDate: isForeigner ? occupierDraft.passExpiryDate : '',
        passportExpiryDate: isForeigner ? occupierDraft.passportExpiryDate : '',
        verificationPortal: isForeigner
          ? occupierDraft.isDigitalLtp
            ? 'FILESG_DIGITAL_LTP'
            : occupierDraft.verificationPortal
          : occupierDraft.verificationPortal || 'ICA_NRIC',
        verificationRef: occupierDraft.verificationRef.trim(),
        remarks: occupierDraft.remarks.trim(),
      }
      if (editingOccupierIndex !== null) {
        next[editingOccupierIndex] = cleaned
      } else {
        next.push(cleaned)
      }
      return next
    })
    if (occupierDraft.residency === 'SC' || occupierDraft.residency === 'SPR') {
      setHasScSpr(true)
    } else {
      setHasForeigner(true)
    }
    setOccupierFormOpen(false)
    setEditingOccupierIndex(null)
    setErrorBanner(null)
  }

  function removeOccupier(index: number) {
    setOccupiers((prev) => prev.filter((_, i) => i !== index))
  }

  function updateCheckAnswer(key: keyof ChecklistChecks, value: CheckAnswer) {
    setChecks((prev) => ({
      ...prev,
      [key]: { ...prev[key], checked: value },
    }))
  }

  function updateCheckRemarks(key: keyof ChecklistChecks, remarks: string) {
    setChecks((prev) => ({
      ...prev,
      [key]: { ...prev[key], remarks },
    }))
  }

  async function saveChecklist(showToast = true): Promise<boolean> {
    if (savingChecklist) return false
    setSavingChecklist(true)
    setErrorBanner(null)
    try {
      const res = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hasScSpr,
            hasForeigner,
            checks,
            occupiers: occupiers.map((o) => {
              const isForeigner = o.residency === 'FOREIGNER'
              return {
                ...(o.id ? { id: o.id } : {}),
                fullName: o.fullName.trim(),
                role: o.role,
                residency: o.residency,
                idOrPassType: isForeigner ? o.idOrPassType : 'NRIC',
                ...(o.idNumber.trim() ? { idNumber: o.idNumber.trim() } : {}),
                isDigitalLtp: isForeigner ? o.isDigitalLtp : false,
                passExpiryDate: isForeigner ? o.passExpiryDate.trim() || null : null,
                passportExpiryDate: isForeigner ? o.passportExpiryDate.trim() || null : null,
                faceToFaceVerified: o.faceToFaceVerified,
                verifiedAt: o.verifiedAt.trim() || null,
                verificationPortal: isForeigner
                  ? o.isDigitalLtp
                    ? 'FILESG_DIGITAL_LTP'
                    : o.verificationPortal || null
                  : o.verificationPortal || 'ICA_NRIC',
                verificationRef: o.verificationRef.trim() || null,
                remarks: o.remarks.trim() || null,
              }
            }),
          }),
        },
      )
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not save Annex A checklist.')
      }
      await refreshPack(true)
      if (showToast) showNotice('Occupier checklist saved.')
      return true
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not save checklist.')
      return false
    } finally {
      setSavingChecklist(false)
    }
  }

  async function handleProofUpload(files: FileList | null) {
    const file = files?.[0]
    if (!file || uploadingProof) return
    if (!ALLOWED_PROOF_MIMES.has(file.type)) {
      showError('Upload a PDF, JPEG, PNG, or WebP verification proof.')
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      showError('Keep verification proof files under 15 MB.')
      return
    }
    setUploadingProof(true)
    setErrorBanner(null)
    try {
      const clientId = crypto.randomUUID().replace(/-/g, '')
      const meta = {
        clientId,
        fileName: file.name,
        mimeType: file.type,
        byteSize: file.size,
        occupierId: proofOccupierId || null,
        label: proofLabel.trim() || null,
      }
      const urlRes = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/evidence-url`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(meta),
        },
      )
      const urlData = (await urlRes.json().catch(() => ({}))) as {
        signedUrl?: string
        storagePath?: string
        message?: string
      }
      if (!urlRes.ok || !urlData.signedUrl || !urlData.storagePath) {
        throw new Error(urlData.message ?? 'Could not prepare upload.')
      }

      const putRes = await fetch(urlData.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      if (!putRes.ok) {
        throw new Error('Could not upload verification proof to storage.')
      }

      const regRes = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/evidence`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...meta, storagePath: urlData.storagePath }),
        },
      )
      const regData = (await regRes.json().catch(() => ({}))) as { message?: string }
      if (!regRes.ok) {
        throw new Error(regData.message ?? 'Could not register verification proof.')
      }

      setProofLabel('')
      setProofOccupierId('')
      await refreshPack()
      showNotice(`Uploaded ${file.name}.`)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setUploadingProof(false)
      if (proofInputRef.current) proofInputRef.current.value = ''
    }
  }

  async function deleteProof(evidenceId: string) {
    setChecklistBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/evidence`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ evidenceId }),
        },
      )
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not remove proof file.')
      }
      await refreshPack()
      showNotice('Verification proof removed.')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not remove proof.')
    } finally {
      setChecklistBusy(false)
    }
  }

  async function sendChecklistLinks() {
    setChecklistBusy(true)
    setErrorBanner(null)
    try {
      if (!pack.checklist || pack.checklist.status === 'DRAFT') {
        const saved = await saveChecklist(false)
        if (!saved) return
      }
      const res = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/sign`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'SEND', recipients: ['LANDLORD', 'MAIN_TENANT'] }),
        },
      )
      const data = (await res.json().catch(() => ({}))) as {
        signingLinks?: Array<{ role: string; emailed: boolean }>
        message?: string
      }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not send acknowledgement links.')
      }
      await refreshPack()
      const sentCount = (data.signingLinks ?? []).filter((item) => item.emailed).length
      showNotice(
        sentCount > 0
          ? `Acknowledgement link sent to ${sentCount} ${sentCount === 1 ? 'party' : 'parties'}.`
          : 'Checklist is ready for acknowledgement. Copy the links below to share.',
      )
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not send links.')
    } finally {
      setChecklistBusy(false)
    }
  }

  async function recallChecklist() {
    setChecklistBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/sign`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'RECALL' }),
        },
      )
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not recall Annex A checklist to draft.')
      }
      setChecklistSigningRole(null)
      await refreshPack(true)
      showNotice('Annex A checklist returned to draft.')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not recall checklist.')
    } finally {
      setChecklistBusy(false)
    }
  }

  async function submitChecklistSignature(
    role: 'LANDLORD_RES' | 'TENANT_RES' | 'LANDLORD' | 'MAIN_TENANT',
    imageData: string,
  ) {
    if (!pack.checklist || pack.checklist.status === 'DRAFT') {
      const saved = await saveChecklist(false)
      if (!saved) throw new Error('Save the checklist checks before signing.')
    }
    const body =
      role === 'LANDLORD_RES' || role === 'TENANT_RES'
        ? {
            role,
            imageData,
            name: resSignName.trim(),
            registrationNo: resSignRegNo.trim(),
            estateAgent: resSignAgency.trim(),
          }
        : {
            role,
            imageData,
            name: role === 'LANDLORD' ? pack.defaults.landlord.name : pack.defaults.tenant.name,
          }
    const res = await fetch(
      `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/sign`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
    const data = (await res.json().catch(() => ({}))) as {
      checklist?: SerializedRentalChecklist
      message?: string
    }
    if (!res.ok) {
      throw new Error(data.message ?? 'Could not record checklist signature.')
    }
    await refreshPack()
    setChecklistSigningRole(null)
    showNotice(
      data.checklist?.status === 'COMPLETED'
        ? 'Annex A checklist is now completed and locked for 5-year retention.'
        : 'Checklist signature recorded.',
    )
  }

  async function openChecklistPdf() {
    setChecklistBusy(true)
    setErrorBanner(null)
    try {
      if (!pack.checklist) {
        const saved = await saveChecklist(false)
        if (!saved) return
      }
      const res = await fetch(
        `/api/v1/tenancies/${encodeURIComponent(pack.tenancyId)}/cea/checklist/pdf`,
        { method: 'POST' },
      )
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string }
      if (!res.ok || !data.url) {
        throw new Error(data.message ?? 'Could not generate Annex A PDF.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not generate Annex A PDF.')
    } finally {
      setChecklistBusy(false)
    }
  }

  // Pack 3 handlers

  function openCddStarter(role: 'LANDLORD' | 'TENANT') {
    const party = role === 'LANDLORD' ? pack.defaults.landlord : pack.defaults.tenant
    setCddRole(role)
    setCddName(party.name)
    setCddEmail(party.email ?? '')
    setCddRelation('CLIENT')
    setCddStarterOpen(true)
    setErrorBanner(null)
  }

  async function startCddCase(event: React.FormEvent) {
    event.preventDefault()
    if (cddBusy) return
    if (!cddName.trim()) {
      showError('Enter the client or counterparty name.')
      return
    }
    setCddBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch('/api/v1/cdd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: cddName.trim(),
          clientEmail: cddEmail.trim() ? cddEmail.trim().toLowerCase() : null,
          clientRole: cddRole,
          partyRelation: cddRelation,
          tenancyId: pack.tenancyId,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string }
      if (!res.ok || !data.id) {
        throw new Error(data.message ?? 'Could not start client due diligence check.')
      }
      setCddStarterOpen(false)
      await refreshPack()
      showNotice(
        `Started ${cddRelation === 'CLIENT' ? 'client' : 'unrepresented counterparty'} check for ${cddName.trim()}.`,
      )
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not start CDD check.')
    } finally {
      setCddBusy(false)
    }
  }

  function openApprovalDrawer(caseId: string) {
    if (approvingCaseId === caseId) {
      setApprovingCaseId(null)
      return
    }
    setApprovingCaseId(caseId)
    setApproverApproved(true)
    setApproverAlignsWithRes(true)
    setApproverDesignation(defaultApproverDesignation)
    setApproverNote('')
    setErrorBanner(null)
  }

  async function sendCddEmailRequest(item: TenancyCeaPack['cddCases'][number]) {
    setCddBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cdd/${encodeURIComponent(item.id)}/request`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as {
        url?: string
        emailed?: boolean
        message?: string
      }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not send client particulars request.')
      }
      if (data.emailed) {
        showNotice(`Particulars request emailed to ${item.clientEmail ?? item.clientName}.`)
      } else {
        showNotice('Client link is ready. Use Copy client link to share via WhatsApp or email.')
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not send email request.')
    } finally {
      setCddBusy(false)
    }
  }

  async function approveHigherRisk(caseId: string, approverSignatureDataUrl: string) {
    const detail = cddCaseDetails[caseId]
    const resRec = detail?.resRecommendation ?? null
    const effectiveAligns =
      resRec === 'RECOMMENDED'
        ? approverApproved
        : resRec === 'NOT_RECOMMENDED'
          ? !approverApproved
          : approverAlignsWithRes
    if ((!approverApproved || !effectiveAligns) && !approverNote.trim()) {
      const msg = !approverApproved
        ? 'Enter a reason when you do not approve this higher-risk case.'
        : 'Enter a reason when your decision does not align with the salesperson recommendation.'
      showError(msg)
      throw new Error(msg)
    }
    setCddBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cdd/${encodeURIComponent(caseId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved: approverApproved,
          designation: approverDesignation.trim() || defaultApproverDesignation,
          alignsWithResRecommendation: effectiveAligns,
          reason: approverNote.trim() || null,
          approverSignatureDataUrl,
          ...(detail?.assessmentRevision != null
            ? { expectedAssessmentRevision: detail.assessmentRevision }
            : {}),
          ...(detail?.submissionSeq != null
            ? { expectedSubmissionSeq: detail.submissionSeq }
            : {}),
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        approved?: boolean
        approvedAt?: string | null
        message?: string
      }
      if (!res.ok) {
        throw new Error(data.message ?? 'Could not record higher-risk decision.')
      }
      setApprovedCases((prev) => {
        const next = { ...prev }
        if (approverApproved) {
          next[caseId] = data.approvedAt ?? new Date().toISOString()
        } else {
          delete next[caseId]
        }
        return next
      })
      setCddCaseMessages((prev) => {
        if (!(caseId in prev)) return prev
        const next = { ...prev }
        delete next[caseId]
        return next
      })
      setCddCaseDetails((prev) => {
        const existing = prev[caseId]
        if (!existing) return prev
        return {
          ...prev,
          [caseId]: {
            ...existing,
            approvedAt: approverApproved ? (data.approvedAt ?? new Date().toISOString()) : null,
          },
        }
      })
      setApprovingCaseId(null)
      setApproverNote('')
      await refreshPack()
      showNotice(
        approverApproved
          ? 'Higher-risk client check approval recorded.'
          : 'Higher-risk decision (not approved) recorded.',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not record higher-risk decision.'
      showError(message)
      throw err instanceof Error ? err : new Error(message)
    } finally {
      setCddBusy(false)
    }
  }

  async function completeCddCase(caseId: string) {
    setCddBusy(true)
    setErrorBanner(null)
    setCddCaseMessages((prev) => {
      if (!(caseId in prev)) return prev
      const next = { ...prev }
      delete next[caseId]
      return next
    })
    try {
      const res = await fetch(`/api/v1/cdd/${encodeURIComponent(caseId)}/complete`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        const serverMsg = data.message?.trim()
        const needsAppReview = Boolean(
          serverMsg &&
            /id first|screen|match|assess the client|risk first|politically exposed/i.test(
              serverMsg,
            ),
        )
        const guidance = serverMsg
          ? needsAppReview
            ? `${serverMsg.replace(/\.+$/, '')}. Finish ID check, screening, and risk assessment in the Kivilo app first, then return here to complete.`
            : serverMsg
          : 'Could not complete due diligence yet.'
        setCddCaseMessages((prev) => ({ ...prev, [caseId]: guidance }))
        showError(guidance)
        return
      }
      await refreshPack()
      showNotice('Client due diligence completed and locked.')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not complete due diligence.'
      setCddCaseMessages((prev) => ({ ...prev, [caseId]: msg }))
      showError(msg)
    } finally {
      setCddBusy(false)
    }
  }

  async function openCddPdf(caseId: string) {
    setCddBusy(true)
    setErrorBanner(null)
    try {
      const res = await fetch(`/api/v1/cdd/${encodeURIComponent(caseId)}/record`, {
        method: 'POST',
      })
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string }
      if (!res.ok || !data.url) {
        throw new Error(data.message ?? 'Could not download official CDD PDF.')
      }
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not download CDD PDF.')
    } finally {
      setCddBusy(false)
    }
  }

  const escalatedCddCount = pack.cddCases.filter((c) => c.status === 'ESCALATED').length
  const hasEscalatedCdd = escalatedCddCount > 0
  const pack1Ready = pack.summary.agreementsCompleted > 0
  const pack3Ready = !hasEscalatedCdd && (pack.isHdb || pack.summary.cddCompleted > 0)
  const overallReady = pack.summary.overallReady && !hasEscalatedCdd
  const nextPrimaryStep: 'PACK_1' | 'PACK_2' | 'PACK_3' | 'NONE' = !pack1Ready
    ? 'PACK_1'
    : !checklistCompleted
      ? 'PACK_2'
      : !pack3Ready
        ? 'PACK_3'
        : 'NONE'
  const anyDrawerOpen =
    agreementEditorOpen ||
    cddStarterOpen ||
    Boolean(signingAgreementId) ||
    Boolean(checklistSigningRole) ||
    Boolean(approvingCaseId)
  const hasActionableCddReview = pack.cddCases.some((c) => {
    if (c.status !== 'NEEDS_REVIEW') return false
    const detail = cddCaseDetails[c.id]
    if (!detail?.loaded || detail.loadFailed) return false
    const prerequisitesDone =
      detail.idSighted && detail.screened && detail.openMatches === 0 && detail.riskAssessed
    if (!prerequisitesDone) return false
    const approvedAt = getCddApprovedAt(c) ?? detail.approvedAt ?? approvedCases[c.id] ?? null
    return c.riskLevel !== 'HIGHER' || Boolean(approvedAt) || canApproveHighRisk
  })
  const rentDisplay =
    Number(pack.defaults.monthlyRent) > 0
      ? `SGD ${Number(pack.defaults.monthlyRent).toLocaleString('en-SG')}/mo`
      : null

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-12">
      {/* Top navigation and Milestone Summary */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/properties/${pack.propertyId}`}
            className="text-link inline-flex min-h-11 items-center text-sm"
          >
            Back to property
          </Link>
          {terms.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="cea-term-select" className="text-xs font-medium text-[#52525b]">
                Lease term
              </label>
              <select
                id="cea-term-select"
                value={pack.tenancyId}
                onChange={(e) =>
                  router.push(
                    `/properties/${pack.propertyId}/cea?tenancyId=${encodeURIComponent(e.target.value)}`,
                  )
                }
                className="field min-h-10 py-1.5 text-sm"
              >
                {terms.map((t) => (
                  <option key={t.tenancyId} value={t.tenancyId}>
                    {t.tenant} ({formatShortDate(t.startDate)} to {formatShortDate(t.endDate)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              CEA Forms &amp; Compliance
            </h1>
            <p className="text-base font-medium text-ink">{pack.defaults.propertyAddress}</p>
            <p className="text-sm text-[#52525b] tabular-nums">
              {formatShortDate(pack.defaults.rentalStartDate)} to{' '}
              {formatShortDate(pack.defaults.rentalEndDate)}
              {rentDisplay ? `, ${rentDisplay}` : ''}
              {`, Landlord: ${pack.defaults.landlord.name}, Tenant: ${pack.defaults.tenant.name}`}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              hasEscalatedCdd
                ? 'bg-red-100 text-red-900'
                : overallReady
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-amber-100 text-amber-900'
            }`}
          >
            {hasEscalatedCdd
              ? 'Escalated (review required)'
              : overallReady
                ? 'All required packs complete'
                : 'Compliance in progress'}
          </span>
        </div>

        {/* HDB vs Private guidance banner */}
        {pack.isHdb ? (
          <div
            role="status"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-sm text-emerald-950"
          >
            <p className="font-semibold">HDB residential rental guidance</p>
            <p className="mt-1 text-emerald-900">
              Complete Pack 1 (Estate Agency Agreement) and Pack 2 (Annex A Occupier &amp; Pass
              Verification, including HDB landlord compliance acknowledgement). Pack 3 (AML client
              check) is exempt for HDB residential rentals, though optional checks remain available
              below.
            </p>
          </div>
        ) : (
          <div
            role="status"
            className="rounded-2xl border border-black/[0.08] bg-[#f5f5f7] px-5 py-4 text-sm text-ink"
          >
            <p className="font-semibold">Private residential rental checklist</p>
            <p className="mt-1 text-[#52525b]">
              Complete all three packs below: your Estate Agency Agreement, the Annex A Occupier
              &amp; Pass Verification Checklist, and Client &amp; Counterparty Checks. Kivilo
              generates official CEA PDFs ready for 5-year agency retention.
            </p>
          </div>
        )}

        {/* 3-pack readiness milestone tiles */}
        <div className="grid gap-3 sm:grid-cols-3">
          <a
            href="#pack-1"
            className="rounded-2xl border border-black/[0.08] bg-white p-4 transition-colors hover:bg-[#f5f5f7]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
                Pack 1
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  pack1Ready
                    ? 'bg-emerald-100 text-emerald-900'
                    : pack.summary.agreementsAwaitingSignature > 0
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {pack1Ready
                  ? 'Signed'
                  : pack.summary.agreementsAwaitingSignature > 0
                    ? 'Awaiting signature'
                    : pack.summary.agreementsTotal > 0
                      ? 'Draft'
                      : 'Not started'}
              </span>
            </div>
            <p className="mt-2 font-semibold text-ink">Estate Agency Agreement</p>
            <p className="mt-1 text-xs text-[#52525b] tabular-nums">
              {pack.summary.agreementsCompleted} completed of {pack.summary.agreementsTotal} active
            </p>
          </a>

          <a
            href="#pack-2"
            className="rounded-2xl border border-black/[0.08] bg-white p-4 transition-colors hover:bg-[#f5f5f7]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
                Pack 2
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  documentStatusBadge(pack.summary.checklistStatus).className
                }`}
              >
                {documentStatusBadge(pack.summary.checklistStatus).label}
              </span>
            </div>
            <p className="mt-2 font-semibold text-ink">Occupier &amp; Pass Checklist</p>
            <p className="mt-1 text-xs text-[#52525b] tabular-nums">
              {pack.summary.checklistOccupierCount}{' '}
              {pack.summary.checklistOccupierCount === 1 ? 'occupier' : 'occupiers'},{' '}
              {pack.summary.checklistEvidenceCount}{' '}
              {pack.summary.checklistEvidenceCount === 1 ? 'proof file' : 'proof files'}
            </p>
          </a>

          <a
            href="#pack-3"
            className={`rounded-2xl border bg-white p-4 transition-colors hover:bg-[#f5f5f7] ${
              hasEscalatedCdd ? 'border-red-300' : 'border-black/[0.08]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
                Pack 3
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  hasEscalatedCdd
                    ? 'bg-red-100 text-red-900'
                    : pack.isHdb
                      ? 'bg-emerald-100 text-emerald-900'
                      : pack3Ready
                        ? 'bg-emerald-100 text-emerald-900'
                        : pack.summary.cddTotal > 0
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-100 text-slate-700'
                }`}
              >
                {hasEscalatedCdd
                  ? 'Escalated (review required)'
                  : pack.isHdb
                    ? 'Exempt (HDB)'
                    : pack3Ready
                      ? 'Complete'
                      : pack.summary.cddTotal > 0
                        ? 'In progress'
                        : 'Not started'}
              </span>
            </div>
            <p className="mt-2 font-semibold text-ink">Client &amp; Counterparty Checks</p>
            <p className="mt-1 text-xs text-[#52525b] tabular-nums">
              {pack.summary.cddCompleted} completed of {pack.summary.cddTotal}{' '}
              {pack.summary.cddTotal === 1 ? 'check' : 'checks'}
              {hasEscalatedCdd ? `, ${escalatedCddCount} escalated` : ''}
            </p>
          </a>
        </div>
      </header>

      {/* Global inline feedback banners */}
      {errorBanner && (
        <div
          ref={errorRef}
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <p>{errorBanner}</p>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-link shrink-0 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}
      {statusMessage && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
        >
          <p>{statusMessage}</p>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-link shrink-0 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== PACK 1 ==================== */}
      <section
        id="pack-1"
        aria-label="Pack 1: Estate Agency Agreement"
        className="space-y-5 rounded-2xl border border-black/[0.08] bg-white p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">Pack 1</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">
              Prescribed Estate Agency Agreement
            </h2>
            <p className="mt-1 text-sm text-[#52525b]">
              CEA Forms 3, 4, 7, and 8 for residential leases. Enter plain details and Kivilo
              produces the verbatim statutory PDF.
            </p>
          </div>
          {!agreementEditorOpen && (
            <button
              type="button"
              onClick={() => openNewAgreement('FORM_3')}
              className={
                !anyDrawerOpen && nextPrimaryStep === 'PACK_1'
                  ? 'action-primary sm:w-auto'
                  : 'action-secondary sm:w-auto'
              }
            >
              New agency agreement
            </button>
          )}
        </div>

        {/* Existing agreements list */}
        {pack.agreements.length === 0 && !agreementEditorOpen && (
          <div className="rounded-2xl bg-[#f5f5f7] p-5 text-sm text-[#52525b]">
            <p className="font-medium text-ink">No estate agency agreement yet</p>
            <p className="mt-1">
              Create a landlord agreement (Form 3 or Exclusive Form 7) or a tenant agreement (Form 4
              or Exclusive Form 8) pre-filled from this lease.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {FORM_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => openNewAgreement(opt.code)}
                  className="action-secondary text-sm"
                >
                  Start {opt.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {pack.agreements.length > 0 && (
          <div className="space-y-4">
            {pack.agreements.map((agreement) => {
              const badge = documentStatusBadge(agreement.status)
              const busy = agreementBusyId === agreement.id
              const signedSlots = new Set(agreement.clientSignatures.map((s) => s.slot))
              const unsignedClients = agreement.payload.clients.filter(
                (c) => !signedSlots.has(c.slot),
              )
              const buildClientSigningUrl = (email: string | null) => {
                const params = new URLSearchParams({ round: String(agreement.signingRound) })
                if (email) params.set('email', email)
                const path = `/sign/cea/${agreement.id}?${params.toString()}`
                return typeof window !== 'undefined' ? `${window.location.origin}${path}` : path
              }
              const isSigningHere = signingAgreementId === agreement.id
              const selectedClientForSign =
                typeof signingTarget === 'number'
                  ? agreement.payload.clients.find((c) => c.slot === signingTarget)
                  : null

              return (
                <article
                  key={agreement.id}
                  className="space-y-4 rounded-2xl bg-[#f5f5f7] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink">{formLabel(agreement.formCode)}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {agreement.isRenewalAgreement && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-ink">
                            Renewal ({agreement.renewalOrdinal ?? 'Renewal'})
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#52525b] tabular-nums">
                        Agreement date: {formatShortDate(agreement.agreementDate)}
                        {agreement.exclusive && agreement.commencementDate && agreement.expiryDate
                          ? `, Validity: ${formatShortDate(agreement.commencementDate)} to ${formatShortDate(agreement.expiryDate)}`
                          : ''}
                        {`, Commission: ${
                          agreement.payload.commission.mode === 'FIXED_AMOUNT'
                            ? `SGD ${agreement.payload.commission.fixedAmount ?? ''}`
                            : agreement.payload.commission.rentEquivalent ?? ''
                        } (${agreement.payload.commission.gstPayable ? (agreement.payload.commission.gstTreatment === 'INCLUSIVE' ? 'incl. GST' : 'excl. GST') : 'no GST'})`}
                      </p>
                    </div>
                  </div>

                  {/* Party signing tracker */}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl bg-white px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">
                          Salesperson: {agreement.payload.salesperson.name}
                        </span>
                        <span
                          className={
                            agreement.salespersonSignature
                              ? 'font-semibold text-emerald-800'
                              : 'text-[#52525b]'
                          }
                        >
                          {agreement.salespersonSignature ? 'Signed' : 'Pending'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[#52525b] tabular-nums">
                        Reg {agreement.payload.salesperson.registrationNo}
                        {agreement.salespersonSignature
                          ? `, signed ${formatShortDate(agreement.salespersonSignature.signedAt)}`
                          : ''}
                      </p>
                    </div>
                    {agreement.payload.clients.map((client) => {
                      const sig = agreement.clientSignatures.find((s) => s.slot === client.slot)
                      return (
                        <div key={client.slot} className="rounded-xl bg-white px-3.5 py-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {agreement.clientRole === 'LANDLORD' ? 'Landlord' : 'Tenant'}{' '}
                              {client.slot}: {client.name}
                            </span>
                            <span
                              className={
                                sig ? 'font-semibold text-emerald-800' : 'text-[#52525b]'
                              }
                            >
                              {sig ? 'Signed' : 'Pending'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[#52525b] tabular-nums">
                            ID {client.idNumberMasked}
                            {client.email ? `, ${client.email}` : ''}
                            {sig ? `, signed ${formatShortDate(sig.signedAt)}` : ''}
                          </p>
                        </div>
                      )
                    })}
                  </div>

                  {/* Agreement actions */}
                  <div className="action-group">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openAgreementPdf(agreement.id)}
                      className="action-secondary text-sm"
                    >
                      {busy ? 'Working...' : 'View PDF'}
                    </button>

                    {agreement.status !== 'VOIDED' && agreement.status !== 'COMPLETED' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void sendAgreementForSigning(agreement.id)}
                          className="action-secondary text-sm"
                        >
                          Send signing link
                        </button>
                        {agreement.status === 'AWAITING_SIGNATURE' &&
                          unsignedClients.length > 0 &&
                          (agreement.payload.clients.length === 1 ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void copyText(
                                  buildClientSigningUrl(unsignedClients[0].email),
                                  'Client signing link',
                                )
                              }
                              className="action-secondary text-sm"
                            >
                              Copy signing link
                            </button>
                          ) : (
                            unsignedClients.map((client) => (
                              <button
                                key={client.slot}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void copyText(
                                    buildClientSigningUrl(client.email),
                                    `Signing link for ${client.name}`,
                                  )
                                }
                                className="action-secondary text-sm"
                              >
                                Copy link ({client.name})
                              </button>
                            ))
                          ))}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            isSigningHere
                              ? setSigningAgreementId(null)
                              : openInPersonSigning(agreement)
                          }
                          className="action-secondary text-sm"
                        >
                          {isSigningHere ? 'Close signing pad' : 'Sign in person'}
                        </button>
                      </>
                    )}

                    {agreement.status === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditAgreement(agreement)}
                        className="action-secondary text-sm"
                      >
                        Edit draft
                      </button>
                    )}

                    {agreement.status === 'AWAITING_SIGNATURE' &&
                      agreement.clientSignatures.length === 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAgreementAction(agreement.id, 'recall')}
                          className="action-secondary text-sm"
                        >
                          Recall to draft
                        </button>
                      )}

                    {agreement.status !== 'COMPLETED' && agreement.status !== 'VOIDED' && (
                      confirmVoidId === agreement.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAgreementAction(agreement.id, 'void')}
                            className="action-danger-confirm text-sm"
                          >
                            Confirm void Form {agreement.formNumber}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmVoidId(null)}
                            className="action-secondary text-sm"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmVoidId(agreement.id)}
                          className="action-danger text-sm"
                        >
                          Void
                        </button>
                      )
                    )}
                  </div>

                  {/* Inline in-person signing drawer */}
                  {isSigningHere && agreement.status !== 'COMPLETED' && agreement.status !== 'VOIDED' && (
                    <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-4">
                      <div>
                        <p className="text-sm font-semibold text-ink">Sign in person on this device</p>
                        <p className="mt-0.5 text-xs text-[#52525b]">
                          Choose who is signing now, confirm initials for every page, and draw their
                          signature below.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {!agreement.salespersonSignature && (
                          <button
                            type="button"
                            onClick={() => {
                              setSigningTarget('SALESPERSON')
                              setSigningInitials(
                                initialsFromName(agreement.payload.salesperson.name),
                              )
                              setInterpreterSigData(null)
                            }}
                            className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                              signingTarget === 'SALESPERSON'
                                ? 'border-brand-600 bg-brand-50 text-brand-700'
                                : 'border-gray-200 bg-[#f5f5f7] text-ink'
                            }`}
                          >
                            Salesperson ({agreement.payload.salesperson.name})
                          </button>
                        )}
                        {unsignedClients.map((client) => (
                          <button
                            key={client.slot}
                            type="button"
                            onClick={() => {
                              setSigningTarget(client.slot)
                              setSigningInitials(initialsFromName(client.name))
                              setInterpreterSigData(null)
                            }}
                            className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                              signingTarget === client.slot
                                ? 'border-brand-600 bg-brand-50 text-brand-700'
                                : 'border-gray-200 bg-[#f5f5f7] text-ink'
                            }`}
                          >
                            {agreement.clientRole === 'LANDLORD' ? 'Landlord' : 'Tenant'}{' '}
                            {client.slot} ({client.name})
                          </button>
                        ))}
                      </div>

                      <div>
                        <label
                          htmlFor={`sign-initials-${agreement.id}`}
                          className="block text-xs font-medium text-[#52525b]"
                        >
                          Initials for every page and marked deletions
                        </label>
                        <input
                          id={`sign-initials-${agreement.id}`}
                          type="text"
                          maxLength={8}
                          value={signingInitials}
                          onChange={(e) => setSigningInitials(e.target.value.toUpperCase())}
                          className="field mt-1 max-w-[140px] uppercase tracking-wider"
                        />
                      </div>

                      {selectedClientForSign?.hasInterpreter && (
                        <div className="space-y-2">
                          {interpreterSigData ? (
                            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                              <span>
                                Interpreter signature captured for{' '}
                                <strong>{selectedClientForSign.interpreterName}</strong>.
                              </span>
                              <button
                                type="button"
                                onClick={() => setInterpreterSigData(null)}
                                className="text-link text-xs"
                              >
                                Clear
                              </button>
                            </div>
                          ) : (
                            <SignatureCanvas
                              label={`Interpreter signature (${selectedClientForSign.interpreterName ?? 'Interpreter'})`}
                              onSign={async (img) => {
                                setInterpreterSigData(img)
                              }}
                            />
                          )}
                        </div>
                      )}

                      <SignatureCanvas
                        key={`${agreement.id}-${signingTarget}`}
                        label={
                          signingTarget === 'SALESPERSON'
                            ? `${agreement.payload.salesperson.name} (Salesperson)`
                            : `${selectedClientForSign?.name ?? 'Client'} (${
                                agreement.clientRole === 'LANDLORD' ? 'Landlord' : 'Tenant'
                              } ${signingTarget})`
                        }
                        blocked={Boolean(
                          selectedClientForSign?.hasInterpreter && !interpreterSigData,
                        )}
                        note={
                          selectedClientForSign?.hasInterpreter && !interpreterSigData
                            ? 'Capture the interpreter signature above first.'
                            : null
                        }
                        onSign={(imageData) =>
                          submitAgreementInPersonSignature(agreement, imageData)
                        }
                      />
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}

        {/* Agreement Create / Edit Drawer */}
        {agreementEditorOpen && (
          <form
            onSubmit={(e) => void saveAgreementDraft(e)}
            className="space-y-6 rounded-2xl bg-[#f5f5f7] p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-ink">
                  {editingAgreementId
                    ? `Edit CEA Form ${activeAgreementMeta.number} draft`
                    : 'Prepare CEA Estate Agency Agreement'}
                </h3>
                <p className="mt-1 text-xs text-[#52525b]">
                  Pre-filled from your tenancy and profile. All ID numbers are encrypted at rest and
                  masked on screen.
                </p>
              </div>
              <button
                type="button"
                onClick={closeAgreementEditor}
                className="action-secondary shrink-0 text-sm"
              >
                Cancel
              </button>
            </div>

            {/* Form type picker */}
            <div>
              <p className="text-sm font-semibold text-ink">Choose CEA form</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {FORM_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={agreementForm.formCode === opt.code}
                    onClick={() => switchAgreementFormCode(opt.code)}
                    className={`rounded-xl border p-3 text-left transition ${
                      agreementForm.formCode === opt.code
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-black/[0.08] bg-white text-ink hover:bg-gray-50'
                    }`}
                  >
                    <p className="text-sm font-semibold">{opt.title}</p>
                    <p className="mt-0.5 text-xs opacity-80">{opt.subtitle}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Dates & Exclusive validity */}
            <div className="space-y-4 rounded-2xl bg-white p-4">
              <p className="text-sm font-semibold text-ink">Dates &amp; property</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cea-agreement-date" className="block text-sm font-medium text-gray-700">
                    Agreement date
                  </label>
                  <input
                    id="cea-agreement-date"
                    type="date"
                    required
                    value={agreementForm.agreementDate}
                    onChange={(e) => {
                      const nextDate = e.target.value
                      setAgreementForm((cur) => {
                        const startIso = cur.commencementOnAgreementDate
                          ? nextDate
                          : cur.commencementDate || nextDate
                        return {
                          ...cur,
                          agreementDate: nextDate,
                          expiryDate: activeAgreementMeta.exclusive
                            ? clampExclusiveExpiry(startIso, cur.expiryDate)
                            : cur.expiryDate,
                        }
                      })
                    }}
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-property-desc" className="block text-sm font-medium text-gray-700">
                    Property address or description
                  </label>
                  <input
                    id="cea-property-desc"
                    type="text"
                    required
                    value={agreementForm.propertyDescription}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, propertyDescription: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              </div>

              {activeAgreementMeta.exclusive && (
                <div className="space-y-3 border-t border-black/[0.06] pt-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={agreementForm.commencementOnAgreementDate}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setAgreementForm((cur) => {
                            const startIso = checked
                              ? cur.agreementDate
                              : cur.commencementDate || cur.agreementDate
                            return {
                              ...cur,
                              commencementOnAgreementDate: checked,
                              commencementDate: startIso,
                              expiryDate: clampExclusiveExpiry(startIso, cur.expiryDate),
                            }
                          })
                        }}
                        className="size-4 accent-brand-600"
                      />
                      <span>Starts on agreement date</span>
                    </label>
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={agreementForm.isRenewalAgreement}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            isRenewalAgreement: e.target.checked,
                          }))
                        }
                        className="size-4 accent-brand-600"
                      />
                      <span>This is a renewal of an exclusive agreement</span>
                    </label>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    {!agreementForm.commencementOnAgreementDate && (
                      <div>
                        <label
                          htmlFor="cea-commencement-date"
                          className="block text-sm font-medium text-gray-700"
                        >
                          Start date
                        </label>
                        <input
                          id="cea-commencement-date"
                          type="date"
                          required
                          value={agreementForm.commencementDate}
                          onChange={(e) => {
                            const nextStart = e.target.value
                            setAgreementForm((cur) => ({
                              ...cur,
                              commencementDate: nextStart,
                              expiryDate: clampExclusiveExpiry(nextStart, cur.expiryDate),
                            }))
                          }}
                          className="field mt-1"
                        />
                      </div>
                    )}
                    <div>
                      <label htmlFor="cea-expiry-date" className="block text-sm font-medium text-gray-700">
                        Expiry date (max 3 months)
                      </label>
                      <input
                        id="cea-expiry-date"
                        type="date"
                        required
                        min={effectiveCommencementDate}
                        max={maxAllowedExpiry}
                        value={agreementForm.expiryDate}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            expiryDate: clampExclusiveExpiry(
                              effectiveCommencementDate,
                              e.target.value,
                            ),
                          }))
                        }
                        className="field mt-1"
                      />
                      <p className="mt-1 text-xs text-[#52525b] tabular-nums">
                        CEA 3-calendar-month cap: latest expiry is {formatShortDate(maxAllowedExpiry)}.
                      </p>
                    </div>
                    {agreementForm.isRenewalAgreement && (
                      <div>
                        <label
                          htmlFor="cea-renewal-ordinal"
                          className="block text-sm font-medium text-gray-700"
                        >
                          Which renewal
                        </label>
                        <input
                          id="cea-renewal-ordinal"
                          type="text"
                          required
                          placeholder="e.g. 1st, 2nd"
                          value={agreementForm.renewalOrdinal}
                          onChange={(e) =>
                            setAgreementForm((cur) => ({ ...cur, renewalOrdinal: e.target.value }))
                          }
                          className="field mt-1"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {agreementForm.formCode === 'FORM_7' && (
                <div className="space-y-3 border-t border-black/[0.06] pt-3">
                  <p className="text-sm font-semibold text-ink">Expected rental (Form 7 Clause 5)</p>
                  <div className="grid gap-4 sm:grid-cols-3">
                    {(() => {
                      const expectedRentalError = expectedRentalInputProblem(
                        agreementForm.expectedRentalNumeric,
                      )
                      return (
                        <div>
                          <label htmlFor="cea-exp-num" className="block text-sm font-medium text-gray-700">
                            Amount (SGD)
                          </label>
                          <input
                            id="cea-exp-num"
                            type="text"
                            required
                            placeholder="e.g. 3800"
                            aria-invalid={expectedRentalError !== null}
                            value={agreementForm.expectedRentalNumeric}
                            onChange={(e) => {
                              const val = e.target.value
                              setAgreementForm((cur) => ({
                                ...cur,
                                expectedRentalNumeric: val,
                                expectedRentalWords: amountToWords(val),
                              }))
                            }}
                            className="field mt-1"
                          />
                          {expectedRentalError && (
                            <p role="alert" className="mt-1 text-xs text-red-700">
                              {expectedRentalError}
                            </p>
                          )}
                        </div>
                      )
                    })()}
                    <div>
                      <label htmlFor="cea-exp-words" className="block text-sm font-medium text-gray-700">
                        Amount in words
                      </label>
                      <input
                        id="cea-exp-words"
                        type="text"
                        required
                        placeholder="Three Thousand Eight Hundred Only"
                        value={agreementForm.expectedRentalWords}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            expectedRentalWords: e.target.value,
                          }))
                        }
                        className="field mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="cea-exp-period" className="block text-sm font-medium text-gray-700">
                        Rental period
                      </label>
                      <input
                        id="cea-exp-period"
                        type="text"
                        required
                        placeholder="month"
                        value={agreementForm.expectedRentalPeriod}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            expectedRentalPeriod: e.target.value,
                          }))
                        }
                        className="field mt-1"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Clients (1 to 4 Landlords or Tenants) */}
            <div className="space-y-4 rounded-2xl bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {activeAgreementMeta.role === 'LANDLORD' ? 'Landlord(s)' : 'Tenant(s)'} (up to 4)
                  </p>
                  <p className="text-xs text-[#52525b]">
                    Add joint owners or co-tenants if more than one person is signing.
                  </p>
                </div>
                {agreementForm.clients.length < 4 && (
                  <button
                    type="button"
                    onClick={addClientSlot}
                    className="action-secondary text-sm"
                  >
                    Add {activeAgreementMeta.role === 'LANDLORD' ? 'landlord' : 'tenant'}
                  </button>
                )}
              </div>

              {agreementForm.clients.map((client, idx) => (
                <div
                  key={client.slot}
                  className="space-y-3 rounded-xl border border-black/[0.08] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {activeAgreementMeta.role === 'LANDLORD' ? 'Landlord' : 'Tenant'}{' '}
                      {client.slot}
                    </p>
                    {agreementForm.clients.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeClientSlot(client.slot)}
                        className="text-link text-xs"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`cea-client-name-${client.slot}`}
                        className="block text-xs font-medium text-gray-700"
                      >
                        Full name (as on ID)
                      </label>
                      <input
                        id={`cea-client-name-${client.slot}`}
                        type="text"
                        required
                        value={client.name}
                        onChange={(e) =>
                          setAgreementForm((cur) => {
                            const next = cur.clients.slice()
                            next[idx] = { ...next[idx], name: e.target.value }
                            return { ...cur, clients: next }
                          })
                        }
                        className="field mt-1"
                      />
                    </div>
                    {(() => {
                      const reusableId = canReuseSavedClientId(client)
                      return (
                        <div>
                          <label
                            htmlFor={`cea-client-id-${client.slot}`}
                            className="block text-xs font-medium text-gray-700"
                          >
                            NRIC, FIN, Passport, or UEN
                          </label>
                          <input
                            id={`cea-client-id-${client.slot}`}
                            type="text"
                            required={!reusableId}
                            placeholder={
                              reusableId
                                ? 'Leave blank to keep saved ID'
                                : 'e.g. S1234567A'
                            }
                            value={client.idNumber}
                            onChange={(e) =>
                              setAgreementForm((cur) => {
                                const next = cur.clients.slice()
                                next[idx] = { ...next[idx], idNumber: e.target.value }
                                return { ...cur, clients: next }
                              })
                            }
                            className="field mt-1"
                          />
                          {reusableId && client.existingMaskedId && (
                            <p className="mt-1 text-xs text-[#52525b]">
                              On file ({client.existingMaskedId}). Leave blank to keep saved ID.
                            </p>
                          )}
                        </div>
                      )
                    })()}
                    <div>
                      <label
                        htmlFor={`cea-client-addr-${client.slot}`}
                        className="block text-xs font-medium text-gray-700"
                      >
                        Address
                      </label>
                      <input
                        id={`cea-client-addr-${client.slot}`}
                        type="text"
                        required
                        value={client.address}
                        onChange={(e) =>
                          setAgreementForm((cur) => {
                            const next = cur.clients.slice()
                            next[idx] = { ...next[idx], address: e.target.value }
                            return { ...cur, clients: next }
                          })
                        }
                        className="field mt-1"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`cea-client-email-${client.slot}`}
                        className="block text-xs font-medium text-gray-700"
                      >
                        Email (for remote signing and PDF copy)
                      </label>
                      <input
                        id={`cea-client-email-${client.slot}`}
                        type="email"
                        value={client.email}
                        onChange={(e) =>
                          setAgreementForm((cur) => {
                            const next = cur.clients.slice()
                            next[idx] = { ...next[idx], email: e.target.value }
                            return { ...cur, clients: next }
                          })
                        }
                        className="field mt-1"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#52525b]">
                    <input
                      type="checkbox"
                      checked={client.hasInterpreter}
                      onChange={(e) =>
                        setAgreementForm((cur) => {
                          const next = cur.clients.slice()
                          next[idx] = { ...next[idx], hasInterpreter: e.target.checked }
                          return { ...cur, clients: next }
                        })
                      }
                      className="size-4 accent-brand-600"
                    />
                    <span>Signed through an interpreter</span>
                  </label>
                  {client.hasInterpreter && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`cea-interp-name-${client.slot}`}
                          className="block text-xs font-medium text-gray-700"
                        >
                          Interpreter full name
                        </label>
                        <input
                          id={`cea-interp-name-${client.slot}`}
                          type="text"
                          required
                          value={client.interpreterName}
                          onChange={(e) =>
                            setAgreementForm((cur) => {
                              const next = cur.clients.slice()
                              next[idx] = { ...next[idx], interpreterName: e.target.value }
                              return { ...cur, clients: next }
                            })
                          }
                          className="field mt-1"
                        />
                      </div>
                      {(() => {
                        const reusableInterpreterId = canReuseSavedInterpreterId(client)
                        return (
                          <div>
                            <label
                              htmlFor={`cea-interp-id-${client.slot}`}
                              className="block text-xs font-medium text-gray-700"
                            >
                              Interpreter NRIC or Passport
                            </label>
                            <input
                              id={`cea-interp-id-${client.slot}`}
                              type="text"
                              required={!reusableInterpreterId}
                              placeholder={
                                reusableInterpreterId
                                  ? 'Leave blank to keep saved ID'
                                  : 'e.g. S1234567A'
                              }
                              value={client.interpreterIdNumber}
                              onChange={(e) =>
                                setAgreementForm((cur) => {
                                  const next = cur.clients.slice()
                                  next[idx] = { ...next[idx], interpreterIdNumber: e.target.value }
                                  return { ...cur, clients: next }
                                })
                              }
                              className="field mt-1"
                            />
                            {reusableInterpreterId && client.existingInterpreterMaskedId && (
                              <p className="mt-1 text-xs text-[#52525b]">
                                On file ({client.existingInterpreterMaskedId}). Leave blank to keep
                                saved ID.
                              </p>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Commission & GST */}
            <div className="space-y-4 rounded-2xl bg-white p-4">
              <p className="text-sm font-semibold text-ink">Commission &amp; GST</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cea-lease-period" className="block text-sm font-medium text-gray-700">
                    Lease period
                  </label>
                  <input
                    id="cea-lease-period"
                    type="text"
                    required
                    placeholder="e.g. 24 months"
                    value={agreementForm.leasePeriod}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, leasePeriod: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <span className="block text-sm font-medium text-gray-700">Commission basis</span>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    {(
                      [
                        ['RENT_EQUIVALENT', 'Share of rent'],
                        ['FIXED_AMOUNT', 'Fixed SGD'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          setAgreementForm((cur) => ({ ...cur, commissionMode: mode }))
                        }
                        className={`min-h-12 rounded-xl border px-3 text-sm font-semibold transition ${
                          agreementForm.commissionMode === mode
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {agreementForm.commissionMode === 'FIXED_AMOUNT' ? (
                <div>
                  <label htmlFor="cea-comm-fixed" className="block text-sm font-medium text-gray-700">
                    Commission amount (SGD)
                  </label>
                  <input
                    id="cea-comm-fixed"
                    type="text"
                    required
                    placeholder="e.g. 3800"
                    value={agreementForm.fixedAmount}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, fixedAmount: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="cea-comm-rent" className="block text-sm font-medium text-gray-700">
                    Commission as portion of rent
                  </label>
                  <input
                    id="cea-comm-rent"
                    type="text"
                    required
                    placeholder="e.g. 1 month or half a month"
                    value={agreementForm.rentEquivalent}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, rentEquivalent: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={agreementForm.gstPayable}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, gstPayable: e.target.checked }))
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span>GST is payable on commission</span>
                </label>
                {agreementForm.gstPayable && (
                  <div className="flex items-center gap-2">
                    {(['EXCLUSIVE', 'INCLUSIVE'] as const).map((treatment) => (
                      <button
                        key={treatment}
                        type="button"
                        onClick={() =>
                          setAgreementForm((cur) => ({ ...cur, gstTreatment: treatment }))
                        }
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                          agreementForm.gstTreatment === treatment
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                        }`}
                      >
                        {treatment === 'EXCLUSIVE' ? 'Exclusive of GST' : 'Inclusive of GST'}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!activeAgreementMeta.exclusive && (
                <div>
                  <label htmlFor="cea-lease-record" className="block text-sm font-medium text-gray-700">
                    Introduced counterparty record (optional)
                  </label>
                  <input
                    id="cea-lease-record"
                    type="text"
                    placeholder="Name, address, and lease date if already signed"
                    value={agreementForm.leaseRecord}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, leaseRecord: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              )}

              {/* Renewal commission */}
              <div className="space-y-3 border-t border-black/[0.06] pt-3">
                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={agreementForm.renewalPayable}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, renewalPayable: e.target.checked }))
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span>Further commission payable on lease renewal</span>
                </label>
                {agreementForm.renewalPayable && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="cea-ren-ord" className="block text-xs font-medium text-gray-700">
                        Which renewal
                      </label>
                      <input
                        id="cea-ren-ord"
                        type="text"
                        required
                        placeholder="1st"
                        value={agreementForm.renewalCommissionOrdinal}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            renewalCommissionOrdinal: e.target.value,
                          }))
                        }
                        className="field mt-1"
                      />
                    </div>
                    <div>
                      <label htmlFor="cea-ren-amt" className="block text-xs font-medium text-gray-700">
                        Renewal commission ({agreementForm.renewalCommissionMode === 'FIXED_AMOUNT' ? 'SGD' : 'rent portion'})
                      </label>
                      <input
                        id="cea-ren-amt"
                        type="text"
                        required
                        placeholder={
                          agreementForm.renewalCommissionMode === 'FIXED_AMOUNT'
                            ? 'e.g. 1900'
                            : 'e.g. half a month'
                        }
                        value={
                          agreementForm.renewalCommissionMode === 'FIXED_AMOUNT'
                            ? agreementForm.renewalFixedAmount
                            : agreementForm.renewalRentEquivalent
                        }
                        onChange={(e) =>
                          setAgreementForm((cur) =>
                            cur.renewalCommissionMode === 'FIXED_AMOUNT'
                              ? { ...cur, renewalFixedAmount: e.target.value }
                              : { ...cur, renewalRentEquivalent: e.target.value },
                          )
                        }
                        className="field mt-1"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            renewalCommissionMode:
                              cur.renewalCommissionMode === 'FIXED_AMOUNT'
                                ? 'RENT_EQUIVALENT'
                                : 'FIXED_AMOUNT',
                          }))
                        }
                        className="text-link mt-1 text-xs"
                      >
                        Switch to{' '}
                        {agreementForm.renewalCommissionMode === 'FIXED_AMOUNT'
                          ? 'share of rent'
                          : 'fixed SGD'}
                      </button>
                    </div>
                    <div>
                      <label htmlFor="cea-ren-period" className="block text-xs font-medium text-gray-700">
                        Renewal lease period
                      </label>
                      <input
                        id="cea-ren-period"
                        type="text"
                        required
                        placeholder="12 months"
                        value={agreementForm.renewalLeasePeriod}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({
                            ...cur,
                            renewalLeasePeriod: e.target.value,
                          }))
                        }
                        className="field mt-1"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Disclosures, Co-broking, Warranty, Additional Terms */}
            <div className="space-y-4 rounded-2xl bg-white p-4">
              <p className="text-sm font-semibold text-ink">Disclosures &amp; terms</p>

              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={agreementForm.coBrokingAllowed}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, coBrokingAllowed: e.target.checked }))
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span>Allow co-broking with other agencies</span>
                </label>
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={agreementForm.hasConflict}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, hasConflict: e.target.checked }))
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span>Declare a conflict or potential conflict of interest</span>
                </label>
              </div>

              {agreementForm.hasConflict && (
                <div>
                  <label htmlFor="cea-conflict-details" className="block text-sm font-medium text-gray-700">
                    Conflict of interest details
                  </label>
                  <textarea
                    id="cea-conflict-details"
                    required
                    rows={2}
                    value={agreementForm.conflictDetails}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, conflictDetails: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              )}

              {activeAgreementMeta.role === 'LANDLORD' && (
                <div>
                  <span className="block text-sm font-medium text-gray-700">Landlord authority</span>
                  <div className="mt-1 grid gap-2 sm:grid-cols-2">
                    {(
                      [
                        ['OWNER', 'Legal owner of the property'],
                        ['DULY_AUTHORISED', 'Authorised to lease on owner behalf'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() =>
                          setAgreementForm((cur) => ({ ...cur, landlordWarranty: value }))
                        }
                        className={`min-h-12 rounded-xl border px-3 text-left text-sm font-semibold ${
                          agreementForm.landlordWarranty === value
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="cea-add-terms" className="block text-sm font-medium text-gray-700">
                    Additional terms (optional)
                  </label>
                  <textarea
                    id="cea-add-terms"
                    rows={3}
                    placeholder="Cannot conflict with prescribed CEA terms. Longer terms print automatically on a pink attachment sheet."
                    value={agreementForm.additionalTerms}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, additionalTerms: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-add-terms-date" className="block text-sm font-medium text-gray-700">
                    Additional terms date (optional)
                  </label>
                  <input
                    id="cea-add-terms-date"
                    type="date"
                    value={agreementForm.additionalTermsDate}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({
                        ...cur,
                        additionalTermsDate: e.target.value,
                      }))
                    }
                    className="field mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Estate Agent & Salesperson details */}
            <div className="space-y-4 rounded-2xl bg-white p-4">
              <p className="text-sm font-semibold text-ink">Estate Agent &amp; Salesperson</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="cea-ea-name" className="block text-xs font-medium text-gray-700">
                    Estate Agent name
                  </label>
                  <input
                    id="cea-ea-name"
                    type="text"
                    required
                    value={agreementForm.estateAgentName}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, estateAgentName: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-ea-lic" className="block text-xs font-medium text-gray-700">
                    EA Licence No.
                  </label>
                  <input
                    id="cea-ea-lic"
                    type="text"
                    required
                    placeholder="e.g. L3008022J"
                    value={agreementForm.estateAgentLicenceNo}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({
                        ...cur,
                        estateAgentLicenceNo: e.target.value,
                      }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-ea-addr" className="block text-xs font-medium text-gray-700">
                    EA office address
                  </label>
                  <input
                    id="cea-ea-addr"
                    type="text"
                    required
                    value={agreementForm.estateAgentAddress}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, estateAgentAddress: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-gray-700">
                  Signing capacity (Schedule 1 Note 13/14)
                </span>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['SALESPERSON', 'Salesperson representing the Estate Agent'],
                      ['ESTATE_AGENT', 'Estate Agent (natural person)'],
                    ] as const
                  ).map(([capacity, label]) => (
                    <button
                      key={capacity}
                      type="button"
                      aria-pressed={agreementForm.salespersonCapacity === capacity}
                      onClick={() =>
                        setAgreementForm((cur) => ({ ...cur, salespersonCapacity: capacity }))
                      }
                      className={`min-h-11 rounded-xl border px-3 text-left text-xs font-semibold transition ${
                        agreementForm.salespersonCapacity === capacity
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="cea-sp-name" className="block text-xs font-medium text-gray-700">
                    {agreementForm.salespersonCapacity === 'ESTATE_AGENT'
                      ? 'Estate Agent (natural person) full name'
                      : 'Salesperson full name'}
                  </label>
                  <input
                    id="cea-sp-name"
                    type="text"
                    required
                    value={agreementForm.salespersonName}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, salespersonName: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-sp-reg" className="block text-xs font-medium text-gray-700">
                    CEA Registration No.
                  </label>
                  <input
                    id="cea-sp-reg"
                    type="text"
                    required
                    placeholder="e.g. R012345A"
                    value={agreementForm.salespersonRegistrationNo}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({
                        ...cur,
                        salespersonRegistrationNo: e.target.value,
                      }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="cea-sp-tel" className="block text-xs font-medium text-gray-700">
                    Telephone
                  </label>
                  <input
                    id="cea-sp-tel"
                    type="tel"
                    required
                    value={agreementForm.salespersonTelephone}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({
                        ...cur,
                        salespersonTelephone: e.target.value,
                      }))
                    }
                    className="field mt-1"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cea-sp-addr" className="block text-xs font-medium text-gray-700">
                    Salesperson business address
                  </label>
                  <input
                    id="cea-sp-addr"
                    type="text"
                    required
                    value={agreementForm.salespersonAddress}
                    onChange={(e) =>
                      setAgreementForm((cur) => ({ ...cur, salespersonAddress: e.target.value }))
                    }
                    className="field mt-1"
                  />
                </div>
                {(() => {
                  const reusableSalespersonId = canReuseSavedSalespersonId()
                  return (
                    <div>
                      <label htmlFor="cea-sp-id" className="block text-xs font-medium text-gray-700">
                        Salesperson NRIC, FIN, Passport, or UEN
                      </label>
                      <input
                        id="cea-sp-id"
                        type="text"
                        required={!reusableSalespersonId}
                        placeholder={
                          reusableSalespersonId
                            ? 'Leave blank to keep saved ID'
                            : 'e.g. S1234567A'
                        }
                        value={agreementForm.salespersonIdNumber}
                        onChange={(e) =>
                          setAgreementForm((cur) => ({ ...cur, salespersonIdNumber: e.target.value }))
                        }
                        className="field mt-1"
                      />
                      {reusableSalespersonId && agreementForm.existingSalespersonMaskedId && (
                        <p className="mt-1 text-xs text-[#52525b]">
                          On file ({agreementForm.existingSalespersonMaskedId}). Leave blank to keep
                          saved ID.
                        </p>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>

            <div className="action-group">
              <button type="submit" disabled={savingAgreement} className="action-primary">
                {savingAgreement
                  ? 'Saving draft...'
                  : editingAgreementId
                    ? `Update Form ${activeAgreementMeta.number} draft`
                    : `Save Form ${activeAgreementMeta.number} draft`}
              </button>
              <button
                type="button"
                disabled={savingAgreement}
                onClick={closeAgreementEditor}
                className="action-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ==================== PACK 2 ==================== */}
      <section
        id="pack-2"
        aria-label="Pack 2: Occupier and Pass Verification Checklist"
        className="space-y-6 rounded-2xl border border-black/[0.08] bg-white p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">Pack 2</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">
              Occupier &amp; Pass Verification Checklist (Annex A)
            </h2>
            <p className="mt-1 text-sm text-[#52525b]">
              Check every tenant and occupier moving in, upload ICA, FileSG, or MOM verification
              screenshots, and collect declarations.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              documentStatusBadge(pack.summary.checklistStatus).className
            }`}
          >
            {documentStatusBadge(pack.summary.checklistStatus).label}
          </span>
        </div>

        {/* Direct official external verification portals */}
        <div className="rounded-2xl bg-[#f5f5f7] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
            Official Singapore verification portals
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
            <a
              href="https://eservices.ica.gov.sg/ipienquiry/"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-white px-3.5 py-3 text-sm transition-colors hover:bg-gray-50"
            >
              <p className="font-semibold text-brand-700 underline decoration-1 underline-offset-4">
                ICA e-Services
              </p>
              <p className="mt-0.5 text-xs text-[#52525b]">NRIC and physical ICA passes</p>
            </a>
            <a
              href="https://www.file.gov.sg/verify"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-white px-3.5 py-3 text-sm transition-colors hover:bg-gray-50"
            >
              <p className="font-semibold text-brand-700 underline decoration-1 underline-offset-4">
                FileSG Verify
              </p>
              <p className="mt-0.5 text-xs text-[#52525b]">Digital Long-Term Passes (LTP)</p>
            </a>
            <a
              href="https://www.mom.gov.sg/eservices/sgworkpass"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-white px-3.5 py-3 text-sm transition-colors hover:bg-gray-50"
            >
              <p className="font-semibold text-brand-700 underline decoration-1 underline-offset-4">
                MOM SGWorkPass
              </p>
              <p className="mt-0.5 text-xs text-[#52525b]">EP, S Pass, and Work Permits</p>
            </a>
          </div>
        </div>

        {/* Occupier roster */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-ink">Tenants &amp; occupiers</h3>
              <p className="text-xs text-[#52525b]">
                List everyone staying at the property, with their pass type and expiry date.
              </p>
            </div>
            {!checklistLocked && !occupierFormOpen && (
              <div className="flex flex-wrap gap-2">
                {occupiers.length === 0 && (
                  <button
                    type="button"
                    onClick={() => openAddOccupier('MAIN_TENANT', pack.defaults.tenant.name)}
                    className="action-secondary text-sm"
                  >
                    Add main tenant ({pack.defaults.tenant.name})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAddOccupier('OCCUPIER')}
                  className="action-secondary text-sm"
                >
                  Add occupier
                </button>
              </div>
            )}
          </div>

          {occupiers.length === 0 && !occupierFormOpen && (
            <p className="rounded-xl bg-[#f5f5f7] px-4 py-3 text-sm text-[#52525b]">
              No occupiers recorded yet. Add the main tenant and any co-tenants or family occupiers.
            </p>
          )}

          {occupiers.length > 0 && (
            <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#f5f5f7]">
              {occupiers.map((occ, idx) => (
                <li
                  key={occ.id ?? `${occ.fullName}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{occ.fullName}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[#52525b]">
                        {occ.role === 'MAIN_TENANT'
                          ? 'Main tenant'
                          : occ.role === 'CO_TENANT'
                            ? 'Co-tenant'
                            : 'Occupier'}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-ink">
                        {occ.residency}
                      </span>
                    </div>
                    <p className="text-xs text-[#52525b] tabular-nums">
                      {PASS_TYPE_LABELS[occ.idOrPassType]}
                      {occ.idNumberMasked ? `, ID ${occ.idNumberMasked}` : ''}
                      {occ.passExpiryDate ? `, Pass expires ${formatShortDate(occ.passExpiryDate)}` : ''}
                      {occ.verificationPortal
                        ? `, Verified via ${PORTAL_LABELS[occ.verificationPortal]}`
                        : ''}
                      {occ.faceToFaceVerified ? ', Seen in person' : ''}
                    </p>
                  </div>
                  {!checklistLocked && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditOccupier(idx)}
                        className="text-link text-xs font-medium"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => removeOccupier(idx)}
                        className="text-xs font-medium text-red-700 underline underline-offset-4"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Inline Add / Edit Occupier Panel */}
          {occupierFormOpen && !checklistLocked && (
            <div className="space-y-4 rounded-2xl bg-[#f5f5f7] p-4">
              <p className="text-sm font-semibold text-ink">
                {editingOccupierIndex !== null ? 'Edit occupier' : 'Add tenant or occupier'}
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="occ-name" className="block text-xs font-medium text-gray-700">
                    Full name
                  </label>
                  <input
                    id="occ-name"
                    type="text"
                    value={occupierDraft.fullName}
                    onChange={(e) => {
                      setOccupierError(null)
                      setOccupierDraft((cur) => ({ ...cur, fullName: e.target.value }))
                    }}
                    className="field mt-1 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="occ-role" className="block text-xs font-medium text-gray-700">
                    Role
                  </label>
                  <select
                    id="occ-role"
                    value={occupierDraft.role}
                    onChange={(e) =>
                      setOccupierDraft((cur) => ({
                        ...cur,
                        role: e.target.value as DraftOccupier['role'],
                      }))
                    }
                    className="field mt-1 bg-white"
                  >
                    <option value="MAIN_TENANT">Main tenant</option>
                    <option value="CO_TENANT">Co-tenant</option>
                    <option value="OCCUPIER">Occupier</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="occ-residency" className="block text-xs font-medium text-gray-700">
                    Residency status
                  </label>
                  <select
                    id="occ-residency"
                    value={occupierDraft.residency}
                    onChange={(e) => {
                      const nextRes = e.target.value as OccupierResidency
                      setOccupierError(null)
                      setOccupierDraft((cur) =>
                        nextRes === 'FOREIGNER'
                          ? {
                              ...cur,
                              residency: nextRes,
                              idOrPassType:
                                cur.idOrPassType === 'NRIC' ? 'EMPLOYMENT_PASS' : cur.idOrPassType,
                              verificationPortal:
                                cur.verificationPortal === 'ICA_NRIC'
                                  ? ''
                                  : cur.verificationPortal,
                            }
                          : {
                              ...cur,
                              residency: nextRes,
                              idOrPassType: 'NRIC',
                              isDigitalLtp: false,
                              passExpiryDate: '',
                              passportExpiryDate: '',
                              verificationPortal: 'ICA_NRIC',
                            },
                      )
                    }}
                    className="field mt-1 bg-white"
                  >
                    <option value="SC">Singapore Citizen (SC)</option>
                    <option value="SPR">Permanent Resident (SPR)</option>
                    <option value="FOREIGNER">Foreigner</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="occ-pass" className="block text-xs font-medium text-gray-700">
                    ID or pass type
                  </label>
                  <select
                    id="occ-pass"
                    value={occupierDraft.idOrPassType}
                    onChange={(e) => {
                      setOccupierError(null)
                      setOccupierDraft((cur) => ({
                        ...cur,
                        idOrPassType: e.target.value as OccupierPassType,
                      }))
                    }}
                    className="field mt-1 bg-white"
                  >
                    {Object.entries(PASS_TYPE_LABELS)
                      .filter(([val]) =>
                        occupierDraft.residency === 'FOREIGNER' ? val !== 'NRIC' : val === 'NRIC',
                      )
                      .map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="occ-id-no" className="block text-xs font-medium text-gray-700">
                    ID or FIN number (optional)
                    {occupierDraft.idNumberMasked ? ` (${occupierDraft.idNumberMasked})` : ''}
                  </label>
                  <input
                    id="occ-id-no"
                    type="text"
                    value={occupierDraft.idNumber}
                    onChange={(e) => {
                      setOccupierError(null)
                      setOccupierDraft((cur) => ({ ...cur, idNumber: e.target.value }))
                    }}
                    className="field mt-1 bg-white"
                  />
                </div>
                {occupierDraft.residency === 'FOREIGNER' && (
                  <>
                    <div>
                      <label htmlFor="occ-pass-exp" className="block text-xs font-medium text-gray-700">
                        Pass expiry date
                      </label>
                      <input
                        id="occ-pass-exp"
                        type="date"
                        value={occupierDraft.passExpiryDate}
                        onChange={(e) =>
                          setOccupierDraft((cur) => ({ ...cur, passExpiryDate: e.target.value }))
                        }
                        className="field mt-1 bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="occ-passport-exp" className="block text-xs font-medium text-gray-700">
                        Passport expiry date (if foreigner)
                      </label>
                      <input
                        id="occ-passport-exp"
                        type="date"
                        value={occupierDraft.passportExpiryDate}
                        onChange={(e) =>
                          setOccupierDraft((cur) => ({
                            ...cur,
                            passportExpiryDate: e.target.value,
                          }))
                        }
                        className="field mt-1 bg-white"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="occ-portal" className="block text-xs font-medium text-gray-700">
                    Verified on portal
                  </label>
                  <select
                    id="occ-portal"
                    value={occupierDraft.verificationPortal}
                    onChange={(e) => {
                      setOccupierError(null)
                      setOccupierDraft((cur) => ({
                        ...cur,
                        verificationPortal: e.target.value as VerificationPortal | '',
                      }))
                    }}
                    className="field mt-1 bg-white"
                  >
                    <option value="">Not verified yet</option>
                    {Object.entries(PORTAL_LABELS)
                      .filter(([val]) => {
                        if (occupierDraft.residency !== 'FOREIGNER') {
                          return val === 'ICA_NRIC'
                        }
                        if (occupierDraft.isDigitalLtp) {
                          return val === 'FILESG_DIGITAL_LTP'
                        }
                        return val !== 'ICA_NRIC'
                      })
                      .map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="occ-ref" className="block text-xs font-medium text-gray-700">
                    Verification reference (optional)
                  </label>
                  <input
                    id="occ-ref"
                    type="text"
                    value={occupierDraft.verificationRef}
                    onChange={(e) =>
                      setOccupierDraft((cur) => ({ ...cur, verificationRef: e.target.value }))
                    }
                    className="field mt-1 bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={occupierDraft.faceToFaceVerified}
                    onChange={(e) =>
                      setOccupierDraft((cur) => ({
                        ...cur,
                        faceToFaceVerified: e.target.checked,
                      }))
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span>Checked photo against person face to face</span>
                </label>
                {occupierDraft.residency === 'FOREIGNER' && (
                  <label className="flex items-center gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={occupierDraft.isDigitalLtp}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setOccupierError(null)
                        setOccupierDraft((cur) => ({
                          ...cur,
                          isDigitalLtp: checked,
                          verificationPortal: checked
                            ? 'FILESG_DIGITAL_LTP'
                            : cur.verificationPortal === 'FILESG_DIGITAL_LTP'
                              ? ''
                              : cur.verificationPortal,
                        }))
                      }}
                      className="size-4 accent-brand-600"
                    />
                    <span>Digital Long-Term Pass (FileSG)</span>
                  </label>
                )}
              </div>

              {occupierError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {occupierError}
                </p>
              )}

              <div className="action-group">
                <button
                  type="button"
                  onClick={commitOccupierDraft}
                  className="action-secondary text-sm"
                >
                  {editingOccupierIndex !== null ? 'Update occupier' : 'Add to roster'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOccupierError(null)
                    setOccupierFormOpen(false)
                    setEditingOccupierIndex(null)
                  }}
                  className="text-link text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Private R2 Verification Proof Uploads */}
        <div className="space-y-3 border-t border-black/[0.06] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-ink">Verification proof files</h3>
              <p className="text-xs text-[#52525b]">
                Store ICA, FileSG, or MOM screen captures and pass copies privately (PDF, JPG, PNG,
                or WebP up to 15 MB).
              </p>
            </div>
          </div>

          {!checklistLocked && (
            <div className="grid gap-3 rounded-2xl bg-[#f5f5f7] p-4 sm:grid-cols-3">
              <div>
                <label htmlFor="proof-label" className="block text-xs font-medium text-gray-700">
                  Label (optional)
                </label>
                <input
                  id="proof-label"
                  type="text"
                  placeholder="e.g. MOM SGWorkPass screenshot"
                  value={proofLabel}
                  onChange={(e) => setProofLabel(e.target.value)}
                  className="field mt-1 bg-white"
                />
              </div>
              <div>
                <label htmlFor="proof-occupier" className="block text-xs font-medium text-gray-700">
                  For occupier (optional)
                </label>
                <select
                  id="proof-occupier"
                  value={proofOccupierId}
                  onChange={(e) => setProofOccupierId(e.target.value)}
                  className="field mt-1 bg-white"
                >
                  <option value="">General lease proof</option>
                  {(pack.checklist?.occupiers ?? []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <input
                  ref={proofInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleProofUpload(e.target.files)}
                />
                <button
                  type="button"
                  disabled={uploadingProof}
                  onClick={() => proofInputRef.current?.click()}
                  className="action-secondary w-full text-sm"
                >
                  {uploadingProof ? 'Uploading...' : 'Upload proof file'}
                </button>
              </div>
            </div>
          )}

          {(pack.checklist?.evidenceFiles ?? []).length > 0 && (
            <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#f5f5f7]">
              {(pack.checklist?.evidenceFiles ?? []).map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {file.label ? `${file.label} (${file.fileName})` : file.fileName}
                    </p>
                    <p className="text-xs text-[#52525b] tabular-nums">
                      {formatBytes(file.byteSize)}, uploaded {formatShortDate(file.uploadedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {file.downloadUrl && (
                      <a
                        href={file.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-link text-xs font-medium"
                      >
                        View
                      </a>
                    )}
                    {!checklistLocked && (
                      <button
                        type="button"
                        disabled={checklistBusy}
                        onClick={() => void deleteProof(file.id)}
                        className="text-xs font-medium text-red-700 underline underline-offset-4"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 6 Exact CEA Annex A Checks */}
        <div className="space-y-4 border-t border-black/[0.06] pt-5">
          <div>
            <h3 className="font-semibold text-ink">Statutory Annex A checks</h3>
            <p className="text-xs text-[#52525b]">
              Select which occupier groups apply to this lease and answer each check before signing.
            </p>
          </div>

          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                disabled={checklistLocked}
                checked={hasScSpr}
                onChange={(e) => setHasScSpr(e.target.checked)}
                className="size-4 accent-brand-600"
              />
              <span>Includes Singapore Citizen or PR tenants/occupiers</span>
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                disabled={checklistLocked}
                checked={hasForeigner}
                onChange={(e) => setHasForeigner(e.target.checked)}
                className="size-4 accent-brand-600"
              />
              <span>Includes foreigner tenants/occupiers</span>
            </label>
          </div>

          {/* SC / SPR checks 1 to 3 */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#52525b]">
              {ANNEX_A_CHECKLIST.scSprHeading}
            </p>
            {ANNEX_A_CHECKLIST.scSprChecks.map((item) => {
              const state = checks[item.key]
              return (
                <div
                  key={item.key}
                  className={`space-y-2.5 rounded-2xl p-4 ${
                    hasScSpr ? 'bg-[#f5f5f7]' : 'bg-[#f5f5f7]/60 opacity-75'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <p className="text-sm text-ink">
                      <span className="font-semibold tabular-nums">{item.number}.</span> {item.text}
                    </p>
                    <div className="flex shrink-0 gap-1.5">
                      {(['YES', 'NO', 'NA'] as const).map((ans) => (
                        <button
                          key={ans}
                          type="button"
                          disabled={checklistLocked}
                          onClick={() => updateCheckAnswer(item.key, ans)}
                          className={`min-h-11 rounded-full border px-3.5 text-xs font-semibold transition ${
                            state.checked === ans
                              ? 'border-brand-600 bg-brand-50 text-brand-700'
                              : 'border-black/[0.08] bg-white text-ink hover:bg-gray-50'
                          }`}
                        >
                          {ans === 'YES' ? 'Yes' : ans === 'NO' ? 'No' : 'N/A'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    disabled={checklistLocked}
                    placeholder="Remarks (optional)"
                    value={state.remarks}
                    onChange={(e) => updateCheckRemarks(item.key, e.target.value)}
                    className="field min-h-10 bg-white text-sm"
                  />
                </div>
              )
            })}
          </div>

          {/* Foreigner checks 1 to 3 */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#52525b]">
              {ANNEX_A_CHECKLIST.foreignerHeading}
            </p>
            {ANNEX_A_CHECKLIST.foreignerChecks.map((item) => {
              const state = checks[item.key]
              return (
                <div
                  key={item.key}
                  className={`space-y-2.5 rounded-2xl p-4 ${
                    hasForeigner ? 'bg-[#f5f5f7]' : 'bg-[#f5f5f7]/60 opacity-75'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <p className="text-sm text-ink">
                      <span className="font-semibold tabular-nums">{item.number}.</span> {item.text}
                    </p>
                    <div className="flex shrink-0 gap-1.5">
                      {(['YES', 'NO', 'NA'] as const).map((ans) => (
                        <button
                          key={ans}
                          type="button"
                          disabled={checklistLocked}
                          onClick={() => updateCheckAnswer(item.key, ans)}
                          className={`min-h-11 rounded-full border px-3.5 text-xs font-semibold transition ${
                            state.checked === ans
                              ? 'border-brand-600 bg-brand-50 text-brand-700'
                              : 'border-black/[0.08] bg-white text-ink hover:bg-gray-50'
                          }`}
                        >
                          {ans === 'YES' ? 'Yes' : ans === 'NO' ? 'No' : 'N/A'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    disabled={checklistLocked}
                    placeholder="Remarks (optional)"
                    value={state.remarks}
                    onChange={(e) => updateCheckRemarks(item.key, e.target.value)}
                    className="field min-h-10 bg-white text-sm"
                  />
                </div>
              )
            })}
            <p className="rounded-xl bg-[#f5f5f7] px-3.5 py-2.5 text-xs text-[#52525b]">
              <span className="font-semibold text-ink">Footnote 2 (Digital LTPs):</span>{' '}
              {ANNEX_A_CHECKLIST.footnote2}
            </p>
          </div>

          {!checklistLocked ? (
            <div className="action-group pt-1">
              <button
                type="button"
                disabled={savingChecklist}
                onClick={() => void saveChecklist(true)}
                className={
                  !anyDrawerOpen && nextPrimaryStep === 'PACK_2'
                    ? 'action-primary'
                    : 'action-secondary'
                }
              >
                {savingChecklist ? 'Saving checklist...' : 'Save checklist & occupiers'}
              </button>
              <button
                type="button"
                disabled={checklistBusy}
                onClick={() => void openChecklistPdf()}
                className="action-secondary"
              >
                Download official Annex A PDF
              </button>
            </div>
          ) : !checklistCompleted ? (
            <div className="space-y-3 pt-1">
              <p className="rounded-xl bg-[#f5f5f7] px-3.5 py-2.5 text-xs text-[#52525b]">
                {canRecallChecklist
                  ? 'Checklist checks, occupiers, and proof files are locked while awaiting acknowledgement. Recall to draft below if you need to edit them.'
                  : 'Checklist checks, occupiers, and proof files are locked because an acknowledgement has already been recorded.'}
              </p>
              <div className="action-group">
                <button
                  type="button"
                  disabled={checklistBusy}
                  onClick={() => void openChecklistPdf()}
                  className="action-secondary"
                >
                  Download official Annex A PDF
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Declarations & Acknowledgements */}
        <div className="space-y-4 border-t border-black/[0.06] pt-5">
          <div>
            <h3 className="font-semibold text-ink">
              Salesperson (RES) declaration &amp; Landlord / Main Tenant acknowledgement
            </h3>
            <p className="text-xs text-[#52525b]">
              At least one salesperson declaration plus both Landlord and Main Tenant
              acknowledgements complete Annex A.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                {
                  role: 'LANDLORD_RES' as const,
                  title: 'Salesperson (representing Landlord)',
                  sig: pack.checklist?.landlordResSignature ?? null,
                },
                {
                  role: 'TENANT_RES' as const,
                  title: 'Salesperson (representing Tenant)',
                  sig: pack.checklist?.tenantResSignature ?? null,
                },
                {
                  role: 'LANDLORD' as const,
                  title: `Landlord (${pack.defaults.landlord.name})`,
                  sig: pack.checklist?.landlordAcknowledgement ?? null,
                },
                {
                  role: 'MAIN_TENANT' as const,
                  title: `Main Tenant (${pack.defaults.tenant.name})`,
                  sig: pack.checklist?.tenantAcknowledgement ?? null,
                },
              ] as const
            ).map((item) => (
              <div
                key={item.role}
                className="flex flex-col justify-between gap-3 rounded-2xl bg-[#f5f5f7] p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">{item.title}</p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        item.sig
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-white text-[#52525b]'
                      }`}
                    >
                      {item.sig ? 'Signed' : 'Pending'}
                    </span>
                  </div>
                  {item.sig && (
                    <p className="mt-1 text-xs text-[#52525b] tabular-nums">
                      {item.sig.name}, signed {formatShortDate(item.sig.signedAt)}
                    </p>
                  )}
                </div>
                {!checklistCompleted && !item.sig && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setChecklistSigningRole(
                          checklistSigningRole === item.role ? null : item.role,
                        )
                      }
                      className="action-secondary text-xs"
                    >
                      {checklistSigningRole === item.role ? 'Close pad' : 'Sign in person'}
                    </button>
                    {(item.role === 'LANDLORD' || item.role === 'MAIN_TENANT') &&
                      pack.checklist?.status === 'AWAITING_SIGNATURE' && (
                        <button
                          type="button"
                          onClick={() => {
                            const email =
                              item.role === 'LANDLORD'
                                ? pack.defaults.landlord.email
                                : pack.defaults.tenant.email
                            const params = new URLSearchParams({
                              round: String(pack.checklist!.signingRound),
                            })
                            if (email) params.set('email', email)
                            const url = `${window.location.origin}/sign/checklist/${pack.checklist!.id}?${params.toString()}`
                            void copyText(
                              url,
                              item.role === 'LANDLORD'
                                ? 'Landlord acknowledgement link'
                                : 'Main tenant acknowledgement link',
                            )
                          }}
                          className="text-link text-xs font-medium"
                        >
                          Copy signing link
                        </button>
                      )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {checklistSigningRole && !checklistCompleted && (
            <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-[#f5f5f7] p-4">
              {(checklistSigningRole === 'LANDLORD_RES' ||
                checklistSigningRole === 'TENANT_RES') && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="res-sign-name" className="block text-xs font-medium text-gray-700">
                      Salesperson name
                    </label>
                    <input
                      id="res-sign-name"
                      type="text"
                      value={resSignName}
                      onChange={(e) => setResSignName(e.target.value)}
                      className="field mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="res-sign-reg" className="block text-xs font-medium text-gray-700">
                      CEA Registration No.
                    </label>
                    <input
                      id="res-sign-reg"
                      type="text"
                      value={resSignRegNo}
                      onChange={(e) => setResSignRegNo(e.target.value)}
                      className="field mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="res-sign-ea" className="block text-xs font-medium text-gray-700">
                      Estate Agent
                    </label>
                    <input
                      id="res-sign-ea"
                      type="text"
                      value={resSignAgency}
                      onChange={(e) => setResSignAgency(e.target.value)}
                      className="field mt-1 bg-white"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-black/[0.08] bg-white p-3.5 text-xs leading-relaxed text-ink">
                <p className="font-semibold uppercase tracking-wide text-[#52525b]">
                  {checklistSigningRole === 'LANDLORD_RES' || checklistSigningRole === 'TENANT_RES'
                    ? ANNEX_A_CHECKLIST.declarationHeading
                    : ANNEX_A_CHECKLIST.acknowledgementHeading}
                </p>
                <p className="mt-1.5">
                  {checklistSigningRole === 'LANDLORD_RES' || checklistSigningRole === 'TENANT_RES' ? (
                    ANNEX_A_CHECKLIST.declarationText
                  ) : pack.isHdb ? (
                    <>
                      {ANNEX_A_CHECKLIST.acknowledgementText.slice(
                        0,
                        ANNEX_A_CHECKLIST.acknowledgementText.indexOf(
                          ANNEX_A_CHECKLIST.hdbComplianceSentence,
                        ),
                      )}
                      <span className="rounded bg-emerald-100/90 px-1 py-0.5 font-semibold text-emerald-950">
                        {ANNEX_A_CHECKLIST.hdbComplianceSentence}
                      </span>
                    </>
                  ) : (
                    ANNEX_A_CHECKLIST.acknowledgementText
                  )}
                </p>
              </div>

              {(() => {
                const resSignMissingFields =
                  (checklistSigningRole === 'LANDLORD_RES' ||
                    checklistSigningRole === 'TENANT_RES') &&
                  (!resSignName.trim() || !resSignRegNo.trim() || !resSignAgency.trim())
                return (
                  <SignatureCanvas
                    key={checklistSigningRole}
                    label={
                      checklistSigningRole === 'LANDLORD_RES'
                        ? 'Salesperson (RES) declaration (representing Landlord)'
                        : checklistSigningRole === 'TENANT_RES'
                          ? 'Salesperson (RES) declaration (representing Tenant)'
                          : checklistSigningRole === 'LANDLORD'
                            ? `Landlord acknowledgement (${pack.defaults.landlord.name})`
                            : `Main Tenant acknowledgement (${pack.defaults.tenant.name})`
                    }
                    blocked={resSignMissingFields}
                    note={
                      resSignMissingFields
                        ? 'Fill in your name, CEA registration number, and estate agent name above before signing.'
                        : null
                    }
                    onSign={(imageData) => submitChecklistSignature(checklistSigningRole, imageData)}
                  />
                )
              })()}
            </div>
          )}

          <div className="action-group">
            {!checklistCompleted && (
              <button
                type="button"
                disabled={checklistBusy}
                onClick={() => void sendChecklistLinks()}
                className={
                  !anyDrawerOpen && nextPrimaryStep === 'PACK_2' && checklistLocked
                    ? 'action-primary sm:w-auto'
                    : 'action-secondary text-sm'
                }
              >
                Send acknowledgement links
              </button>
            )}
            {canRecallChecklist && (
              <button
                type="button"
                disabled={checklistBusy}
                onClick={() => void recallChecklist()}
                className="action-secondary text-sm"
              >
                Recall to draft
              </button>
            )}
            {checklistCompleted && (
              <button
                type="button"
                disabled={checklistBusy}
                onClick={() => void openChecklistPdf()}
                className="action-secondary sm:w-auto"
              >
                Download official Annex A PDF
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Pack 3 */}
      <section
        id="pack-3"
        aria-label="Pack 3: Client and Counterparty Checks"
        className="space-y-5 rounded-2xl border border-black/[0.08] bg-white p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">Pack 3</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">
              Client &amp; Counterparty Checks
            </h2>
            <p className="mt-1 text-sm text-[#52525b]">
              Collect identity particulars, run sanctions and PEP screening, and keep signed
              anti-money laundering (AML) client check records on file.
            </p>
          </div>
          {!cddStarterOpen && (
            <button
              type="button"
              onClick={() => openCddStarter('LANDLORD')}
              className={
                !anyDrawerOpen &&
                nextPrimaryStep === 'PACK_3' &&
                !hasActionableCddReview &&
                !hasEscalatedCdd
                  ? 'action-primary sm:w-auto'
                  : 'action-secondary sm:w-auto'
              }
            >
              Start client check
            </button>
          )}
        </div>

        {hasEscalatedCdd && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-950"
          >
            <p className="font-semibold">Escalated (review required)</p>
            <p className="mt-0.5 text-red-900">
              {escalatedCddCount === 1
                ? '1 due diligence check on this tenancy is escalated due to a confirmed match.'
                : `${escalatedCddCount} due diligence checks on this tenancy are escalated due to confirmed matches.`}{' '}
              Do not proceed until your compliance officer completes review.
            </p>
          </div>
        )}

        {pack.isHdb && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-sm text-emerald-950">
            <p className="font-semibold">Exempt for HDB residential rental</p>
            <p className="mt-0.5 text-emerald-900">
              Anti-money laundering (AML) client check is not required for HDB residential rentals.
              You can still start an optional check below if your agency requires one.
            </p>
          </div>
        )}

        {/* Quick starter buttons when Landlord or Tenant does not yet have a check */}
        {!cddStarterOpen && (
          <div className="flex flex-wrap gap-2">
            {!pack.cddCases.some((c) => c.clientRole === 'LANDLORD') && (
              <button
                type="button"
                onClick={() => openCddStarter('LANDLORD')}
                className="action-secondary text-sm"
              >
                Start Landlord check ({pack.defaults.landlord.name})
              </button>
            )}
            {!pack.cddCases.some((c) => c.clientRole === 'TENANT') && (
              <button
                type="button"
                onClick={() => openCddStarter('TENANT')}
                className="action-secondary text-sm"
              >
                Start Tenant check ({pack.defaults.tenant.name})
              </button>
            )}
          </div>
        )}

        {/* Inline CDD Starter Form */}
        {cddStarterOpen && (
          <form
            onSubmit={(e) => void startCddCase(e)}
            className="space-y-4 rounded-2xl bg-[#f5f5f7] p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">Start due diligence check</p>
              <button
                type="button"
                onClick={() => setCddStarterOpen(false)}
                className="text-link text-xs"
              >
                Cancel
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-medium text-gray-700">Party role</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {(['LANDLORD', 'TENANT'] as const).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        const party =
                          role === 'LANDLORD' ? pack.defaults.landlord : pack.defaults.tenant
                        setCddRole(role)
                        setCddName(party.name)
                        setCddEmail(party.email ?? '')
                      }}
                      className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${
                        cddRole === role
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-black/[0.08] bg-white text-ink'
                      }`}
                    >
                      {role === 'LANDLORD' ? 'Landlord' : 'Tenant'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-gray-700">Relationship</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {(
                    [
                      ['CLIENT', 'Client'],
                      ['UNREPRESENTED_COUNTERPARTY', 'Unrepresented counterparty'],
                    ] as const
                  ).map(([rel, label]) => (
                    <button
                      key={rel}
                      type="button"
                      onClick={() => setCddRelation(rel)}
                      className={`min-h-11 rounded-xl border px-3 text-xs font-semibold ${
                        cddRelation === rel
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-black/[0.08] bg-white text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cdd-name" className="block text-xs font-medium text-gray-700">
                  Full name
                </label>
                <input
                  id="cdd-name"
                  type="text"
                  required
                  value={cddName}
                  onChange={(e) => setCddName(e.target.value)}
                  className="field mt-1 bg-white"
                />
              </div>
              <div>
                <label htmlFor="cdd-email" className="block text-xs font-medium text-gray-700">
                  Email (optional, to send particulars link)
                </label>
                <input
                  id="cdd-email"
                  type="email"
                  value={cddEmail}
                  onChange={(e) => setCddEmail(e.target.value)}
                  className="field mt-1 bg-white"
                />
              </div>
            </div>

            <div className="action-group">
              <button type="submit" disabled={cddBusy} className="action-primary">
                {cddBusy ? 'Starting check...' : 'Create check'}
              </button>
              <button
                type="button"
                disabled={cddBusy}
                onClick={() => setCddStarterOpen(false)}
                className="action-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Existing CDD cases list */}
        {pack.cddCases.length === 0 ? (
          <p className="rounded-2xl bg-[#f5f5f7] px-4 py-3.5 text-sm text-[#52525b]">
            No due diligence checks started on this tenancy yet.
          </p>
        ) : (
          <div className="space-y-3">
            {pack.cddCases.map((item) => {
              const badge = cddStatusBadge(item.status)
              const detail = cddCaseDetails[item.id]
              const caseApprovedAt =
                getCddApprovedAt(item) ?? detail?.approvedAt ?? approvedCases[item.id] ?? null
              const pendingSteps: string[] = []
              if (item.status === 'NEEDS_REVIEW' && detail?.loaded && !detail.loadFailed) {
                if (!detail.idSighted) pendingSteps.push('ID sight check')
                if (!detail.screened) pendingSteps.push('sanctions and PEP screening')
                else if (detail.openMatches > 0) {
                  pendingSteps.push(
                    detail.openMatches === 1
                      ? '1 screening match review'
                      : `${detail.openMatches} screening match reviews`,
                  )
                }
                if (!detail.riskAssessed) pendingSteps.push('risk assessment')
              }
              const reviewLoading = item.status === 'NEEDS_REVIEW' && !detail?.loaded
              const reviewLoadFailed = item.status === 'NEEDS_REVIEW' && Boolean(detail?.loadFailed)
              const reviewPrerequisitesMet =
                item.status === 'NEEDS_REVIEW' &&
                Boolean(detail?.loaded) &&
                !detail?.loadFailed &&
                pendingSteps.length === 0
              const needsHigherRiskApproval =
                reviewPrerequisitesMet && item.riskLevel === 'HIGHER' && !caseApprovedAt
              const showApprove = needsHigherRiskApproval && canApproveHighRisk
              const showComplete = reviewPrerequisitesMet && !needsHigherRiskApproval
              const caseMessage = cddCaseMessages[item.id] ?? null
              const resRec = detail?.resRecommendation ?? null
              const resRecReason = detail?.resRecommendationReason ?? null
              const effectiveAlignsWithRes =
                resRec === 'RECOMMENDED'
                  ? approverApproved
                  : resRec === 'NOT_RECOMMENDED'
                    ? !approverApproved
                    : approverAlignsWithRes
              const approvalReasonRequired = !approverApproved || !effectiveAlignsWithRes
              const clientFormUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/cdd/${item.id}${
                      item.clientEmail ? `?email=${encodeURIComponent(item.clientEmail)}` : ''
                    }`
                  : `/cdd/${item.id}${
                      item.clientEmail ? `?email=${encodeURIComponent(item.clientEmail)}` : ''
                    }`

              return (
                <article
                  key={item.id}
                  className="space-y-3 rounded-2xl bg-[#f5f5f7] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-ink">{item.clientName}</h3>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-ink">
                          {item.clientRole === 'LANDLORD' ? 'Landlord' : 'Tenant'}
                        </span>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-[#52525b]">
                          {item.partyRelation === 'UNREPRESENTED_COUNTERPARTY'
                            ? 'Unrepresented counterparty'
                            : 'Client'}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {item.riskLevel === 'HIGHER' && (
                          <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                            Higher risk
                          </span>
                        )}
                        {caseApprovedAt && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                            Approved
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#52525b] tabular-nums">
                        {item.clientEmail ?? 'No email on file'}
                        {item.completedAt
                          ? `, completed ${formatShortDate(item.completedAt)}`
                          : `, started ${formatShortDate(item.createdAt)}`}
                        {caseApprovedAt ? `, approved ${formatShortDate(caseApprovedAt)}` : ''}
                      </p>
                    </div>
                  </div>

                  {reviewLoading && (
                    <p className="rounded-xl bg-white px-3.5 py-2.5 text-xs text-[#52525b]">
                      Checking ID sight, screening, and risk assessment progress...
                    </p>
                  )}

                  {reviewLoadFailed && (
                    <p
                      role="alert"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
                    >
                      Could not load ID sight, screening, and risk assessment status. Refresh the
                      page to continue.
                    </p>
                  )}

                  {pendingSteps.length > 0 && (
                    <p
                      role="status"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
                    >
                      Pending before completion: {pendingSteps.join(', ')}. Complete these steps in
                      the Kivilo app, then return here to complete due diligence.
                    </p>
                  )}

                  {needsHigherRiskApproval && !canApproveHighRisk && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                      Ask your agency owner or manager to approve this higher-risk case before
                      completing.
                    </p>
                  )}

                  {caseMessage && (
                    <p
                      role="alert"
                      className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs text-amber-950"
                    >
                      {caseMessage}
                    </p>
                  )}

                  <div className="action-group">
                    {item.status === 'WAITING_FOR_CLIENT' && (
                      <>
                        <button
                          type="button"
                          disabled={cddBusy}
                          onClick={() => void sendCddEmailRequest(item)}
                          className="action-secondary text-sm"
                        >
                          Send email request
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(clientFormUrl, 'Client particulars link')
                          }
                          className="action-secondary text-sm"
                        >
                          Copy client link
                        </button>
                      </>
                    )}
                    {showApprove && (
                      <button
                        type="button"
                        disabled={cddBusy}
                        onClick={() => openApprovalDrawer(item.id)}
                        className={
                          approvingCaseId === item.id
                            ? 'action-secondary text-sm'
                            : 'action-primary sm:w-auto text-sm'
                        }
                      >
                        {approvingCaseId === item.id ? 'Close approval form' : 'Approve higher-risk case'}
                      </button>
                    )}
                    {showComplete && (
                      <button
                        type="button"
                        disabled={cddBusy}
                        onClick={() => void completeCddCase(item.id)}
                        className={
                          !anyDrawerOpen && nextPrimaryStep === 'PACK_3'
                            ? 'action-primary sm:w-auto text-sm'
                            : 'action-secondary text-sm'
                        }
                      >
                        Complete due diligence
                      </button>
                    )}
                    {item.status === 'COMPLETE' && (
                      <button
                        type="button"
                        disabled={cddBusy}
                        onClick={() => void openCddPdf(item.id)}
                        className="action-secondary text-sm"
                      >
                        Download official client check PDF
                      </button>
                    )}
                  </div>

                  {approvingCaseId === item.id && (
                    <div className="space-y-4 rounded-xl border border-amber-300 bg-white p-4">
                      <div>
                        <p className="text-sm font-semibold text-ink">
                          Approving officer decision (Form C / Form U6 Section D)
                        </p>
                        <p className="mt-0.5 text-xs text-[#52525b]">
                          Review the salesperson recommendation, choose whether to approve, enter
                          your designation, and sign below.
                        </p>
                      </div>

                      <div className="rounded-xl border border-black/[0.08] bg-[#f5f5f7] px-3.5 py-2.5 text-xs">
                        <p className="font-semibold text-[#52525b]">
                          Salesperson (RES) recorded recommendation
                        </p>
                        <p className="mt-1 font-medium text-ink">
                          {resRec === 'RECOMMENDED'
                            ? 'Recommended to proceed'
                            : resRec === 'NOT_RECOMMENDED'
                              ? 'Not recommended to proceed'
                              : 'No recommendation recorded'}
                        </p>
                        {resRecReason && (
                          <p className="mt-1 text-[#52525b]">{resRecReason}</p>
                        )}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <fieldset>
                          <legend className="block text-xs font-medium text-gray-700">
                            Decision
                          </legend>
                          <div className="mt-1.5 space-y-2">
                            {(
                              [
                                [true, 'Approve to proceed'],
                                [false, 'Do not approve'],
                              ] as const
                            ).map(([val, label]) => (
                              <label
                                key={label}
                                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-xs font-semibold transition ${
                                  approverApproved === val
                                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                                    : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`cdd-approve-decision-${item.id}`}
                                  checked={approverApproved === val}
                                  onChange={() => {
                                    setApproverApproved(val)
                                    if (resRec === 'RECOMMENDED') {
                                      setApproverAlignsWithRes(val)
                                    } else if (resRec === 'NOT_RECOMMENDED') {
                                      setApproverAlignsWithRes(!val)
                                    }
                                  }}
                                  className="size-4 accent-brand-600"
                                />
                                <span>{label}</span>
                              </label>
                            ))}
                          </div>
                        </fieldset>

                        <div>
                          <span className="block text-xs font-medium text-gray-700">
                            Alignment with salesperson recommendation
                          </span>
                          {resRec ? (
                            <p className="mt-1.5 rounded-xl border border-black/[0.08] bg-[#f5f5f7] px-3 py-3 text-xs text-ink">
                              {effectiveAlignsWithRes
                                ? 'Matches the recorded salesperson recommendation.'
                                : 'Differs from the recorded salesperson recommendation. State your reason below.'}
                            </p>
                          ) : (
                            <div className="mt-1.5 grid grid-cols-2 gap-2">
                              {(
                                [
                                  [true, 'Yes'],
                                  [false, 'No'],
                                ] as const
                              ).map(([val, label]) => (
                                <button
                                  key={label}
                                  type="button"
                                  aria-pressed={approverAlignsWithRes === val}
                                  onClick={() => setApproverAlignsWithRes(val)}
                                  className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition ${
                                    approverAlignsWithRes === val
                                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                                      : 'border-black/[0.08] bg-[#f5f5f7] text-ink'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`approve-desig-${item.id}`}
                            className="block text-xs font-medium text-gray-700"
                          >
                            Approving officer designation
                          </label>
                          <input
                            id={`approve-desig-${item.id}`}
                            type="text"
                            value={approverDesignation}
                            onChange={(e) => setApproverDesignation(e.target.value)}
                            className="field mt-1"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`approve-note-${item.id}`}
                            className="block text-xs font-medium text-gray-700"
                          >
                            {!approverApproved && !effectiveAlignsWithRes
                              ? 'Reason (required when declining or disagreeing with RES)'
                              : !approverApproved
                                ? 'Reason (required when not approving)'
                                : !effectiveAlignsWithRes
                                  ? 'Reason (required when disagreeing with RES)'
                                  : 'Notes (optional)'}
                          </label>
                          <input
                            id={`approve-note-${item.id}`}
                            type="text"
                            required={approvalReasonRequired}
                            value={approverNote}
                            onChange={(e) => setApproverNote(e.target.value)}
                            placeholder={
                              approvalReasonRequired
                                ? 'State the reason for your decision'
                                : 'Optional approval remarks'
                            }
                            className="field mt-1"
                          />
                        </div>
                      </div>

                      <SignatureCanvas
                        key={item.id}
                        label={`Approving officer signature (${approverApproved ? 'Approve to proceed' : 'Do not approve'})`}
                        blocked={cddBusy || (approvalReasonRequired && !approverNote.trim())}
                        note={
                          approvalReasonRequired && !approverNote.trim()
                            ? 'Enter a reason above before signing.'
                            : null
                        }
                        onSign={(imageData) => approveHigherRisk(item.id, imageData)}
                      />

                      <div className="action-group">
                        <button
                          type="button"
                          disabled={cddBusy}
                          onClick={() => setApprovingCaseId(null)}
                          className="action-secondary text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
