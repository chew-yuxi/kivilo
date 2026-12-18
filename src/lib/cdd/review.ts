import { createHash } from 'node:crypto'
import { Prisma, type StakeholderKind } from '@/generated/prisma'
import { addendumHash } from '@/lib/addenda'
import { db } from '@/lib/db'
import { reportBranding } from '@/lib/report-agent'
import { caseInScope, caseReference, currentBeneficialOwners, lockCddCaseInOrder, storedParticularsProblem } from './cases'
import { RED_FLAG_CODES } from './cea-forms'
import { CddInputError, CddStateError } from './errors'
import { signatureDataUrlProblem } from './particulars-rules'
import {
  RISK_CHECKLIST_VERSION,
  riskLevel,
  type EnhancedDetailsInput,
  type OngoingEaReviewInput,
  type OngoingReviewInput,
  type RedFlagsInput,
  type RiskKey,
} from './risk'

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  HDB: 'HDB flat/room',
  PRIVATE_NON_LANDED: 'Condo / Private non-landed',
  LANDED: 'Landed Property',
  COMMERCIAL: 'Commercial / Others',
}

export type CompletionSnapshot = {
  agentName: string
  ceaRegistration: string | null
  agencyName: string | null
  agencyLicence: string | null
  propertyAddress: string | null
  propertyType: string | null
  isHdb: boolean
  monthlyRental: string | null
  completedByName: string
  assessedByName: string | null
  approvedByName: string | null
  approvingDesignation: string | null
  actorNames?: Record<string, string>
}

function extractActorNames(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .sort(([a], [b]) => a.localeCompare(b))
  return Object.fromEntries(entries)
}

function extractFrozenSnapshot(detail: unknown): CompletionSnapshot | null {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null
  const record = detail as Record<string, unknown>
  if (record.snapshotFrozen !== true) return null
  const nested =
    record.completionSnapshot && typeof record.completionSnapshot === 'object' && !Array.isArray(record.completionSnapshot)
      ? (record.completionSnapshot as Record<string, unknown>)
      : null
  const actorNames = extractActorNames(nested?.actorNames ?? record.actorNames)
  return {
    agentName: typeof record.agentName === 'string' ? record.agentName : 'Unknown',
    ceaRegistration: typeof record.ceaRegistration === 'string' ? record.ceaRegistration : null,
    agencyName: typeof record.agencyName === 'string' ? record.agencyName : null,
    agencyLicence: typeof record.agencyLicence === 'string' ? record.agencyLicence : null,
    propertyAddress: typeof record.propertyAddress === 'string' ? record.propertyAddress : null,
    propertyType: typeof record.propertyType === 'string' ? record.propertyType : null,
    isHdb: Boolean(record.isHdb),
    monthlyRental: typeof record.monthlyRental === 'string' ? record.monthlyRental : null,
    completedByName: typeof record.completedByName === 'string' ? record.completedByName : 'Unknown',
    assessedByName: typeof record.assessedByName === 'string' ? record.assessedByName : null,
    approvedByName: typeof record.approvedByName === 'string' ? record.approvedByName : null,
    approvingDesignation: typeof record.approvingDesignation === 'string' ? record.approvingDesignation : null,
    ...(actorNames !== undefined ? { actorNames } : {}),
  }
}

/// The agent's side of a case after the particulars arrive, in order: the ID seen, the
/// screening decided (`decideCandidate`), the risk assessed, optional designated officer
/// approval for higher-risk cases, then completion, which locks the record and fingerprints
/// it like a signature. Each step refuses until the ones before it are done, so the app's
/// stepper is a view of this, never the control.

/// Locks the case in canonical order for the rest of the transaction and refuses a finished one.
async function openCase(tx: Prisma.TransactionClient, caseId: string, agentId: string) {
  await lockCddCaseInOrder(tx, caseId)
  const found = await caseInScope(caseId, agentId, tx)
  if (found.status === 'COMPLETE') throw new CddStateError('This due diligence is complete and locked')
  if (found.status === 'ESCALATED') throw new CddStateError('A confirmed match stops this due diligence')
  const particulars = await tx.cddParticulars.findUnique({ where: { caseId } })
  if (!particulars) throw new CddStateError('The client has not sent their particulars yet')
  const activeBos = await currentBeneficialOwners(caseId, particulars.kind, tx)
  if (storedParticularsProblem(particulars, activeBos)) throw new CddStateError('The particulars need correcting first')
  return { found, particulars, activeBos }
}

async function resolveApproverAuthority(
  tx: Prisma.TransactionClient,
  found: { tenancyId: string | null; agencyId: string | null; agentId: string },
  actorId: string,
) {
  const linkedTenancy = found.tenancyId
    ? await tx.tenancy.findUnique({
        where: { id: found.tenancyId },
        select: { agencyId: true, agentId: true },
      })
    : null
  const effectiveAgencyId = linkedTenancy?.agencyId ?? found.agencyId ?? null
  if (effectiveAgencyId) {
    const membership = await tx.agencyMembership.findFirst({
      where: {
        agencyId: effectiveAgencyId,
        stakeholderId: actorId,
        status: 'ACTIVE',
        role: { in: ['OWNER', 'MANAGER'] },
      },
      select: { role: true },
    })
    return {
      authorized: Boolean(membership),
      soleProprietor: false,
      effectiveAgencyId,
    }
  }
  const leadAgentId = linkedTenancy?.agentId ?? found.agentId
  return {
    authorized: leadAgentId === actorId,
    soleProprietor: true,
    effectiveAgencyId: null,
  }
}

/// Sets the client's particulars aside and asks for them again: because they fail a rule
/// that has tightened since they were sent, or because the agent found they do not match
/// the original ID (then the reason is required). The rejected particulars are kept in
/// the audit trail, the ID number still encrypted; the screening runs stay as they were,
/// and the next submission is screened afresh. Any risk assessment made on them goes.
export async function requestCorrection(caseId: string, agentId: string, reason?: string | null) {
  return db.$transaction(async (tx) => {
    await lockCddCaseInOrder(tx, caseId)
    const found = await caseInScope(caseId, agentId, tx)
    if (found.status === 'COMPLETE') throw new CddStateError('This due diligence is complete and locked')
    if (found.status === 'ESCALATED') throw new CddStateError('A confirmed match stops this due diligence')
    const particulars = await tx.cddParticulars.findUnique({ where: { caseId } })
    if (!particulars) throw new CddStateError('The client has not sent their particulars yet')
    const activeBos = await currentBeneficialOwners(caseId, particulars.kind, tx)
    const problem = storedParticularsProblem(particulars, activeBos)
    const why = problem?.message ?? reason?.trim()
    if (!why) throw new CddInputError('Say what does not match the original ID')
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: agentId,
        kind: 'PARTICULARS_REJECTED',
        detail: {
          reason: why,
          field: problem?.field ?? null,
          particulars: { ...particulars, dateOfBirth: particulars.dateOfBirth?.toISOString() ?? null },
        },
      },
    })
    await tx.cddRiskAssessment.deleteMany({ where: { caseId } })
    await tx.cddParticulars.delete({ where: { caseId } })
    await tx.cddBeneficialOwner.deleteMany({ where: { caseId, screeningRuns: { none: {} } } })
    await tx.cddBeneficialOwner.updateMany({
      where: { caseId, archivedAt: null },
      data: { archivedAt: new Date() },
    })
    await tx.cddCase.update({ where: { id: caseId }, data: { status: 'WAITING_FOR_CLIENT', riskLevel: null } })
    return { reason: why }
  })
}

/// The screening is clear when the latest run for the primary subject and every active
/// beneficial owner has every possible match decided. A confirmed sanctions match escalates
/// the case instead, which `openCase` refuses.
async function screeningClear(
  tx: Prisma.TransactionClient,
  caseId: string,
  particulars: { kind: StakeholderKind; submittedAt: Date },
) {
  const primaryRun = await tx.screeningRun.findFirst({
    where: { caseId, beneficialOwnerId: null, ranAt: { gte: particulars.submittedAt } },
    orderBy: { ranAt: 'desc' },
    include: { candidates: true },
  })
  if (!primaryRun) throw new CddStateError('The client has not been screened yet. Screen them first')
  if (primaryRun.candidates.some((candidate) => candidate.decision === null)) {
    throw new CddStateError('Decide every possible match first')
  }

  const beneficialOwners = await currentBeneficialOwners(caseId, particulars.kind, tx)
  const allRuns = [primaryRun]
  for (const bo of beneficialOwners) {
    const boRun = await tx.screeningRun.findFirst({
      where: { caseId, beneficialOwnerId: bo.id, ranAt: { gte: particulars.submittedAt } },
      orderBy: { ranAt: 'desc' },
      include: { candidates: true },
    })
    if (!boRun) throw new CddStateError('Every beneficial owner must be screened first')
    if (boRun.candidates.some((candidate) => candidate.decision === null)) {
      throw new CddStateError('Decide every possible match first')
    }
    allRuns.push(boRun)
  }
  return allRuns
}

/// The agent's attestation that they saw the original ID, in person or on a video call.
/// Particulars taken in person already carry it.
export async function confirmIdSighted(caseId: string, agentId: string) {
  await db.$transaction(async (tx) => {
    const { particulars } = await openCase(tx, caseId, agentId)
    if (particulars.idSightedAt) return
    await tx.cddParticulars.update({ where: { caseId }, data: { idSightedById: agentId, idSightedAt: new Date() } })
    await tx.cddEvent.create({ data: { caseId, actorId: agentId, kind: 'ID_SIGHTED' } })
  })
}

export type AssessRiskOptions = {
  redFlags?: RedFlagsInput | null
  enhancedDetails?: EnhancedDetailsInput | null
  ongoingReview?: OngoingReviewInput | null
  resSignatureDataUrl?: string | null
}

function summarizeSourceOfFunds(
  sourceOfFunds: string | null | undefined,
  enhancedDetails: EnhancedDetailsInput | null | undefined,
): string | null {
  const direct = sourceOfFunds?.trim()
  if (direct) return direct
  const categories = enhancedDetails?.sourceOfFundsCategories?.filter((item) => item.trim().length > 0) ?? []
  if (categories.length > 0) {
    const extras = [
      enhancedDetails?.sourceOfFundsLoanInstitution?.trim()
        ? `Loan: ${enhancedDetails.sourceOfFundsLoanInstitution.trim()}`
        : null,
      enhancedDetails?.sourceOfFundsOther?.trim() || null,
    ].filter(Boolean)
    return [...categories, ...extras].join(', ')
  }
  return null
}

export async function assessRisk(
  caseId: string,
  agentId: string,
  answers: Record<RiskKey, boolean>,
  sourceOfFunds?: string | null,
  options: AssessRiskOptions = {},
) {
  const sigProblem = signatureDataUrlProblem(options.resSignatureDataUrl)
  if (sigProblem) throw new CddInputError(sigProblem)

  if (options.redFlags?.indicators) {
    const unknownKey = Object.keys(options.redFlags.indicators).find((key) => !RED_FLAG_CODES.has(key))
    if (unknownKey) {
      throw new CddInputError('Red flag indicators must use official CEA indicator codes (rf_1 to rf_29)')
    }
  }

  await db.$transaction(async (tx) => {
    const { found, particulars, activeBos } = await openCase(tx, caseId, agentId)
    if (!particulars.idSightedAt) throw new CddStateError('Check the client’s ID first')
    const runs = await screeningClear(tx, caseId, particulars)
    const hasConfirmedPep = runs.some((run) =>
      run.candidates.some((candidate) => candidate.source === 'PEP' && candidate.decision === 'CONFIRMED_MATCH'),
    )
    if (!answers.pep && hasConfirmedPep) {
      throw new CddInputError('You confirmed the client is a politically exposed person. Answer yes to that question')
    }
    const hasDeclaredPep = particulars.pepDeclared || activeBos.some((bo) => bo.pepDeclared)
    if (!answers.pep && hasDeclaredPep) {
      throw new CddInputError(
        'The client or a beneficial owner declared a politically exposed person status, which makes this case higher risk. Answer yes to the PEP question',
      )
    }

    const existing = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    const effectiveRedFlags: RedFlagsInput | null =
      options.redFlags !== undefined
        ? options.redFlags
        : ((existing?.redFlags as RedFlagsInput | null | undefined) ?? null)

    const level = riskLevel(answers, effectiveRedFlags)
    const funds = summarizeSourceOfFunds(sourceOfFunds, options.enhancedDetails)
    if (level === 'HIGHER' && !funds) throw new CddInputError('Record where the client’s funds come from')

    const latestGate = await tx.cddEvent.findFirst({
      where: {
        caseId,
        kind: { in: ['RISK_NOT_APPROVED', 'RISK_APPROVED', 'PARTICULARS_SUBMITTED'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { kind: true },
    })
    if (latestGate?.kind === 'RISK_NOT_APPROVED') {
      const authority = await resolveApproverAuthority(tx, found, agentId)
      if (!authority.authorized) {
        throw new CddStateError(
          'This higher-risk case was not approved by your designated officer. Ask an agency owner or manager to review before changing the risk rating.',
        )
      }
    }

    const existingEnhanced =
      existing?.enhancedDetails && typeof existing.enhancedDetails === 'object' && !Array.isArray(existing.enhancedDetails)
        ? (existing.enhancedDetails as Record<string, unknown>)
        : null
    const hadPriorApproval = Boolean(
      existing && (existing.approvedById || existing.approvedAt || existingEnhanced?.approval),
    )
    const nextRevision = existing ? existing.assessmentRevision + 1 : 1

    const sanitizedEnhanced = options.enhancedDetails
      ? Object.fromEntries(
          Object.entries(options.enhancedDetails as Record<string, unknown>).filter(([key]) => key !== 'approval'),
        )
      : null
    const enhancedDetails: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined =
      level === 'HIGHER'
        ? sanitizedEnhanced
          ? (sanitizedEnhanced as unknown as Prisma.InputJsonValue)
          : options.enhancedDetails === null
            ? Prisma.DbNull
            : existingEnhanced && 'approval' in existingEnhanced
              ? (Object.fromEntries(
                  Object.entries(existingEnhanced).filter(([key]) => key !== 'approval'),
                ) as unknown as Prisma.InputJsonValue)
              : undefined
        : Prisma.DbNull

    const existingOngoing =
      existing?.ongoingReview && typeof existing.ongoingReview === 'object' && !Array.isArray(existing.ongoingReview)
        ? (existing.ongoingReview as Record<string, unknown>)
        : null
    const sanitizedOngoing = options.ongoingReview
      ? {
          ...Object.fromEntries(
            Object.entries(options.ongoingReview as Record<string, unknown>).filter(([key]) => key !== 'eaReview'),
          ),
          ...(existing ? { eaReview: null } : {}),
        }
      : null
    const ongoingReview: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined =
      options.ongoingReview === null
        ? Prisma.DbNull
        : sanitizedOngoing
          ? (sanitizedOngoing as unknown as Prisma.InputJsonValue)
          : existing && existingOngoing
            ? ({ ...existingOngoing, eaReview: null } as unknown as Prisma.InputJsonValue)
            : undefined

    const redFlagsField: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined =
      options.redFlags === null
        ? Prisma.DbNull
        : options.redFlags !== undefined
          ? (options.redFlags as unknown as Prisma.InputJsonValue)
          : undefined

    const linkedTenancy = found.tenancyId
      ? await tx.tenancy.findUnique({
          where: { id: found.tenancyId },
          select: { agencyId: true },
        })
      : null
    const effectiveAgencyId = linkedTenancy?.agencyId ?? found.agencyId ?? null
    const [declaringRes, effectiveAgency] = await Promise.all([
      tx.stakeholder.findUnique({
        where: { id: agentId },
        select: { id: true, name: true, branding: true },
      }),
      effectiveAgencyId
        ? tx.agency.findUnique({
            where: { id: effectiveAgencyId },
            select: { name: true, updatedAt: true, branding: true },
          })
        : Promise.resolve(null),
    ])
    const resBranding = declaringRes
      ? reportBranding({
          reportAgentFrozen: true,
          reportAgent: declaringRes,
          reportAgency: effectiveAgency,
          tenancy: { agent: null, agency: null },
        })
      : null
    const declaringResSnapshot = declaringRes
      ? ({
          id: declaringRes.id,
          name: declaringRes.name,
          ceaRegistration: resBranding?.ceaRegistration ?? declaringRes.branding?.ceaRegistration ?? null,
          agencyName: resBranding?.agencyName ?? effectiveAgency?.name ?? null,
          agencyLicence: resBranding?.agencyLicence ?? effectiveAgency?.branding?.agencyLicence ?? null,
        } as unknown as Prisma.InputJsonValue)
      : undefined

    const assessment = {
      checklistVersion: RISK_CHECKLIST_VERSION,
      answers: { ...answers, sourceOfFunds: level === 'HIGHER' ? funds : null },
      redFlags: redFlagsField,
      enhancedDetails,
      ongoingReview,
      resSignatureDataUrl: options.resSignatureDataUrl?.trim() || null,
      level,
      assessmentRevision: nextRevision,
      ...(declaringResSnapshot !== undefined ? { declaringResSnapshot } : {}),
      assessedById: agentId,
      assessedAt: new Date(),
      approvedById: null,
      approvedAt: null,
    }
    await tx.cddRiskAssessment.upsert({ where: { caseId }, create: { caseId, ...assessment }, update: assessment })
    await tx.cddCase.update({ where: { id: caseId }, data: { riskLevel: level } })
    if (hadPriorApproval && existing) {
      await tx.cddEvent.create({
        data: {
          caseId,
          actorId: agentId,
          kind: 'RISK_APPROVAL_RESET',
          detail: {
            previousRevision: existing.assessmentRevision,
            newRevision: nextRevision,
            previousApprovedById: existing.approvedById ?? null,
            newLevel: level,
          },
        },
      })
    }
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: agentId,
        kind: 'RISK_ASSESSED',
        detail: { level, assessmentRevision: nextRevision },
      },
    })
  })
}

/// Form D Section D.4: Authoritative Estate Agent Review for ongoing due diligence.
/// Restricted to an active agency OWNER/MANAGER or verified sole proprietor lead agent,
/// and bound to the reviewer's verified identity and server timestamp.
export async function recordOngoingEaReview(
  caseId: string,
  reviewerId: string,
  input: OngoingEaReviewInput,
) {
  return db.$transaction(async (tx) => {
    const { found } = await openCase(tx, caseId, reviewerId)
    const authority = await resolveApproverAuthority(tx, found, reviewerId)
    if (!authority.authorized) {
      throw new CddStateError('Only an agency owner or manager can record the Estate Agent ongoing review')
    }
    const risk = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    if (!risk) throw new CddStateError('Assess the client’s risk first')
    if (
      (input.expectedSubmissionSeq !== undefined && found.submissionSeq !== input.expectedSubmissionSeq) ||
      (found.submissionSeq > 2 && input.expectedSubmissionSeq === undefined)
    ) {
      throw new CddStateError(
        'This risk assessment was updated while you were reviewing it. Refresh and review the latest answers before recording the review.',
      )
    }
    if (
      (input.expectedAssessmentRevision !== undefined && risk.assessmentRevision !== input.expectedAssessmentRevision) ||
      (risk.assessmentRevision > 1 && input.expectedAssessmentRevision === undefined)
    ) {
      throw new CddStateError(
        'This risk assessment was updated while you were reviewing it. Refresh and review the latest answers before recording the review.',
      )
    }

    const reviewer = await tx.stakeholder.findUniqueOrThrow({
      where: { id: reviewerId },
      select: { name: true },
    })
    const reviewedAt = new Date().toISOString()
    const designation =
      input.designation?.trim() || (authority.soleProprietor ? 'Sole Proprietor / Designated Officer' : 'Designated Officer')
    const priorOngoing =
      risk.ongoingReview && typeof risk.ongoingReview === 'object' && !Array.isArray(risk.ongoingReview)
        ? (risk.ongoingReview as Record<string, unknown>)
        : {}
    const eaReviewRecord = {
      agreesWithRes: input.agreesWithRes,
      riskRatingAction: input.riskRatingAction,
      followUpActions: input.followUpActions?.trim() || null,
      actorId: reviewerId,
      approverName: reviewer.name,
      designation,
      reviewedAt,
      assessmentRevision: risk.assessmentRevision,
    }

    await tx.cddRiskAssessment.update({
      where: { caseId },
      data: {
        ongoingReview: { ...priorOngoing, eaReview: eaReviewRecord } as unknown as Prisma.InputJsonValue,
      },
    })

    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: reviewerId,
        kind: 'ONGOING_EA_REVIEWED',
        detail: {
          agreesWithRes: input.agreesWithRes,
          riskRatingAction: input.riskRatingAction,
          designation,
          reviewedAt,
          assessmentRevision: risk.assessmentRevision,
        },
      },
    })

    return eaReviewRecord
  })
}

export type ApproveHighRiskInput = {
  approved?: boolean
  designation?: string | null
  alignsWithResRecommendation?: boolean
  reason?: string | null
  approverSignatureDataUrl?: string | null
  expectedAssessmentRevision?: number
  expectedSubmissionSeq?: number
}

/// Form C / Form U6 Section D: Prior approval from a designated officer of the estate agent
/// (agency OWNER or MANAGER, or sole proprietor lead agent when not in an agency). Records
/// separation-of-duties warning metadata when the approver also assessed the risk.
export async function approveHighRiskCase(
  caseId: string,
  approverId: string,
  input: ApproveHighRiskInput = {},
) {
  const sigProblem = signatureDataUrlProblem(input.approverSignatureDataUrl)
  if (sigProblem) throw new CddInputError(sigProblem)

  const approved = input.approved ?? true
  const reason = input.reason?.trim() || null

  return db.$transaction(async (tx) => {
    const { found } = await openCase(tx, caseId, approverId)
    const authority = await resolveApproverAuthority(tx, found, approverId)
    if (!authority.authorized) {
      throw new CddStateError(
        authority.effectiveAgencyId
          ? 'Only an agency owner or manager can approve higher-risk cases'
          : 'Only the lead agent or an agency owner or manager can approve higher-risk cases',
      )
    }
    if (
      (input.expectedSubmissionSeq !== undefined && found.submissionSeq !== input.expectedSubmissionSeq) ||
      (found.submissionSeq > 2 && input.expectedSubmissionSeq === undefined)
    ) {
      throw new CddStateError(
        'This risk assessment was updated while you were reviewing it. Refresh and review the latest answers before approving.',
      )
    }
    const risk = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    if (!risk) throw new CddStateError('Assess the client’s risk first')
    if (
      (input.expectedAssessmentRevision !== undefined && risk.assessmentRevision !== input.expectedAssessmentRevision) ||
      (risk.assessmentRevision > 1 && input.expectedAssessmentRevision === undefined)
    ) {
      throw new CddStateError(
        'This risk assessment was updated while you were reviewing it. Refresh and review the latest answers before approving.',
      )
    }
    if (risk.level !== 'HIGHER') {
      throw new CddStateError('Only higher-risk cases require designated officer approval')
    }

    const priorEnhanced =
      risk.enhancedDetails && typeof risk.enhancedDetails === 'object' && !Array.isArray(risk.enhancedDetails)
        ? (risk.enhancedDetails as Record<string, unknown>)
        : {}
    const resRecommendation = priorEnhanced.resRecommendation
    const alignsWithResRecommendation =
      resRecommendation === 'RECOMMENDED' || resRecommendation === 'NOT_RECOMMENDED'
        ? (approved && resRecommendation === 'RECOMMENDED') || (!approved && resRecommendation === 'NOT_RECOMMENDED')
        : (input.alignsWithResRecommendation ?? true)

    if (!approved && !reason) {
      throw new CddInputError('Specify the reason when not approving a higher-risk case')
    }
    if (!alignsWithResRecommendation && !reason) {
      throw new CddInputError('Specify the reason when the approval does not align with the RES recommendation')
    }

    const approver = await tx.stakeholder.findUniqueOrThrow({
      where: { id: approverId },
      select: { name: true },
    })
    const approvedAt = new Date()
    const separationOfDutiesWarning = risk.assessedById === approverId
    const designation =
      input.designation?.trim() || (authority.soleProprietor ? 'Sole Proprietor / Designated Officer' : 'Designated Officer')

    const approvalRecord = {
      approved,
      approverId,
      approverName: approver.name,
      designation,
      approvedAt: approvedAt.toISOString(),
      assessmentRevision: risk.assessmentRevision,
      alignsWithResRecommendation,
      reason,
      separationOfDutiesWarning,
      soleProprietor: authority.soleProprietor,
      approverSignatureDataUrl: input.approverSignatureDataUrl?.trim() || null,
    }

    await tx.cddRiskAssessment.update({
      where: { caseId },
      data: {
        approvedById: approved ? approverId : null,
        approvedAt: approved ? approvedAt : null,
        enhancedDetails: { ...priorEnhanced, approval: approvalRecord } as unknown as Prisma.InputJsonValue,
      },
    })

    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: approverId,
        kind: approved ? 'RISK_APPROVED' : 'RISK_NOT_APPROVED',
        detail: {
          approved,
          assessmentRevision: risk.assessmentRevision,
          designation,
          alignsWithResRecommendation,
          separationOfDutiesWarning,
          soleProprietor: authority.soleProprietor,
          ...(reason ? { reason } : {}),
        },
      },
    })

    return {
      approved,
      approvedById: approved ? approverId : null,
      approvedBy: approver.name,
      approvedAt: approved ? approvedAt : null,
      assessmentRevision: risk.assessmentRevision,
      alignsWithResRecommendation,
      designation,
      separationOfDutiesWarning,
      soleProprietor: authority.soleProprietor,
    }
  })
}

/// Locks the record and stores the SHA-256 of everything it says, recomputable from the
/// rows with `completedRecord`.
export async function completeCase(caseId: string, agentId: string) {
  return db.$transaction(async (tx) => {
    const { found, particulars, activeBos } = await openCase(tx, caseId, agentId)
    if (!particulars.idSightedAt) throw new CddStateError('Check the client’s ID first')
    const runs = await screeningClear(tx, caseId, particulars)
    const risk = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    if (!risk) throw new CddStateError('Assess the client’s risk first')
    const riskAnswers = risk.answers as Record<string, unknown> | null
    const hasConfirmedPep = runs.some((run) =>
      run.candidates.some((candidate) => candidate.source === 'PEP' && candidate.decision === 'CONFIRMED_MATCH'),
    )
    if (!riskAnswers?.pep && hasConfirmedPep) {
      throw new CddInputError('You confirmed the client is a politically exposed person. Answer yes to that question')
    }
    const hasDeclaredPep = particulars.pepDeclared || activeBos.some((bo) => bo.pepDeclared)
    if (!riskAnswers?.pep && hasDeclaredPep) {
      throw new CddInputError(
        'The client or a beneficial owner declared a politically exposed person status, which makes this case higher risk. Answer yes to the PEP question',
      )
    }
    const enhanced =
      risk.enhancedDetails && typeof risk.enhancedDetails === 'object' && !Array.isArray(risk.enhancedDetails)
        ? (risk.enhancedDetails as Record<string, unknown>)
        : null
    const approval =
      enhanced?.approval && typeof enhanced.approval === 'object' && !Array.isArray(enhanced.approval)
        ? (enhanced.approval as Record<string, unknown>)
        : null
    if (risk.level === 'HIGHER') {
      if (!risk.approvedById || !risk.approvedAt) {
        throw new CddStateError('A higher-risk case requires prior approval from a designated officer before completion')
      }
      if (approval && approval.approved !== true) {
        throw new CddStateError('A higher-risk case requires prior approval from a designated officer before completion')
      }
      if (
        approval &&
        typeof approval.assessmentRevision === 'number' &&
        approval.assessmentRevision !== risk.assessmentRevision
      ) {
        throw new CddStateError(
          'The higher-risk assessment changed after approval. Obtain fresh designated officer approval before completion',
        )
      }
      const hasFunds =
        (typeof riskAnswers?.sourceOfFunds === 'string' && riskAnswers.sourceOfFunds.trim().length > 0) ||
        (Array.isArray(enhanced?.sourceOfFundsCategories) && enhanced.sourceOfFundsCategories.length > 0)
      if (!hasFunds) {
        throw new CddInputError('Record where the client’s funds come from')
      }
    }
    const ongoing =
      risk.ongoingReview && typeof risk.ongoingReview === 'object' && !Array.isArray(risk.ongoingReview)
        ? (risk.ongoingReview as Record<string, unknown>)
        : null
    const eaReview =
      ongoing?.eaReview && typeof ongoing.eaReview === 'object' && !Array.isArray(ongoing.eaReview)
        ? (ongoing.eaReview as Record<string, unknown>)
        : null
    if (
      eaReview &&
      typeof eaReview.assessmentRevision === 'number' &&
      eaReview.assessmentRevision !== risk.assessmentRevision
    ) {
      throw new CddStateError(
        'The ongoing review assessment changed after Estate Agent review. Obtain a fresh Estate Agent review before completion',
      )
    }
    const [caseIdentity, existingEvents, allCaseCandidates] = await Promise.all([
      tx.cddCase.findUniqueOrThrow({
        where: { id: caseId },
        select: {
          agent: { select: { name: true, branding: true } },
          agency: { select: { name: true, updatedAt: true, branding: true } },
          property: { select: { line1: true, unit: true, postalCode: true, type: true } },
          tenancy: {
            select: {
              monthlyRent: true,
              monthlyRentEntered: true,
              property: { select: { line1: true, unit: true, postalCode: true, type: true } },
            },
          },
        },
      }),
      tx.cddEvent.findMany({ where: { caseId }, select: { actorId: true } }),
      tx.screeningCandidate.findMany({
        where: { run: { caseId }, decidedById: { not: null } },
        select: { decidedById: true },
      }),
    ])
    const peopleIds = [
      ...new Set(
        [
          agentId,
          found.agentId,
          risk.assessedById,
          risk.approvedById,
          particulars.idSightedById,
          particulars.submittedById,
          typeof eaReview?.actorId === 'string' ? eaReview.actorId : null,
          ...existingEvents.map((event) => event.actorId),
          ...allCaseCandidates.map((candidate) => candidate.decidedById),
        ].filter((id): id is string => Boolean(id)),
      ),
    ].sort()
    const peopleRows = await tx.stakeholder.findMany({
      where: { id: { in: peopleIds } },
      select: { id: true, name: true },
    })
    const peopleMap = new Map(peopleRows.map((person) => [person.id, person.name]))
    const actorNames: Record<string, string> = Object.fromEntries(
      peopleIds
        .map((id) => [id, peopleMap.get(id)])
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    )
    const branding = reportBranding({
      reportAgentFrozen: true,
      reportAgent: caseIdentity.agent,
      reportAgency: caseIdentity.agency,
      tenancy: { agent: null, agency: null },
    })
    const prop = caseIdentity.tenancy?.property ?? caseIdentity.property
    const propertyAddress = prop
      ? [[prop.unit, prop.line1].filter(Boolean).join(' '), `Singapore ${prop.postalCode}`].join(', ')
      : null
    const propertyType = prop ? (PROPERTY_TYPE_LABELS[prop.type] ?? prop.type) : null
    const monthlyRental =
      (typeof enhanced?.monthlyRental === 'string' && enhanced.monthlyRental.trim() ? enhanced.monthlyRental.trim() : null) ||
      (caseIdentity.tenancy?.monthlyRentEntered !== false && caseIdentity.tenancy?.monthlyRent
        ? `S$${caseIdentity.tenancy.monthlyRent.toString()}`
        : null)
    const completionSnapshot: CompletionSnapshot = {
      agentName: caseIdentity.agent.name,
      ceaRegistration: branding?.ceaRegistration ?? null,
      agencyName: branding?.agencyName ?? null,
      agencyLicence: branding?.agencyLicence ?? null,
      propertyAddress,
      propertyType,
      isHdb: prop?.type === 'HDB',
      monthlyRental,
      completedByName: peopleMap.get(agentId) ?? caseIdentity.agent.name,
      assessedByName: peopleMap.get(risk.assessedById) ?? null,
      approvedByName: risk.approvedById ? (peopleMap.get(risk.approvedById) ?? null) : null,
      approvingDesignation: typeof approval?.designation === 'string' ? approval.designation : null,
      actorNames,
    }
    const completedAt = new Date()
    await tx.cddCase.update({ where: { id: caseId }, data: { status: 'COMPLETE', completedAt } })
    const contentHash = addendumHash(await completedRecord(tx, caseId, agentId, completionSnapshot))
    await tx.cddCase.update({ where: { id: caseId }, data: { contentHash } })
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: agentId,
        kind: 'COMPLETED',
        detail: {
          contentHash,
          version: found.version,
          snapshotFrozen: true,
          ...completionSnapshot,
          completionSnapshot,
        },
      },
    })
    return { contentHash, completedAt }
  })
}

function sha256Text(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

/// Everything a completed case records, without any raw ID number. Preserves exact
/// field shape for legacy cases while hashing all 2025 CEA fields when present.
export async function completedRecord(
  tx: Prisma.TransactionClient,
  caseId: string,
  completedById: string,
  snapshotOverride?: CompletionSnapshot | null,
) {
  const found = await tx.cddCase.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      particulars: true,
      beneficialOwners: { where: { archivedAt: null }, orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] },
      riskAssessment: true,
      screeningRuns: { orderBy: { ranAt: 'desc' }, include: { candidates: { orderBy: { reference: 'asc' } } } },
      events: { where: { kind: 'COMPLETED' }, orderBy: { createdAt: 'desc' }, take: 1, select: { detail: true } },
    },
  })
  const p = found.particulars!
  const currentRuns = found.screeningRuns.filter((run) => run.ranAt >= p.submittedAt)
  const primaryRun = currentRuns.find((run) => run.beneficialOwnerId === null)
  if (!primaryRun) throw new CddStateError('The client has not been screened yet. Screen them first')
  const risk = found.riskAssessment!
  const activeBos = p.kind === 'ENTITY' ? found.beneficialOwners : []
  const boRuns = activeBos.map((bo) => ({
    bo,
    run: currentRuns.find((run) => run.beneficialOwnerId === bo.id) ?? null,
  }))
  const frozenSnapshot =
    snapshotOverride !== undefined
      ? snapshotOverride
      : extractFrozenSnapshot(found.events?.[0]?.detail)

  return {
    caseId: found.id,
    reference: caseReference(found.id),
    version: found.version,
    agentId: found.agentId,
    clientId: found.clientId,
    clientRole: found.clientRole,
    ...(found.partyRelation !== 'CLIENT' ? { partyRelation: found.partyRelation } : {}),
    ...(found.renewedFromCaseId ? { renewedFromCaseId: found.renewedFromCaseId } : {}),
    ...(frozenSnapshot ? { completionSnapshot: frozenSnapshot } : {}),
    particulars: {
      kind: p.kind,
      legalName: p.legalName,
      idType: p.idType,
      idNumberLast4: p.idNumberLast4,
      nationality: p.nationality,
      dateOfBirth: p.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      address: p.address,
      ...(p.occupation ? { occupation: p.occupation } : {}),
      ...(p.actingCapacity !== 'SELF' ? { actingCapacity: p.actingCapacity } : {}),
      ...(p.onBehalfOfDetails ? { onBehalfOfDetails: p.onBehalfOfDetails } : {}),
      ...(p.entityDetails ? { entityDetails: p.entityDetails } : {}),
      ...(p.clientSignatureDataUrl ? { clientSignatureHash: sha256Text(p.clientSignatureDataUrl) } : {}),
      pepDeclared: p.pepDeclared,
      pepDetails: p.pepDetails,
      submittedInPerson: p.submittedInPerson,
      submittedAt: p.submittedAt.toISOString(),
      idSightedById: p.idSightedById,
      idSightedAt: p.idSightedAt?.toISOString() ?? null,
    },
    ...(activeBos.length > 0
      ? {
          beneficialOwners: activeBos.map((bo) => ({
            id: bo.id,
            legalName: bo.legalName,
            idType: bo.idType,
            idNumberLast4: bo.idNumberLast4,
            nationality: bo.nationality,
            dateOfBirth: bo.dateOfBirth?.toISOString().slice(0, 10) ?? null,
            ...(bo.address ? { address: bo.address } : {}),
            ...(bo.occupation ? { occupation: bo.occupation } : {}),
            ownershipPercent: bo.ownershipPercent !== null ? Number(bo.ownershipPercent) : null,
            pepDeclared: bo.pepDeclared,
          })),
        }
      : {}),
    screening: {
      runId: primaryRun.id,
      ranAt: primaryRun.ranAt.toISOString(),
      provider: primaryRun.provider,
      listVersions: primaryRun.listVersions,
      candidates: primaryRun.candidates.map((candidate) => ({
        source: candidate.source,
        reference: candidate.reference,
        matchedName: candidate.matchedName,
        score: candidate.score,
        decision: candidate.decision,
        reason: candidate.reason,
        decidedById: candidate.decidedById,
        decidedAt: candidate.decidedAt?.toISOString() ?? null,
      })),
    },
    ...(boRuns.length > 0
      ? {
          beneficialOwnerScreening: boRuns.map(({ bo, run }) => ({
            beneficialOwnerId: bo.id,
            runId: run?.id ?? null,
            ranAt: run?.ranAt.toISOString() ?? null,
            provider: run?.provider ?? null,
            listVersions: run?.listVersions ?? null,
            candidates: (run?.candidates ?? []).map((candidate) => ({
              source: candidate.source,
              reference: candidate.reference,
              matchedName: candidate.matchedName,
              score: candidate.score,
              decision: candidate.decision,
              reason: candidate.reason,
              decidedById: candidate.decidedById,
              decidedAt: candidate.decidedAt?.toISOString() ?? null,
            })),
          })),
        }
      : {}),
    risk: {
      checklistVersion: risk.checklistVersion,
      answers: risk.answers,
      ...(risk.redFlags ? { redFlags: risk.redFlags } : {}),
      ...(risk.enhancedDetails ? { enhancedDetails: risk.enhancedDetails } : {}),
      ...(risk.ongoingReview ? { ongoingReview: risk.ongoingReview } : {}),
      ...(risk.declaringResSnapshot ? { declaringResSnapshot: risk.declaringResSnapshot } : {}),
      ...(risk.resSignatureDataUrl ? { resSignatureHash: sha256Text(risk.resSignatureDataUrl) } : {}),
      level: risk.level,
      assessedById: risk.assessedById,
      assessedAt: risk.assessedAt.toISOString(),
      ...(risk.approvedById
        ? {
            approvedById: risk.approvedById,
            approvedAt: risk.approvedAt?.toISOString() ?? null,
          }
        : {}),
    },
    completedById,
    completedAt: found.completedAt!.toISOString(),
  }
}
