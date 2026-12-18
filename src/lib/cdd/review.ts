import { createHash } from 'node:crypto'
import { Prisma, type StakeholderKind } from '@/generated/prisma'
import { addendumHash } from '@/lib/addenda'
import { db } from '@/lib/db'
import { reportBranding } from '@/lib/report-agent'
import { caseInScope, caseReference, currentBeneficialOwners, lockCddCaseInOrder, storedParticularsProblem } from './cases'
import { CddInputError, CddStateError } from './errors'
import { signatureDataUrlProblem } from './particulars-rules'
import {
  RISK_CHECKLIST_VERSION,
  riskLevel,
  type EnhancedDetailsInput,
  type OngoingReviewInput,
  type RedFlagsInput,
  type RiskKey,
} from './risk'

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
  if (storedParticularsProblem(particulars)) throw new CddStateError('The particulars need correcting first')
  return { found, particulars }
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
    const problem = storedParticularsProblem(particulars)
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

  const level = riskLevel(answers, options.redFlags)
  const funds = summarizeSourceOfFunds(sourceOfFunds, options.enhancedDetails)
  if (level === 'HIGHER' && !funds) throw new CddInputError('Record where the client’s funds come from')

  await db.$transaction(async (tx) => {
    const { particulars } = await openCase(tx, caseId, agentId)
    if (!particulars.idSightedAt) throw new CddStateError('Check the client’s ID first')
    const runs = await screeningClear(tx, caseId, particulars)
    const hasConfirmedPep = runs.some((run) =>
      run.candidates.some((candidate) => candidate.source === 'PEP' && candidate.decision === 'CONFIRMED_MATCH'),
    )
    if (!answers.pep && hasConfirmedPep) {
      throw new CddInputError('You confirmed the client is a politically exposed person. Answer yes to that question')
    }
    const existing = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    const preservedApproval =
      level === 'HIGHER' && existing?.enhancedDetails && typeof existing.enhancedDetails === 'object'
        ? (existing.enhancedDetails as Record<string, unknown>).approval
        : undefined
    const sanitizedEnhanced = options.enhancedDetails
      ? Object.fromEntries(
          Object.entries(options.enhancedDetails as Record<string, unknown>).filter(([key]) => key !== 'approval'),
        )
      : null
    const enhancedDetails: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined =
      level === 'HIGHER'
        ? sanitizedEnhanced
          ? ({
              ...sanitizedEnhanced,
              ...(preservedApproval !== undefined ? { approval: preservedApproval } : {}),
            } as unknown as Prisma.InputJsonValue)
          : options.enhancedDetails === null
            ? preservedApproval !== undefined
              ? ({ approval: preservedApproval } as unknown as Prisma.InputJsonValue)
              : Prisma.DbNull
            : undefined
        : Prisma.DbNull
    const assessment = {
      checklistVersion: RISK_CHECKLIST_VERSION,
      answers: { ...answers, sourceOfFunds: level === 'HIGHER' ? funds : null },
      redFlags: options.redFlags ? (options.redFlags as unknown as Prisma.InputJsonValue) : undefined,
      enhancedDetails,
      ongoingReview: options.ongoingReview ? (options.ongoingReview as unknown as Prisma.InputJsonValue) : undefined,
      resSignatureDataUrl: options.resSignatureDataUrl?.trim() || null,
      level,
      assessedById: agentId,
      assessedAt: new Date(),
      ...(level === 'STANDARD' ? { approvedById: null, approvedAt: null } : {}),
    }
    await tx.cddRiskAssessment.upsert({ where: { caseId }, create: { caseId, ...assessment }, update: assessment })
    await tx.cddCase.update({ where: { id: caseId }, data: { riskLevel: level } })
    await tx.cddEvent.create({ data: { caseId, actorId: agentId, kind: 'RISK_ASSESSED', detail: { level } } })
  })
}

export type ApproveHighRiskInput = {
  approved?: boolean
  designation?: string | null
  alignsWithResRecommendation?: boolean
  reason?: string | null
  approverSignatureDataUrl?: string | null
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
  const alignsWithResRecommendation = input.alignsWithResRecommendation ?? true
  const reason = input.reason?.trim() || null
  if (!alignsWithResRecommendation && !reason) {
    throw new CddInputError('Specify the reason when the approval does not align with the RES recommendation')
  }

  return db.$transaction(async (tx) => {
    const { found } = await openCase(tx, caseId, approverId)
    const risk = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
    if (!risk) throw new CddStateError('Assess the client’s risk first')
    if (risk.level !== 'HIGHER') {
      throw new CddStateError('Only higher-risk cases require designated officer approval')
    }

    const linkedTenancy = found.tenancyId
      ? await tx.tenancy.findUnique({
          where: { id: found.tenancyId },
          select: { agencyId: true, agentId: true },
        })
      : null
    const effectiveAgencyId = linkedTenancy?.agencyId ?? found.agencyId

    let soleProprietor = false
    if (effectiveAgencyId) {
      const membership = await tx.agencyMembership.findFirst({
        where: {
          agencyId: effectiveAgencyId,
          stakeholderId: approverId,
          status: 'ACTIVE',
          role: { in: ['OWNER', 'MANAGER'] },
        },
        select: { role: true },
      })
      if (!membership) {
        throw new CddStateError('Only an agency owner or manager can approve higher-risk cases')
      }
    } else {
      const leadAgentId = linkedTenancy?.agentId ?? found.agentId
      if (leadAgentId !== approverId) {
        throw new CddStateError('Only the lead agent or an agency owner or manager can approve higher-risk cases')
      }
      soleProprietor = true
    }

    const approver = await tx.stakeholder.findUniqueOrThrow({
      where: { id: approverId },
      select: { name: true },
    })
    const approvedAt = new Date()
    const separationOfDutiesWarning = risk.assessedById === approverId
    const designation = input.designation?.trim() || (soleProprietor ? 'Sole Proprietor / Designated Officer' : 'Designated Officer')

    const priorEnhanced =
      risk.enhancedDetails && typeof risk.enhancedDetails === 'object'
        ? (risk.enhancedDetails as Record<string, unknown>)
        : {}
    const approvalRecord = {
      approved,
      approverId,
      approverName: approver.name,
      designation,
      approvedAt: approvedAt.toISOString(),
      alignsWithResRecommendation,
      reason,
      separationOfDutiesWarning,
      soleProprietor,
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
          designation,
          alignsWithResRecommendation,
          separationOfDutiesWarning,
          soleProprietor,
          ...(reason ? { reason } : {}),
        },
      },
    })

    return {
      approved,
      approvedById: approved ? approverId : null,
      approvedBy: approver.name,
      approvedAt: approved ? approvedAt : null,
      designation,
      separationOfDutiesWarning,
      soleProprietor,
    }
  })
}

/// Locks the record and stores the SHA-256 of everything it says, recomputable from the
/// rows with `completedRecord`.
export async function completeCase(caseId: string, agentId: string) {
  return db.$transaction(async (tx) => {
    const { found, particulars } = await openCase(tx, caseId, agentId)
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
    if (risk.level === 'HIGHER' && (!risk.approvedById || !risk.approvedAt)) {
      throw new CddStateError('A higher-risk case requires prior approval from a designated officer before completion')
    }
    const caseIdentity = await tx.cddCase.findUniqueOrThrow({
      where: { id: caseId },
      select: {
        agent: { select: { name: true, branding: true } },
        agency: { select: { name: true, updatedAt: true, branding: true } },
      },
    })
    const branding = reportBranding({
      reportAgentFrozen: true,
      reportAgent: caseIdentity.agent,
      reportAgency: caseIdentity.agency,
      tenancy: { agent: null, agency: null },
    })
    const completedAt = new Date()
    await tx.cddCase.update({ where: { id: caseId }, data: { status: 'COMPLETE', completedAt } })
    const contentHash = addendumHash(await completedRecord(tx, caseId, agentId))
    await tx.cddCase.update({ where: { id: caseId }, data: { contentHash } })
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: agentId,
        kind: 'COMPLETED',
        detail: {
          contentHash,
          version: found.version,
          agentName: caseIdentity.agent.name,
          ceaRegistration: branding?.ceaRegistration ?? null,
          agencyName: branding?.agencyName ?? null,
          agencyLicence: branding?.agencyLicence ?? null,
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
export async function completedRecord(tx: Prisma.TransactionClient, caseId: string, completedById: string) {
  const found = await tx.cddCase.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      particulars: true,
      beneficialOwners: { where: { archivedAt: null }, orderBy: { createdAt: 'asc' } },
      riskAssessment: true,
      screeningRuns: { orderBy: { ranAt: 'desc' }, include: { candidates: { orderBy: { reference: 'asc' } } } },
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

  return {
    caseId: found.id,
    reference: caseReference(found.id),
    version: found.version,
    agentId: found.agentId,
    clientId: found.clientId,
    clientRole: found.clientRole,
    ...(found.partyRelation !== 'CLIENT' ? { partyRelation: found.partyRelation } : {}),
    ...(found.renewedFromCaseId ? { renewedFromCaseId: found.renewedFromCaseId } : {}),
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
