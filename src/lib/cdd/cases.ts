import { clientChecksEnabled, requireClientChecksEnabled } from './availability'
import { createHash } from 'node:crypto'
import type {
  CddActingCapacity,
  CddBeneficialOwner,
  CddClientRole,
  CddIdType,
  CddParticulars,
  CddPartyRelation,
  CddStatus,
  Prisma,
  ScreeningDecision,
  StakeholderKind,
} from '@/generated/prisma'
import { actsAsAgent } from '@/lib/auth'
import { lockAgencyTenancy, requireAgencyMembership } from '@/lib/agency'
import { db } from '@/lib/db'
import { screen } from '@/lib/screening/match'
import { currentSanctionsLists } from '@/lib/screening/lists'
import { pepEntries, type PepEntry } from '@/lib/screening/dilisense'
import { recordServerError } from '@/lib/errors'
import { reportBranding } from '@/lib/report-agent'
import { dueDiligenceApplies } from '@/lib/country'
import { assertCanStartClientChecks, hasActiveProTeam } from '@/lib/plan'
import { decryptIdNumber, encryptIdNumber, maskIdNumber } from './crypto'
import { CddInputError, CddStateError } from './errors'
import { normalizeIdNumber } from './id-number'
import {
  entityParticularsProblem,
  particularsProblem,
  type EntityDetails,
  type EntityParticulars,
  type IndividualParticulars,
  type OnBehalfOfDetails,
} from './particulars-rules'
import { RISK_QUESTIONS } from './risk'

export { CddInputError, CddStateError }

/// CEA customer due diligence for one client or unrepresented counterparty of one deal.
/// Every function takes the acting person explicitly and refuses with the same "Case not
/// found" as a missing row, so ids cannot be probed. The client is never told anything
/// about screening: telling someone they are the subject of a report is an offence.

const NOT_FOUND = 'Case not found'
const NOT_SINGAPORE = 'Client checks are CEA due diligence, for Singapore properties only'

/// Who works a case: the agent who started it, anyone working its linked tenancy, and the
/// owners and managers of its agency. Excludes trashed properties and prevents removed
/// agency agents from retaining access to reassigned tenancies.
export function cddCaseScope(actorId: string): Prisma.CddCaseWhereInput {
  return {
    AND: [
      { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
      { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
      {
        OR: [
          { agentId: actorId, agencyId: null, OR: [{ tenancyId: null }, { tenancy: actsAsAgent(actorId) }] },
          { tenancyId: null, agentId: actorId, agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } } },
          { tenancy: actsAsAgent(actorId) },
          { agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } } } } },
        ],
      },
    ],
  }
}

/// Acquires locks in canonical order: Agency FOR SHARE -> Property FOR KEY SHARE ->
/// Tenancy FOR UPDATE -> CddCase FOR UPDATE, then verifies the linkage did not change
/// concurrently before callers recheck authorization.
export async function lockCddCaseInOrder(
  tx: Prisma.TransactionClient,
  caseId: string,
  notFoundMessage = NOT_FOUND,
) {
  const before = await tx.cddCase.findUnique({
    where: { id: caseId },
    select: {
      agencyId: true,
      propertyId: true,
      tenancyId: true,
      tenancy: { select: { agencyId: true, propertyId: true } },
    },
  })
  if (!before) throw new Error(notFoundMessage)
  const agencyIds = [
    ...new Set([before.tenancy?.agencyId, before.agencyId].filter((id): id is string => Boolean(id))),
  ].sort()
  for (const agencyId of agencyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
  }
  const propertyIds = [
    ...new Set([before.tenancy?.propertyId, before.propertyId].filter((id): id is string => Boolean(id))),
  ].sort()
  for (const propertyId of propertyIds) {
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR KEY SHARE`
  }
  if (before.tenancyId) {
    await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "id" = ${before.tenancyId} FOR UPDATE`
  }
  await tx.$queryRaw`SELECT "id" FROM "CddCase" WHERE "id" = ${caseId} FOR UPDATE`
  const current = await tx.cddCase.findUnique({
    where: { id: caseId },
    select: {
      agencyId: true,
      propertyId: true,
      tenancyId: true,
      tenancy: { select: { agencyId: true, propertyId: true } },
    },
  })
  if (
    !current ||
    current.agencyId !== before.agencyId ||
    current.propertyId !== before.propertyId ||
    current.tenancyId !== before.tenancyId ||
    current.tenancy?.agencyId !== before.tenancy?.agencyId ||
    current.tenancy?.propertyId !== before.tenancy?.propertyId
  ) {
    throw new Error(notFoundMessage)
  }
}

export async function caseInScope(caseId: string, actorId: string, client: Prisma.TransactionClient = db) {
  const found = await client.cddCase.findFirst({ where: { id: caseId, ...cddCaseScope(actorId) } })
  if (!found) throw new Error(NOT_FOUND)
  return found
}

async function validateRenewedFromCase(
  tx: Prisma.TransactionClient,
  actorId: string,
  renewedFromCaseId: string,
  target: {
    propertyId?: string | null
    agencyId: string | null
    clientRole: CddClientRole
    clientId?: string | null
  },
) {
  const prior = await tx.cddCase.findFirst({
    where: { id: renewedFromCaseId, ...cddCaseScope(actorId) },
    include: { tenancy: { select: { propertyId: true, agencyId: true } } },
  })
  if (!prior) throw new Error(NOT_FOUND)
  if (prior.status !== 'COMPLETE') {
    throw new CddInputError('The prior due diligence case must be completed before starting an ongoing review')
  }
  const priorPropertyId = prior.tenancy?.propertyId ?? prior.propertyId
  if (target.propertyId && priorPropertyId && priorPropertyId !== target.propertyId) {
    throw new CddInputError('The prior due diligence case belongs to a different property')
  }
  const priorAgencyId = prior.tenancy?.agencyId ?? prior.agencyId
  if (priorAgencyId !== target.agencyId) {
    throw new CddInputError('The prior due diligence case belongs to a different team or workspace')
  }
  if (prior.clientRole !== target.clientRole) {
    throw new CddInputError('The prior due diligence case is for a different party role')
  }
  if (!target.clientId || prior.clientId !== target.clientId) {
    throw new CddInputError('The prior due diligence case belongs to a different client')
  }
  return { ...prior, effectivePropertyId: priorPropertyId }
}

const DUAL_CLIENT_ERROR =
  'You cannot represent both the landlord and the tenant as your client on the same tenancy. Record the other side as an unrepresented counterparty instead.'

async function findPriorCompletedRenewalCaseId(
  tx: Prisma.TransactionClient,
  actorId: string,
  renewedFromTenancyId: string,
  target: {
    clientId: string
    clientRole: CddClientRole
    agencyId: string | null
    propertyId: string
  },
): Promise<string | null> {
  const prior = await tx.cddCase.findFirst({
    where: {
      tenancyId: renewedFromTenancyId,
      clientId: target.clientId,
      clientRole: target.clientRole,
      status: 'COMPLETE',
      ...cddCaseScope(actorId),
    },
    orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      agencyId: true,
      propertyId: true,
      tenancy: { select: { agencyId: true, propertyId: true } },
    },
  })
  if (!prior) return null
  const priorAgencyId = prior.tenancy?.agencyId ?? prior.agencyId
  const priorPropertyId = prior.tenancy?.propertyId ?? prior.propertyId
  if (priorAgencyId !== target.agencyId) return null
  if (priorPropertyId && priorPropertyId !== target.propertyId) return null
  return prior.id
}

export type StartDeal = {
  clientName: string
  clientEmail?: string | null
  clientRole: CddClientRole
  partyRelation?: CddPartyRelation
  renewedFromCaseId?: string | null
  propertyId?: string | null
  tenancyId?: string | null
  agencyId?: string | null
  personal?: boolean
}

/// "Start a deal": due diligence begins before any lease or check-in exists. Naming an
/// existing tenancy links the case now; otherwise it is linked when the check-in creates one.
export async function startDeal(actorId: string, input: StartDeal) {
  requireClientChecksEnabled()
  const name = input.clientName.trim()
  if (!name) throw new CddInputError('Enter the client’s name')
  if (input.agencyId && input.personal === true) {
    throw new CddInputError('Choose either a team or a personal workspace, not both')
  }
  const email = input.clientEmail?.trim().toLowerCase() || null
  const partyRelation: CddPartyRelation = input.partyRelation ?? 'CLIENT'
  return db.$transaction(async (tx) => {
    let tenancy: {
      id: string
      propertyId: string
      agencyId: string | null
      landlordId: string
      tenantId: string
      renewedFromId: string | null
      landlord: { id: string; email: string | null }
      tenant: { id: string; email: string | null }
    } | null = null
    let linkedProperty: { id: string; agencyId: string | null } | null = null
    if (input.tenancyId) {
      await lockAgencyTenancy(input.tenancyId, tx)
      const found = await tx.tenancy.findFirst({
        where: { id: input.tenancyId, ...actsAsAgent(actorId) },
        select: {
          id: true,
          propertyId: true,
          agencyId: true,
          landlordId: true,
          tenantId: true,
          renewedFromId: true,
          landlord: { select: { id: true, email: true } },
          tenant: { select: { id: true, email: true } },
          property: { select: { country: true } },
        },
      })
      if (!found) throw new Error('Tenancy not found')
      if (!dueDiligenceApplies(found.property.country)) throw new CddInputError(NOT_SINGAPORE)
      if (input.agencyId && found.agencyId && input.agencyId !== found.agencyId) {
        throw new CddInputError('The selected team does not match this tenancy')
      }
      tenancy = found
    } else if (input.propertyId) {
      const propMeta = await tx.property.findUnique({
        where: { id: input.propertyId },
        select: {
          agencyId: true,
          tenancies: {
            where: actsAsAgent(actorId),
            orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { agencyId: true },
          },
        },
      })
      if (!propMeta) throw new Error('Property not found')
      const expectedPropAgencyId = propMeta.tenancies[0]?.agencyId ?? propMeta.agencyId ?? null
      if (expectedPropAgencyId) {
        await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${expectedPropAgencyId} FOR SHARE`
        await requireAgencyMembership(expectedPropAgencyId, actorId, tx)
      }
      await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${input.propertyId} FOR KEY SHARE`
      const prop = await tx.property.findFirst({
        where: {
          id: input.propertyId,
          trashedAt: null,
          OR: [
            { tenancies: { some: actsAsAgent(actorId) } },
            { createdById: actorId, agencyId: null },
            { agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } } },
          ],
        },
        select: {
          id: true,
          country: true,
          agencyId: true,
          tenancies: {
            where: actsAsAgent(actorId),
            orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { agencyId: true },
          },
        },
      })
      if (!prop) throw new Error('Property not found')
      if (!dueDiligenceApplies(prop.country)) throw new CddInputError(NOT_SINGAPORE)
      const resolvedPropAgencyId = prop.tenancies[0]?.agencyId ?? prop.agencyId ?? null
      if (resolvedPropAgencyId !== expectedPropAgencyId) throw new Error('Property not found')
      if (input.agencyId && resolvedPropAgencyId && input.agencyId !== resolvedPropAgencyId) {
        throw new CddInputError('The selected team does not match this property')
      }
      linkedProperty = { id: prop.id, agencyId: resolvedPropAgencyId }
    }

    let agencyId: string | null = tenancy
      ? tenancy.agencyId
      : linkedProperty
        ? (linkedProperty.agencyId ?? input.agencyId ?? null)
        : (input.agencyId ?? null)

    if (!tenancy && !linkedProperty && !agencyId && input.personal !== true && !input.renewedFromCaseId) {
      const activeMemberships = await tx.agencyMembership.findMany({
        where: { stakeholderId: actorId, status: 'ACTIVE' },
        select: { agencyId: true, role: true },
      })
      const agentMemberships = activeMemberships.filter((m) => m.role === 'AGENT')
      if (agentMemberships.length === 1 && activeMemberships.length === 1) {
        agencyId = agentMemberships[0].agencyId
      } else if (agentMemberships.length > 0) {
        throw new CddInputError('Choose a team or personal workspace before starting this check')
      }
    }

    if (agencyId && !tenancy && agencyId !== linkedProperty?.agencyId) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
      await requireAgencyMembership(agencyId, actorId, tx)
    }
    const existingClient = email
      ? await tx.stakeholder.findUnique({ where: { email }, select: { id: true } })
      : null
    let boundClientId: string | null = existingClient?.id ?? null
    if (tenancy) {
      const tenancyParty = input.clientRole === 'LANDLORD' ? tenancy.landlord : tenancy.tenant
      const tenancyPartyEmail = tenancyParty.email?.trim().toLowerCase() ?? null
      if (email && tenancyPartyEmail !== null && email !== tenancyPartyEmail) {
        throw new CddInputError(
          `Client email must match the ${input.clientRole.toLowerCase()} on file for this tenancy (${tenancyPartyEmail})`,
        )
      }
      if (email && existingClient && existingClient.id !== tenancyParty.id) {
        throw new CddInputError(
          `That email belongs to a different person than the ${input.clientRole.toLowerCase()} recorded on this tenancy`,
        )
      }
      boundClientId = tenancyParty.id
    }
    let priorPropertyId: string | null = null
    let effectiveRenewedFromCaseId: string | null = input.renewedFromCaseId ?? null
    if (effectiveRenewedFromCaseId) {
      const prior = await validateRenewedFromCase(tx, actorId, effectiveRenewedFromCaseId, {
        propertyId: tenancy?.propertyId ?? linkedProperty?.id ?? null,
        agencyId,
        clientRole: input.clientRole,
        clientId: boundClientId,
      })
      priorPropertyId = prior.effectivePropertyId
      if (!tenancy && !linkedProperty && priorPropertyId) {
        await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${priorPropertyId} FOR KEY SHARE`
        const prop = await tx.property.findUnique({
          where: { id: priorPropertyId },
          select: { trashedAt: true },
        })
        if (!prop || prop.trashedAt) throw new Error(NOT_FOUND)
      }
    } else if (tenancy?.renewedFromId && boundClientId) {
      effectiveRenewedFromCaseId = await findPriorCompletedRenewalCaseId(tx, actorId, tenancy.renewedFromId, {
        clientId: boundClientId,
        clientRole: input.clientRole,
        agencyId,
        propertyId: tenancy.propertyId,
      })
    }
    if (tenancy && partyRelation === 'CLIENT') {
      const oppositeRole: CddClientRole = input.clientRole === 'LANDLORD' ? 'TENANT' : 'LANDLORD'
      const existingOppositeClient = await tx.cddCase.findFirst({
        where: {
          tenancyId: tenancy.id,
          agentId: actorId,
          clientRole: oppositeRole,
          partyRelation: 'CLIENT',
        },
        select: { id: true },
      })
      if (existingOppositeClient) {
        throw new CddStateError(DUAL_CLIENT_ERROR)
      }
    }
    if (agencyId || !(await hasActiveProTeam(actorId, tx))) {
      await assertCanStartClientChecks(await tx.stakeholder.findUniqueOrThrow({ where: { id: actorId } }), agencyId, 1, tx)
    }
    const clientId = boundClientId
      ? boundClientId
      : email
        ? (await tx.stakeholder.upsert({ where: { email }, update: {}, create: { name, email } })).id
        : (await tx.stakeholder.create({ data: { name } })).id
    const created = await tx.cddCase.create({
      data: {
        agentId: actorId,
        clientId,
        clientRole: input.clientRole,
        partyRelation,
        renewedFromCaseId: effectiveRenewedFromCaseId,
        tenancyId: tenancy?.id,
        propertyId: tenancy?.propertyId ?? linkedProperty?.id ?? priorPropertyId,
        agencyId,
      },
    })
    await tx.cddEvent.create({
      data: {
        caseId: created.id,
        actorId,
        kind: 'STARTED',
        detail: {
          clientRole: input.clientRole,
          partyRelation,
          ...(effectiveRenewedFromCaseId ? { renewedFromCaseId: effectiveRenewedFromCaseId } : {}),
        },
      },
    })
    return created
  })
}

export type VerifyTenancyPartiesOptions = {
  partyRelation?: CddPartyRelation
  partyRelations?: Partial<Record<CddClientRole, CddPartyRelation>>
  renewedFromCaseId?: string | null
  renewedFromCaseIds?: Partial<Record<CddClientRole, string | null>>
}

/// Starts due diligence on a tenancy's landlord and tenant, as the people already on it,
/// and emails each one with an address. A party who already has a case on this tenancy is
/// skipped, so a retried create or a second tap never starts anything twice; the tenancy
/// row lock serializes two taps at once.
export async function verifyTenancyParties(
  actorId: string,
  tenancyId: string,
  roles: CddClientRole[] = ['LANDLORD', 'TENANT'],
  options: VerifyTenancyPartiesOptions = {},
) {
  requireClientChecksEnabled()
  const uniqueRoles = [...new Set(roles)]
  if (
    uniqueRoles.includes('LANDLORD') &&
    uniqueRoles.includes('TENANT') &&
    options.partyRelations?.LANDLORD === 'CLIENT' &&
    options.partyRelations?.TENANT === 'CLIENT'
  ) {
    throw new CddInputError('Under CEA rules, one salesperson cannot represent both landlord and tenant as clients on the same tenancy')
  }
  const started = await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    const tenancy = await tx.tenancy.findFirst({
      where: { id: tenancyId, ...actsAsAgent(actorId) },
      select: {
        id: true,
        propertyId: true,
        agencyId: true,
        landlordId: true,
        tenantId: true,
        renewedFromId: true,
        cddCases: { select: { clientId: true, clientRole: true, agentId: true, partyRelation: true } },
        property: { select: { country: true } },
      },
    })
    if (!tenancy) throw new Error('Tenancy not found')
    if (!dueDiligenceApplies(tenancy.property.country)) throw new CddInputError(NOT_SINGAPORE)
    const missing = uniqueRoles.filter((role) => {
      const currentPartyId = role === 'LANDLORD' ? tenancy.landlordId : tenancy.tenantId
      return !tenancy.cddCases.some(
        (existing) => existing.clientRole === role && existing.clientId === currentPartyId,
      )
    })
    const defaultPairRelations = uniqueRoles.includes('LANDLORD') && uniqueRoles.includes('TENANT') && !options.partyRelations && !options.partyRelation
    const actorClientRoles = new Set<CddClientRole>(
      tenancy.cddCases
        .filter((existing) => existing.agentId === actorId && existing.partyRelation === 'CLIENT')
        .map((existing) => existing.clientRole),
    )
    const planned = missing.map((role) => {
      const oppositeRole: CddClientRole = role === 'LANDLORD' ? 'TENANT' : 'LANDLORD'
      const partyRelation: CddPartyRelation =
        options.partyRelations?.[role] ??
        options.partyRelation ??
        (defaultPairRelations && (role === 'TENANT' || actorClientRoles.has(oppositeRole))
          ? 'UNREPRESENTED_COUNTERPARTY'
          : 'CLIENT')
      return { role, partyRelation }
    })
    // Enforce CEA single-representation rule under the tenancy lock against both existing
    // cases for this agent and the roles being created in this call.
    for (const item of planned) {
      if (item.partyRelation !== 'CLIENT') continue
      const oppositeRole: CddClientRole = item.role === 'LANDLORD' ? 'TENANT' : 'LANDLORD'
      if (actorClientRoles.has(oppositeRole)) {
        throw new CddStateError(DUAL_CLIENT_ERROR)
      }
      actorClientRoles.add(item.role)
    }
    if (missing.length) {
      await assertCanStartClientChecks(await tx.stakeholder.findUniqueOrThrow({ where: { id: actorId } }), tenancy.agencyId, missing.length, tx)
    }
    const created: { role: CddClientRole; caseId: string; partyRelation: CddPartyRelation }[] = []
    for (const { role, partyRelation } of planned) {
      const targetClientId = role === 'LANDLORD' ? tenancy.landlordId : tenancy.tenantId
      const explicitRenewedFromCaseId = options.renewedFromCaseIds?.[role] ?? options.renewedFromCaseId ?? null
      let renewedFromCaseId = explicitRenewedFromCaseId
      if (renewedFromCaseId) {
        await validateRenewedFromCase(tx, actorId, renewedFromCaseId, {
          propertyId: tenancy.propertyId,
          agencyId: tenancy.agencyId,
          clientRole: role,
          clientId: targetClientId,
        })
      } else if (tenancy.renewedFromId) {
        renewedFromCaseId = await findPriorCompletedRenewalCaseId(tx, actorId, tenancy.renewedFromId, {
          clientId: targetClientId,
          clientRole: role,
          agencyId: tenancy.agencyId,
          propertyId: tenancy.propertyId,
        })
      }
      const found = await tx.cddCase.create({
        data: {
          agentId: actorId,
          clientId: targetClientId,
          clientRole: role,
          partyRelation,
          renewedFromCaseId,
          tenancyId: tenancy.id,
          propertyId: tenancy.propertyId,
          agencyId: tenancy.agencyId,
        },
      })
      await tx.cddEvent.create({
        data: {
          caseId: found.id,
          actorId,
          kind: 'STARTED',
          detail: {
            clientRole: role,
            partyRelation,
            fromTenancy: true,
            ...(renewedFromCaseId ? { renewedFromCaseId } : {}),
          },
        },
      })
      created.push({ role, caseId: found.id, partyRelation })
    }
    return created
  })
  for (const { caseId } of started) await requestParticulars(caseId, actorId)
  return started
}

export type PartyCheck = {
  caseId: string
  status: CddStatus
  partyRelation: CddPartyRelation
  needsCorrection: boolean
  requestedAt: Date | null
  completedAt: Date | null
}

/// Each tenancy's landlord and tenant checks, newest case per party, for the tenancy
/// screens and the check before signing. Only cases this agent may open are counted.
export async function partyChecks(tenancyIds: string[], actorId: string) {
  const cases = await db.cddCase.findMany({
    where: { tenancyId: { in: tenancyIds }, ...cddCaseScope(actorId) },
    orderBy: { createdAt: 'desc' },
    include: {
      tenancy: { select: { landlordId: true, tenantId: true } },
      particulars: true,
      beneficialOwners: { where: { archivedAt: null }, orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] },
      events: { where: { kind: 'REQUEST_SENT' }, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
    },
  })
  const checks = new Map<string, { landlord: PartyCheck | null; tenant: PartyCheck | null }>(
    tenancyIds.map((id) => [id, { landlord: null, tenant: null }]),
  )
  for (const found of cases) {
    const entry = checks.get(found.tenancyId!)!
    const expectedClientId =
      found.clientRole === 'LANDLORD' ? found.tenancy?.landlordId : found.tenancy?.tenantId
    if (expectedClientId && found.clientId !== expectedClientId) continue
    const key = found.clientRole === 'LANDLORD' ? 'landlord' : 'tenant'
    if (entry[key]) continue
    const activeBos = found.particulars?.kind === 'ENTITY' ? found.beneficialOwners : []
    entry[key] = {
      caseId: found.id,
      status: found.status,
      partyRelation: found.partyRelation,
      needsCorrection: Boolean(found.particulars && found.status !== 'COMPLETE' && storedParticularsProblem(found.particulars, activeBos)),
      requestedAt: found.events[0]?.createdAt ?? null,
      completedAt: found.completedAt,
    }
  }
  return checks
}

export type IndividualParticularsSubmission = IndividualParticulars & {
  kind?: 'INDIVIDUAL'
}

export type EntityParticularsSubmission = EntityParticulars & {
  kind: 'COMPANY' | 'ENTITY'
}

export type Particulars = IndividualParticularsSubmission | EntityParticularsSubmission

function isEntityParticulars(input: Particulars): input is EntityParticularsSubmission {
  return input.kind === 'COMPANY' || input.kind === 'ENTITY'
}

function sanitizeOnBehalfOfDetails(details: OnBehalfOfDetails | null | undefined): Prisma.InputJsonValue | undefined {
  if (!details) return undefined
  const regRaw = details.registrationNumber?.trim() || null
  const regNormalized = regRaw ? normalizeIdNumber(regRaw) : ''
  const regSealed = regNormalized.length >= 4 ? encryptIdNumber(regRaw!) : null
  const regSource = regRaw || details.registrationNumberLast4?.trim() || null
  const registrationNumberLast4 = regSealed?.last4 ?? (regSource ? normalizeIdNumber(regSource).slice(-4) : null)
  const registrationNumberMasked = registrationNumberLast4 ? maskIdNumber(registrationNumberLast4) : null

  const idRaw = details.idNumber?.trim() || null
  const idNormalized = idRaw ? normalizeIdNumber(idRaw) : ''
  const idSealed = idNormalized.length >= 4 ? encryptIdNumber(idRaw!) : null
  const idNumberLast4 =
    idSealed?.last4 ?? (details.idNumberLast4 ? normalizeIdNumber(details.idNumberLast4).slice(-4) : null)

  return {
    authorised: Boolean(details.authorised),
    name: details.name?.trim() || null,
    idType: details.idType ?? null,
    ...(idSealed ? { idNumberEncrypted: idSealed.encrypted } : {}),
    idNumberLast4,
    nationality: details.nationality?.trim() || null,
    dateOfBirth: details.dateOfBirth?.trim() || null,
    address: details.address?.trim() || null,
    occupation: details.occupation?.trim() || null,
    entityName: details.entityName?.trim() || null,
    ...(regSealed ? { registrationNumberEncrypted: regSealed.encrypted } : {}),
    registrationNumberLast4,
    registrationNumberMasked,
    notes: details.notes?.trim() || null,
  }
}

function sanitizeEntityDetails(
  entity: EntityDetails,
  registrationLast4: string,
  boExtras: Array<{ legalName: string; address: string | null; occupation: string | null }>,
): Prisma.InputJsonValue {
  return {
    entityName: entity.entityName.trim(),
    registrationNumberMasked: maskIdNumber(registrationLast4),
    registeredAddress: entity.registeredAddress.trim(),
    principalBusinessAddress: entity.principalBusinessAddress?.trim() || null,
    telephone: entity.telephone?.trim() || null,
    email: entity.email?.trim() || null,
    incorporationDate: entity.incorporationDate,
    countryOfIncorporation: entity.countryOfIncorporation,
    businessActivity: entity.businessActivity.trim(),
    entityType: entity.entityType,
    entityTypeOther: entity.entityType === 'OTHERS' ? entity.entityTypeOther?.trim() || null : null,
    representativeAuthorised: Boolean(entity.representativeAuthorised),
    representativeName: entity.representativeName?.trim() || null,
    seniorManagementAreBeneficialOwners: Boolean(entity.seniorManagementAreBeneficialOwners),
    seniorManagement: entity.seniorManagement.map((sm) => {
      const idRaw = sm.idNumber?.trim() || null
      const idNormalized = idRaw ? normalizeIdNumber(idRaw) : ''
      const idSealed = idNormalized.length >= 4 ? encryptIdNumber(idRaw!) : null
      const last4 =
        idSealed?.last4 ??
        (idRaw
          ? idNormalized.slice(-4)
          : sm.idNumberLast4?.trim()
            ? normalizeIdNumber(sm.idNumberLast4).slice(-4)
            : null)
      return {
        designation: sm.designation.trim(),
        fullName: sm.fullName.trim(),
        idType: sm.idType ?? null,
        ...(idSealed ? { idNumberEncrypted: idSealed.encrypted } : {}),
        idNumberMasked: last4 ? maskIdNumber(last4) : null,
        nationality: sm.nationality,
      }
    }),
    beneficialOwnerExtras: boExtras,
  }
}

/// Strips server-only encrypted ID ciphertexts before returning JSON in API responses.
function publicOnBehalfOfDetails(raw: Prisma.JsonValue | null): Prisma.JsonValue | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const copy = { ...(raw as Record<string, unknown>) }
  delete copy.idNumberEncrypted
  delete copy.registrationNumberEncrypted
  return copy as Prisma.JsonValue
}

function publicEntityDetails(raw: Prisma.JsonValue | null): Prisma.JsonValue | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const copy = { ...(raw as Record<string, unknown>) }
  if (Array.isArray(copy.seniorManagement)) {
    copy.seniorManagement = copy.seniorManagement.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return item
      const smCopy = { ...(item as Record<string, unknown>) }
      delete smCopy.idNumberEncrypted
      return smCopy
    })
  }
  return copy as Prisma.JsonValue
}

type PreparedBeneficialOwner = {
  legalName: string
  idType: CddIdType
  idNumberEncrypted: string
  idNumberLast4: string
  nationality: string
  dateOfBirth: Date
  ownershipPercent: number | null
  pepDeclared: boolean
  ordinal: number
  address: string | null
  occupation: string | null
}

function checkedParticulars(input: Particulars): {
  particulars: {
    kind: 'INDIVIDUAL' | 'ENTITY'
    legalName: string
    idType: CddIdType
    idNumberEncrypted: string
    idNumberLast4: string
    nationality: string
    dateOfBirth: Date | null
    address: string
    occupation: string | null
    actingCapacity: CddActingCapacity
    onBehalfOfDetails?: Prisma.InputJsonValue
    entityDetails?: Prisma.InputJsonValue
    clientSignatureDataUrl: string | null
    pepDeclared: boolean
    pepDetails: string | null
  }
  beneficialOwners: PreparedBeneficialOwner[]
} {
  if (isEntityParticulars(input)) {
    const problem = entityParticularsProblem(input)
    if (problem) throw new CddInputError(problem.message)
    const entity = input.entityDetails
    const { encrypted, last4 } = encryptIdNumber(entity.registrationNumber)
    const beneficialOwners: PreparedBeneficialOwner[] = input.beneficialOwners.map((bo, index) => {
      const boEnc = encryptIdNumber(bo.idNumber)
      return {
        legalName: bo.legalName.trim(),
        idType: bo.idType,
        idNumberEncrypted: boEnc.encrypted,
        idNumberLast4: boEnc.last4,
        nationality: bo.nationality,
        dateOfBirth: new Date(`${bo.dateOfBirth}T00:00:00Z`),
        ownershipPercent: bo.ownershipPercent ?? null,
        pepDeclared: Boolean(bo.pepDeclared),
        ordinal: index,
        address: bo.address?.trim() || null,
        occupation: bo.occupation?.trim() || null,
      }
    })
    const boExtras = input.beneficialOwners.map((bo) => ({
      legalName: bo.legalName.trim(),
      address: bo.address?.trim() || null,
      occupation: bo.occupation?.trim() || null,
    }))
    const pepDeclared = Boolean(input.pepDeclared || beneficialOwners.some((bo) => bo.pepDeclared))
    return {
      particulars: {
        kind: 'ENTITY',
        legalName: entity.entityName.trim(),
        idType: 'COMPANY_REGISTRATION',
        idNumberEncrypted: encrypted,
        idNumberLast4: last4,
        nationality: entity.countryOfIncorporation,
        dateOfBirth: null,
        address: entity.registeredAddress.trim(),
        occupation: entity.businessActivity.trim(),
        actingCapacity: input.actingCapacity ?? 'SELF',
        onBehalfOfDetails: sanitizeOnBehalfOfDetails(input.onBehalfOfDetails),
        entityDetails: sanitizeEntityDetails(entity, last4, boExtras),
        clientSignatureDataUrl: input.clientSignatureDataUrl?.trim() || null,
        pepDeclared,
        pepDetails: pepDeclared ? input.pepDetails?.trim() || null : null,
      },
      beneficialOwners,
    }
  }

  const problem = particularsProblem(input)
  if (problem) throw new CddInputError(problem.message)
  const legalName = input.legalName.trim()
  const nationality = input.nationality
  const address = input.address.trim()
  const dateOfBirth = new Date(`${input.dateOfBirth}T00:00:00Z`)
  const { encrypted, last4 } = encryptIdNumber(input.idNumber)
  return {
    particulars: {
      kind: 'INDIVIDUAL',
      legalName,
      idType: input.idType,
      idNumberEncrypted: encrypted,
      idNumberLast4: last4,
      nationality,
      dateOfBirth,
      address,
      occupation: input.occupation?.trim() || null,
      actingCapacity: input.actingCapacity ?? 'SELF',
      onBehalfOfDetails: sanitizeOnBehalfOfDetails(input.onBehalfOfDetails),
      clientSignatureDataUrl: input.clientSignatureDataUrl?.trim() || null,
      pepDeclared: input.pepDeclared,
      pepDetails: input.pepDeclared ? input.pepDetails!.trim() : null,
    },
    beneficialOwners: [],
  }
}

/// Where the client fills in their particulars, signed in as themselves (`/cdd/[caseId]`).
/// The email only fills in the login form; the link is not a credential.
export function particularsPath(caseId: string, email?: string | null) {
  return email ? `/cdd/${caseId}?${new URLSearchParams({ email })}` : `/cdd/${caseId}`
}

/// Asks the client for their particulars by email, in-app and push, and returns the link
/// for the agent to send on WhatsApp as well. At most once every ten minutes per case.
export async function requestParticulars(caseId: string, agentId: string, options: { reminder?: boolean; now?: Date } = {}) {
  requireClientChecksEnabled()
  return db.$transaction(async (tx) => {
    await lockCddCaseInOrder(tx, caseId)
    const found = await caseInScope(caseId, agentId, tx)
    if (found.status !== 'WAITING_FOR_CLIENT') throw new CddStateError('The client has already sent their particulars')
    const [client, agent] = await Promise.all([
      tx.stakeholder.findUniqueOrThrow({ where: { id: found.clientId }, select: { email: true } }),
      tx.stakeholder.findUniqueOrThrow({ where: { id: found.agentId }, select: { name: true } }),
    ])
    const path = particularsPath(caseId, client.email)
    const recent = await tx.cddEvent.findFirst({
      where: { caseId, kind: 'REQUEST_SENT', createdAt: { gt: new Date((options.now ?? new Date()).getTime() - 10 * 60 * 1000) } },
    })
    if (client.email && !recent) {
      const isUcp = found.partyRelation === 'UNREPRESENTED_COUNTERPARTY'
      await tx.notification.create({
        data: {
          recipientId: found.clientId,
          kind: 'CDD_REQUEST',
          title: `${options.reminder ? 'Reminder: ' : ''}${agent.name} needs your details for your rental`,
          body: isUcp
            ? `${agent.name} is the salesperson facilitating this rental transaction and needs your details as on your ID. Under Singapore CEA rules, salespersons must verify unrepresented counterparties before a deal. It takes about three minutes.`
            : `${agent.name} is your property agent and needs your details as on your ID. Agents in Singapore must confirm who their clients are before a deal, under CEA rules. It takes about three minutes.`,
          href: particularsPath(caseId),
          dedupeKey: `cdd-request:${caseId}:${Date.now()}`,
        },
      })
      await tx.cddEvent.create({
        data: { caseId, actorId: options.reminder ? null : agentId, kind: 'REQUEST_SENT', detail: options.reminder ? { reminder: true } : undefined },
      })
    }
    return { path, emailed: Boolean(client.email && !recent) }
  })
}

/// Whether a queued request still wants an answer; once the particulars are in, it is not sent.
export async function particularsStillWanted(caseId: string) {
  return (await db.cddCase.count({ where: { id: caseId, status: 'WAITING_FOR_CLIENT', particulars: null } })) > 0
}

/// Stored particulars measured against today's rules. Rules only tighten, so particulars
/// accepted under an older rule can fail a newer one; the case then needs them corrected
/// before any review step (`openCase` in review.ts) and says so to the agent.
export function storedParticularsProblem(p: CddParticulars, activeBos?: CddBeneficialOwner[]) {
  const onBehalfOfDetails =
    p.onBehalfOfDetails && typeof p.onBehalfOfDetails === 'object' && !Array.isArray(p.onBehalfOfDetails)
      ? (p.onBehalfOfDetails as OnBehalfOfDetails)
      : null
  if (p.kind === 'ENTITY') {
    const rawEntity =
      p.entityDetails && typeof p.entityDetails === 'object' && !Array.isArray(p.entityDetails)
        ? (p.entityDetails as Record<string, unknown>)
        : null
    if (!rawEntity) return null
    const rawSeniorMgmt = Array.isArray(rawEntity.seniorManagement) ? rawEntity.seniorManagement : []
    const entityDetails: EntityDetails = {
      entityName: typeof rawEntity.entityName === 'string' ? rawEntity.entityName : p.legalName,
      registrationNumber: decryptIdNumber(p.idNumberEncrypted),
      registeredAddress: typeof rawEntity.registeredAddress === 'string' ? rawEntity.registeredAddress : p.address,
      principalBusinessAddress:
        typeof rawEntity.principalBusinessAddress === 'string' ? rawEntity.principalBusinessAddress : null,
      telephone: typeof rawEntity.telephone === 'string' ? rawEntity.telephone : null,
      email: typeof rawEntity.email === 'string' ? rawEntity.email : null,
      incorporationDate: typeof rawEntity.incorporationDate === 'string' ? rawEntity.incorporationDate : '',
      countryOfIncorporation:
        typeof rawEntity.countryOfIncorporation === 'string' ? rawEntity.countryOfIncorporation : p.nationality,
      businessActivity: typeof rawEntity.businessActivity === 'string' ? rawEntity.businessActivity : (p.occupation ?? ''),
      entityType: rawEntity.entityType as EntityDetails['entityType'],
      entityTypeOther: typeof rawEntity.entityTypeOther === 'string' ? rawEntity.entityTypeOther : null,
      representativeAuthorised: Boolean(rawEntity.representativeAuthorised),
      representativeName: typeof rawEntity.representativeName === 'string' ? rawEntity.representativeName : null,
      seniorManagementAreBeneficialOwners: Boolean(rawEntity.seniorManagementAreBeneficialOwners),
      seniorManagement: rawSeniorMgmt.map((item) => {
        const sm = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
        return {
          designation: typeof sm.designation === 'string' ? sm.designation : '',
          fullName: typeof sm.fullName === 'string' ? sm.fullName : '',
          idType: (sm.idType as 'NRIC' | 'FIN' | 'PASSPORT' | null | undefined) ?? null,
          nationality: typeof sm.nationality === 'string' ? sm.nationality : '',
        }
      }),
    }
    const boList = (activeBos ?? []).map((bo) => ({
      legalName: bo.legalName,
      idType: bo.idType as 'NRIC' | 'FIN' | 'PASSPORT',
      idNumber: decryptIdNumber(bo.idNumberEncrypted),
      nationality: bo.nationality,
      dateOfBirth: bo.dateOfBirth?.toISOString().slice(0, 10) ?? '',
      address: bo.address ?? null,
      occupation: bo.occupation ?? null,
      ownershipPercent: bo.ownershipPercent !== null ? Number(bo.ownershipPercent) : null,
      pepDeclared: bo.pepDeclared,
    }))
    return entityParticularsProblem({
      entityDetails,
      beneficialOwners: boList,
      actingCapacity: p.actingCapacity,
      onBehalfOfDetails,
      clientSignatureDataUrl: p.clientSignatureDataUrl,
      pepDeclared: p.pepDeclared,
      pepDetails: p.pepDetails,
    }, p.submittedAt)
  }
  return particularsProblem({
    legalName: p.legalName,
    idType: p.idType,
    idNumber: decryptIdNumber(p.idNumberEncrypted),
    nationality: p.nationality,
    dateOfBirth: p.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    address: p.address,
    occupation: p.occupation,
    actingCapacity: p.actingCapacity,
    onBehalfOfDetails,
    clientSignatureDataUrl: p.clientSignatureDataUrl,
    pepDeclared: p.pepDeclared,
    pepDetails: p.pepDetails,
  }, p.submittedAt)
}

/// Current beneficial owners for the active submission (ignores archived historical BOs retained for FK audit).
export async function currentBeneficialOwners(
  caseId: string,
  particularsKind: StakeholderKind,
  client: Prisma.TransactionClient = db,
) {
  if (particularsKind !== 'ENTITY') return []
  return client.cddBeneficialOwner.findMany({
    where: { caseId, archivedAt: null },
    orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
}

/// The client's own submission, signed in as themselves: refused for anyone else, and once
/// submitted. They learn only that it was received.
export async function submitOwnParticulars(caseId: string, clientId: string, input: Particulars) {
  const { particulars, beneficialOwners } = checkedParticulars(input)
  const submittedAt = new Date()
  await db.$transaction(async (tx) => {
    await lockCddCaseInOrder(tx, caseId)
    const found = await tx.cddCase.findFirst({
      where: {
        id: caseId,
        clientId,
        status: 'WAITING_FOR_CLIENT',
        particulars: null,
        AND: [
          { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
          { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
        ],
      },
    })
    if (!found) throw new Error(NOT_FOUND)
    const nextSeq = (found.submissionSeq ?? 0) + 1
    await tx.cddParticulars.create({
      data: { ...particulars, caseId, submittedById: clientId, submittedInPerson: false, submittedAt },
    })
    if (beneficialOwners.length > 0) {
      await tx.cddBeneficialOwner.createMany({
        data: beneficialOwners.map((bo) => ({ ...bo, caseId, submissionSeq: nextSeq, createdAt: submittedAt })),
      })
    }
    await tx.cddCase.update({ where: { id: caseId }, data: { status: 'NEEDS_REVIEW', submissionSeq: nextSeq } })
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: clientId,
        kind: 'PARTICULARS_SUBMITTED',
        detail: { inPerson: false, kind: particulars.kind, beneficialOwners: beneficialOwners.length },
      },
    })
  })
  await screenAfterSubmission(caseId)
  return { submitted: true as const }
}

/// The agent filling the particulars in with the client present, having seen the ID.
export async function submitParticularsInPerson(caseId: string, agentId: string, input: Particulars) {
  const { particulars, beneficialOwners } = checkedParticulars(input)
  const submittedAt = new Date()
  await db.$transaction(async (tx) => {
    await lockCddCaseInOrder(tx, caseId)
    const found = await caseInScope(caseId, agentId, tx)
    if (found.status !== 'WAITING_FOR_CLIENT') throw new CddStateError('Particulars are already in')
    const nextSeq = (found.submissionSeq ?? 0) + 1
    await tx.cddParticulars.create({
      data: {
        ...particulars,
        caseId,
        submittedById: agentId,
        submittedInPerson: true,
        idSightedById: agentId,
        idSightedAt: submittedAt,
        submittedAt,
      },
    })
    if (beneficialOwners.length > 0) {
      await tx.cddBeneficialOwner.createMany({
        data: beneficialOwners.map((bo) => ({ ...bo, caseId, submissionSeq: nextSeq, createdAt: submittedAt })),
      })
    }
    await tx.cddCase.update({ where: { id: caseId }, data: { status: 'NEEDS_REVIEW', submissionSeq: nextSeq } })
    await tx.cddEvent.create({
      data: {
        caseId,
        actorId: agentId,
        kind: 'PARTICULARS_SUBMITTED',
        detail: { inPerson: true, kind: particulars.kind, beneficialOwners: beneficialOwners.length },
      },
    })
  })
  await screenAfterSubmission(caseId)
}

/// A submission always stands; the case is the agent's from that moment. If screening
/// cannot run (a list not loaded, the database busy), the case records it, error tracking
/// alerts, and the agent's view offers the retry. The client never sees the difference.
async function screenAfterSubmission(caseId: string) {
  try {
    await screenCase(caseId)
  } catch (error) {
    if (error instanceof CddStateError) return
    await db.cddEvent.create({ data: { caseId, kind: 'SCREENING_FAILED' } })
    await recordServerError(error, { context: 'cdd-screening', path: `/cdd/${caseId}`, userAgent: null })
  }
}

/// Screens the client (and every beneficial owner for entities) against every list in force.
/// Run on submission, by the agent's retry, and again at renewal; each run records the exact
/// list versions it used.
export async function screenCase(caseId: string, options: { skipCache?: boolean } = {}) {
  const particulars = await db.cddParticulars.findUniqueOrThrow({
    where: { caseId },
    include: { case: { select: { renewedFromCaseId: true } } },
  })
  const skipCache = options.skipCache ?? (particulars.case.renewedFromCaseId !== null)
  const expectedSubmittedAt = particulars.submittedAt.getTime()
  const beneficialOwners = await currentBeneficialOwners(caseId, particulars.kind, db)
  const { entries, versions } = await currentSanctionsLists()

  // Primary subject screening.
  const primaryBirthYear = particulars.dateOfBirth?.getUTCFullYear() ?? null
  let primaryProvider: string
  let primaryVersions: Prisma.InputJsonValue
  let primaryCandidates: ReturnType<typeof screen>

  if (particulars.kind === 'INDIVIDUAL') {
    const pep = await pepEntries(particulars.legalName, particulars.dateOfBirth, undefined, {
      skipCache,
    })
    primaryCandidates = screen(
      { kind: 'INDIVIDUAL', name: particulars.legalName, birthYear: primaryBirthYear },
      [...entries, ...pep.entries],
    )
    primaryProvider = 'kivilo-lists+dilisense'
    primaryVersions = [...versions, pep.version] as unknown as Prisma.InputJsonValue
  } else {
    primaryCandidates = screen(
      { kind: 'ENTITY', name: particulars.legalName, birthYear: null },
      entries,
    )
    primaryProvider = 'kivilo-lists'
    primaryVersions = versions as unknown as Prisma.InputJsonValue
  }

  // Beneficial owner screening (UN + SG TSOFA + 24h-cached Dilisense PEP for every BO).
  const boResults: Array<{
    beneficialOwnerId: string
    subjectName: string
    subjectBirthYear: number | null
    listVersions: Prisma.InputJsonValue
    candidates: ReturnType<typeof screen>
  }> = []
  for (const bo of beneficialOwners) {
    const boBirthYear = bo.dateOfBirth?.getUTCFullYear() ?? null
    const boPep = await pepEntries(bo.legalName, bo.dateOfBirth, undefined, {
      skipCache,
    })
    const boCandidates = screen(
      { kind: 'INDIVIDUAL', name: bo.legalName, birthYear: boBirthYear },
      [...entries, ...boPep.entries],
    )
    boResults.push({
      beneficialOwnerId: bo.id,
      subjectName: bo.legalName,
      subjectBirthYear: boBirthYear,
      listVersions: [...versions, boPep.version] as unknown as Prisma.InputJsonValue,
      candidates: boCandidates,
    })
  }

  await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: CddStatus }[]>`
      SELECT "status" FROM "CddCase" WHERE "id" = ${caseId} FOR UPDATE
    `
    if (locked.length !== 1) throw new Error(NOT_FOUND)
    if (locked[0].status !== 'NEEDS_REVIEW') {
      throw new CddStateError('Case state changed during screening')
    }
    const currentParticulars = await tx.cddParticulars.findUnique({
      where: { caseId },
      select: { submittedAt: true },
    })
    if (!currentParticulars || currentParticulars.submittedAt.getTime() !== expectedSubmittedAt) {
      throw new CddStateError('Client particulars changed during screening')
    }

    const createCandidates = async (runId: string, candidates: ReturnType<typeof screen>) => {
      if (!candidates.length) return
      await tx.screeningCandidate.createMany({
        data: candidates.map((candidate) => ({
          runId,
          source: candidate.entry.list,
          reference: candidate.entry.reference,
          matchedName: candidate.matchedName,
          score: candidate.score,
          details: {
            names: candidate.entry.names.map((listed) => listed.name),
            birthYears: candidate.entry.birthYears,
            nationalities: candidate.entry.nationalities,
            birthYearAgrees: candidate.birthYearAgrees,
            ...('positions' in candidate.entry && {
              pepType: (candidate.entry as PepEntry).pepType,
              positions: (candidate.entry as PepEntry).positions,
            }),
          },
        })),
      })
    }

    const ranAt = new Date(Math.max(Date.now(), expectedSubmittedAt))
    const run = await tx.screeningRun.create({
      data: {
        caseId,
        beneficialOwnerId: null,
        subjectName: particulars.legalName,
        subjectBirthYear: primaryBirthYear,
        provider: primaryProvider,
        listVersions: primaryVersions,
        ranAt,
      },
    })
    await createCandidates(run.id, primaryCandidates)

    let totalCandidates = primaryCandidates.length
    for (const boRun of boResults) {
      const createdBoRun = await tx.screeningRun.create({
        data: {
          caseId,
          beneficialOwnerId: boRun.beneficialOwnerId,
          subjectName: boRun.subjectName,
          subjectBirthYear: boRun.subjectBirthYear,
          provider: 'kivilo-lists+dilisense',
          listVersions: boRun.listVersions,
          ranAt,
        },
      })
      await createCandidates(createdBoRun.id, boRun.candidates)
      totalCandidates += boRun.candidates.length
    }

    if (totalCandidates > 0) {
      const existingRisk = await tx.cddRiskAssessment.findUnique({ where: { caseId } })
      const existingEnhanced =
        existingRisk?.enhancedDetails && typeof existingRisk.enhancedDetails === 'object' && !Array.isArray(existingRisk.enhancedDetails)
          ? (existingRisk.enhancedDetails as Record<string, unknown>)
          : null
      const existingOngoing =
        existingRisk?.ongoingReview && typeof existingRisk.ongoingReview === 'object' && !Array.isArray(existingRisk.ongoingReview)
          ? (existingRisk.ongoingReview as Record<string, unknown>)
          : null
      if (
        existingRisk &&
        (existingRisk.approvedById ||
          existingRisk.approvedAt ||
          existingEnhanced?.approval ||
          existingOngoing?.eaReview)
      ) {
        const nextRevision = existingRisk.assessmentRevision + 1
        const clearedEnhanced = existingEnhanced
          ? (Object.fromEntries(
              Object.entries(existingEnhanced).filter(([key]) => key !== 'approval'),
            ) as unknown as Prisma.InputJsonValue)
          : undefined
        const clearedOngoing = existingOngoing
          ? ({ ...existingOngoing, eaReview: null } as unknown as Prisma.InputJsonValue)
          : undefined
        await tx.cddRiskAssessment.update({
          where: { caseId },
          data: {
            approvedById: null,
            approvedAt: null,
            assessmentRevision: nextRevision,
            ...(clearedEnhanced !== undefined ? { enhancedDetails: clearedEnhanced } : {}),
            ...(clearedOngoing !== undefined ? { ongoingReview: clearedOngoing } : {}),
          },
        })
        await tx.cddEvent.create({
          data: {
            caseId,
            kind: 'RISK_APPROVAL_RESET',
            detail: {
              reason: 'RESCREEN_NEW_MATCHES',
              candidates: totalCandidates,
              previousRevision: existingRisk.assessmentRevision,
              newRevision: nextRevision,
            },
          },
        })
      }
    }

    await tx.cddEvent.create({
      data: {
        caseId,
        kind: 'SCREENED',
        detail: {
          runId: run.id,
          candidates: totalCandidates,
          beneficialOwnersScreened: boResults.length,
        },
      },
    })
  })
}

/// The agent's retry after a failed screening, or a fresh check before renewal.
export async function rescreen(caseId: string, agentId: string) {
  const found = await caseInScope(caseId, agentId)
  if (found.status === 'WAITING_FOR_CLIENT') throw new CddStateError('The client has not sent their particulars yet')
  if (found.status === 'COMPLETE') throw new CddStateError('This due diligence is complete and locked')
  if (found.status === 'ESCALATED') throw new CddStateError('This deal is escalated and cannot continue here')
  const particulars = await db.cddParticulars.findUnique({ where: { caseId } })
  const activeBos = particulars ? await currentBeneficialOwners(caseId, particulars.kind, db) : []
  if (particulars && storedParticularsProblem(particulars, activeBos)) {
    throw new CddStateError('The particulars need correcting first')
  }
  await screenCase(caseId, { skipCache: true })
}

/// The agent's decision on one possible match, with their reason. Final once made. A
/// confirmed match escalates the case: no further dealing, and a report to be filed.
export async function decideCandidate(candidateId: string, agentId: string, decision: ScreeningDecision, reason: string) {
  const why = reason.trim()
  if (!why) throw new CddInputError('Give the reason for this decision')
  await db.$transaction(async (tx) => {
    const candidate = await tx.screeningCandidate.findUnique({
      where: { id: candidateId },
      select: { id: true, source: true, runId: true, run: { select: { caseId: true, beneficialOwnerId: true } } },
    })
    if (!candidate) throw new Error('Match not found')
    const caseId = candidate.run.caseId
    await lockCddCaseInOrder(tx, caseId, 'Match not found')
    const found = await tx.cddCase.findFirst({
      where: { id: caseId, ...cddCaseScope(agentId) },
      select: { id: true, status: true },
    })
    if (!found) throw new Error('Match not found')
    if (found.status !== 'NEEDS_REVIEW') {
      throw new CddStateError(
        found.status === 'COMPLETE'
          ? 'This due diligence is complete and locked'
          : found.status === 'ESCALATED'
            ? 'This deal is escalated and cannot continue here'
            : 'The client has not sent their particulars yet',
      )
    }
    const currentParticulars = await tx.cddParticulars.findUnique({
      where: { caseId },
      select: { kind: true, submittedAt: true },
    })
    if (!currentParticulars) throw new CddStateError('The client has not sent their particulars yet')
    if (candidate.run.beneficialOwnerId) {
      if (currentParticulars.kind !== 'ENTITY') {
        throw new CddStateError('A newer screening run has superseded this match')
      }
      const activeBo = await tx.cddBeneficialOwner.findFirst({
        where: { id: candidate.run.beneficialOwnerId, caseId, archivedAt: null },
        select: { id: true },
      })
      if (!activeBo) throw new CddStateError('A newer screening run has superseded this match')
    }
    const latestForSubject = await tx.screeningRun.findFirst({
      where: {
        caseId,
        beneficialOwnerId: candidate.run.beneficialOwnerId,
        ranAt: { gte: currentParticulars.submittedAt },
      },
      orderBy: { ranAt: 'desc' },
      select: { id: true },
    })
    if (latestForSubject?.id !== candidate.runId) {
      throw new CddStateError('A newer screening run has superseded this match')
    }
    const updated = await tx.screeningCandidate.updateMany({
      where: { id: candidate.id, decision: null },
      data: { decision, reason: why, decidedById: agentId, decidedAt: new Date() },
    })
    if (updated.count !== 1) throw new Error('Match not found')
    await tx.cddEvent.create({ data: { caseId, actorId: agentId, kind: 'MATCH_DECIDED', detail: { candidateId, decision } } })
    // A confirmed sanctions match stops the deal. A confirmed politically exposed person does
    // not: they are a higher-risk client, which the risk assessment then has to record.
    if (decision === 'CONFIRMED_MATCH' && candidate.source !== 'PEP') {
      await tx.cddCase.update({ where: { id: caseId }, data: { status: 'ESCALATED' } })
      await tx.cddEvent.create({ data: { caseId, actorId: agentId, kind: 'ESCALATED' } })
    }
  })
}

const ATTENTION: Record<string, number> = { ESCALATED: 0, NEEDS_REVIEW: 1, WAITING_FOR_CLIENT: 2, COMPLETE: 3 }

function countOpenMatchesAcrossSubjects(
  runs: Array<{ beneficialOwnerId: string | null; candidates: Array<{ id: string }> }>,
) {
  const seen = new Set<string>()
  let count = 0
  for (const run of runs) {
    const key = run.beneficialOwnerId ?? '__PRIMARY__'
    if (seen.has(key)) continue
    seen.add(key)
    count += run.candidates.length
  }
  return count
}

/// The agent's cases, those needing them first: escalated, then needing review, then
/// waiting for the client, then complete; newest first within each.
export async function casesForAgent(agentId: string) {
  const cases = await db.cddCase.findMany({
    where: cddCaseScope(agentId),
    orderBy: { updatedAt: 'desc' },
    take: 200,
    select: {
      id: true,
      status: true,
      clientRole: true,
      partyRelation: true,
      renewedFromCaseId: true,
      createdAt: true,
      updatedAt: true,
      client: { select: { name: true } },
      particulars: true,
      beneficialOwners: { where: { archivedAt: null }, orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] },
      riskAssessment: { select: { level: true, approvedById: true, approvedAt: true } },
      property: { select: { type: true } },
      tenancy: { select: { id: true, property: { select: { line1: true, unit: true, type: true } } } },
      screeningRuns: {
        orderBy: { ranAt: 'desc' },
        select: {
          beneficialOwnerId: true,
          ranAt: true,
          candidates: { where: { decision: null }, select: { id: true } },
        },
      },
    },
  })
  return cases
    .map((found) => {
      const activeBos = found.particulars?.kind === 'ENTITY' ? found.beneficialOwners : []
      const activeBoIds = new Set(activeBos.map((bo) => bo.id))
      const currentRuns = found.particulars
        ? found.screeningRuns.filter(
            (run) =>
              run.ranAt >= found.particulars!.submittedAt &&
              (run.beneficialOwnerId === null || activeBoIds.has(run.beneficialOwnerId)),
          )
        : []
      const primaryScreened = currentRuns.some((run) => run.beneficialOwnerId === null)
      const allBosScreened = activeBos.every((bo) => currentRuns.some((run) => run.beneficialOwnerId === bo.id))
      return {
        id: found.id,
        status: found.status,
        clientRole: found.clientRole,
        partyRelation: found.partyRelation,
        renewedFromCaseId: found.renewedFromCaseId,
        isHdbExemptHint: (found.tenancy?.property.type ?? found.property?.type) === 'HDB',
        clientName: found.particulars?.legalName ?? found.client.name,
        property: found.tenancy ? [found.tenancy.property.unit, found.tenancy.property.line1].filter(Boolean).join(', ') : null,
        tenancyId: found.tenancy?.id ?? null,
        openMatches: countOpenMatchesAcrossSubjects(currentRuns),
        screened: Boolean(found.particulars) && primaryScreened && allBosScreened,
        particularsIn: found.particulars !== null,
        needsCorrection: Boolean(found.particulars && found.status !== 'COMPLETE' && storedParticularsProblem(found.particulars, activeBos)),
        idSighted: Boolean(found.particulars?.idSightedAt),
        riskAssessed: found.riskAssessment !== null,
        approvedAt: found.riskAssessment?.approvedAt ?? null,
        createdAt: found.createdAt,
        updatedAt: found.updatedAt,
      }
    })
    .sort((a, b) => ATTENTION[a.status] - ATTENTION[b.status])
}

/// Everything the agent sees. The identity number appears only masked; nothing here ever
/// decrypts it.
export async function caseForAgent(caseId: string, agentId: string) {
  await caseInScope(caseId, agentId)
  const found = await db.cddCase.findUniqueOrThrow({
    where: { id: caseId },
    include: {
      client: { select: { id: true, name: true, email: true } },
      property: { select: { type: true } },
      tenancy: { select: { agencyId: true, agentId: true, property: { select: { type: true } } } },
      particulars: true,
      beneficialOwners: { where: { archivedAt: null }, orderBy: [{ ordinal: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] },
      riskAssessment: true,
      events: { where: { kind: 'REQUEST_SENT' }, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      screeningRuns: { orderBy: { ranAt: 'desc' }, include: { candidates: { orderBy: { score: 'desc' } } } },
    },
  })
  const effectiveAgencyId = found.tenancy?.agencyId ?? found.agencyId ?? null
  const [approver, managerMembership] = await Promise.all([
    found.riskAssessment?.approvedById
      ? db.stakeholder.findUnique({
          where: { id: found.riskAssessment.approvedById },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
    effectiveAgencyId
      ? db.agencyMembership.findFirst({
          where: {
            agencyId: effectiveAgencyId,
            stakeholderId: agentId,
            status: 'ACTIVE',
            role: { in: ['OWNER', 'MANAGER'] },
          },
          select: { id: true },
        })
      : Promise.resolve(null),
  ])
  const isSoleProprietor = effectiveAgencyId === null
  const leadAgentId = found.tenancy?.agentId ?? found.agentId
  const canApproveHighRisk = isSoleProprietor ? leadAgentId === agentId : Boolean(managerMembership)
  const { particulars, beneficialOwners, riskAssessment, events, property, tenancy, screeningRuns, ...rest } = found
  const activeBos = particulars && particulars.kind === 'ENTITY' ? beneficialOwners : []
  const legacyExtras =
    particulars?.entityDetails &&
    typeof particulars.entityDetails === 'object' &&
    !Array.isArray(particulars.entityDetails) &&
    Array.isArray((particulars.entityDetails as { beneficialOwnerExtras?: unknown }).beneficialOwnerExtras)
      ? ((particulars.entityDetails as {
          beneficialOwnerExtras: Array<{ legalName?: string; address?: string | null; occupation?: string | null }>
        }).beneficialOwnerExtras)
      : []
  const activeBoIds = new Set(activeBos.map((bo) => bo.id))
  const currentRuns = particulars
    ? screeningRuns.filter(
        (run) =>
          run.ranAt >= particulars.submittedAt &&
          (run.beneficialOwnerId === null || activeBoIds.has(run.beneficialOwnerId)),
      )
    : []
  return {
    ...rest,
    submissionSeq: found.submissionSeq,
    assessmentRevision: riskAssessment?.assessmentRevision ?? null,
    screeningRuns: currentRuns,
    canApproveHighRisk,
    isSoleProprietor,
    reference: caseReference(found.id),
    isHdbExemptHint: (tenancy?.property.type ?? property?.type) === 'HDB',
    /// When the form was last emailed to the client, so the agent knows it went.
    requestedAt: events[0]?.createdAt ?? null,
    /// Set when the stored particulars fail today's rules and must be corrected.
    particularsProblem: particulars && found.status !== 'COMPLETE' ? storedParticularsProblem(particulars, activeBos) : null,
    beneficialOwners: activeBos.map((bo, index) => {
      const indexedExtra = legacyExtras[index]
      const legacy =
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
        ordinal: bo.ordinal,
        legalName: bo.legalName,
        idType: bo.idType,
        idNumber: maskIdNumber(bo.idNumberLast4),
        nationality: bo.nationality,
        dateOfBirth: bo.dateOfBirth?.toISOString().slice(0, 10) ?? null,
        address: bo.address ?? legacy?.address ?? null,
        occupation: bo.occupation ?? legacy?.occupation ?? null,
        ownershipPercent: bo.ownershipPercent !== null ? Number(bo.ownershipPercent) : null,
        pepDeclared: bo.pepDeclared,
      }
    }),
    riskAssessment: riskAssessment && {
      checklistVersion: riskAssessment.checklistVersion,
      answers: riskAssessment.answers,
      redFlags: riskAssessment.redFlags,
      enhancedDetails: riskAssessment.enhancedDetails,
      ongoingReview: riskAssessment.ongoingReview,
      hasResSignature: Boolean(riskAssessment.resSignatureDataUrl),
      level: riskAssessment.level,
      assessmentRevision: riskAssessment.assessmentRevision,
      assessedAt: riskAssessment.assessedAt,
      approvedById: riskAssessment.approvedById,
      approvedBy: approver?.name ?? null,
      approvedAt: riskAssessment.approvedAt,
    },
    /// The questions the app asks, so the checklist changes in one place.
    riskQuestions: RISK_QUESTIONS,
    particulars: particulars && {
      kind: particulars.kind,
      legalName: particulars.legalName,
      idType: particulars.idType,
      idNumber: maskIdNumber(particulars.idNumberLast4),
      nationality: particulars.nationality,
      dateOfBirth: particulars.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      address: particulars.address,
      occupation: particulars.occupation,
      actingCapacity: particulars.actingCapacity,
      onBehalfOfDetails: publicOnBehalfOfDetails(particulars.onBehalfOfDetails),
      entityDetails: publicEntityDetails(particulars.entityDetails),
      hasClientSignature: Boolean(particulars.clientSignatureDataUrl),
      pepDeclared: particulars.pepDeclared,
      pepDetails: particulars.pepDetails,
      submittedInPerson: particulars.submittedInPerson,
      idSighted: particulars.idSightedAt !== null,
      idSightedAt: particulars.idSightedAt,
      submittedAt: particulars.submittedAt,
    },
  }
}

/// Everything the client sees: whether their form is still wanted. Never the case's status,
/// screening or decisions.
export async function caseForClient(caseId: string, clientId: string) {
  const found = await db.cddCase.findFirst({
    where: {
      id: caseId,
      clientId,
      AND: [
        { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
        { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
      ],
    },
    select: {
      id: true,
      clientRole: true,
      particulars: { select: { submittedAt: true } },
      events: { where: { kind: 'PARTICULARS_REJECTED' }, orderBy: { createdAt: 'desc' }, take: 1, select: { detail: true } },
      agent: { select: { name: true, branding: true } },
      agency: { select: { name: true, updatedAt: true, branding: true } },
      property: { select: { line1: true, unit: true } },
    },
  })
  if (!found) throw new Error(NOT_FOUND)
  // The same identity a report carries: the team's name and logo with the agent's own
  // CEA registration, or the agent's personal branding.
  const branding = reportBranding({
    reportAgentFrozen: true,
    reportAgent: found.agent,
    reportAgency: found.agency,
    tenancy: { agent: null, agency: null },
  })
  return {
    id: found.id,
    reference: caseReference(found.id),
    agentName: found.agent.name,
    agencyName: branding?.agencyName ?? null,
    agencyLicence: branding?.agencyLicence ?? null,
    ceaRegistration: branding?.ceaRegistration ?? null,
    logoPath: branding?.logoPath ?? null,
    property: found.property ? [found.property.unit, found.property.line1].filter(Boolean).join(', ') : null,
    clientRole: found.clientRole,
    submitted: found.particulars !== null,
    submittedAt: found.particulars?.submittedAt ?? null,
    /// What the agent asked the client to correct, while the corrected details are awaited.
    /// About their own entry only, never about screening.
    correction: found.particulars ? null : ((found.events[0]?.detail as { reason?: string } | null)?.reason ?? null),
  }
}

/// Reads whether the signed-in visitor is a client or unrepresented counterparty,
/// strictly scoped to their own case, with zero screening or status leakage.
export async function casePartyRelationForClient(caseId: string, clientId: string): Promise<CddPartyRelation> {
  const found = await db.cddCase.findFirst({
    where: {
      id: caseId,
      clientId,
      AND: [
        { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
        { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
      ],
    },
    select: { partyRelation: true },
  })
  return found?.partyRelation ?? 'CLIENT'
}

/// What the client and the agent quote to each other about a case: short, and not the id.
export function caseReference(caseId: string) {
  return `DD-${createHash('sha256').update(caseId).digest('hex').slice(0, 8).toUpperCase()}`
}

/// What needs the agent on Home: cases waiting on them (review, correction, a confirmed
/// match) and cases waiting on clients.
export async function caseCounts(agentId: string) {
  const cases = await casesForAgent(agentId)
  return {
    needsYou: cases.filter((found) => found.status === 'NEEDS_REVIEW' || found.status === 'ESCALATED' || found.needsCorrection).length,
    waiting: cases.filter((found) => found.status === 'WAITING_FOR_CLIENT').length,
  }
}

/// Automatic reminders for clients who have not sent their particulars: one a day after
/// the agent's last request, another two days after that, then none. Only clients the
/// agent has already asked, by email, are reminded.
export const REMINDER_AFTER_HOURS = [24, 48]

export async function sendDueReminders(now = new Date(), limit = 50) {
  if (!clientChecksEnabled() || limit <= 0) return []
  const minElapsedMs = REMINDER_AFTER_HOURS[0] * 60 * 60 * 1000
  const batchSize = Math.max(limit * 2, 100)
  const dueCases: Array<{
    id: string
    agentId: string
    tenancy: { agentId: string | null } | null
    agency: { members: Array<{ stakeholderId: string }> } | null
  }> = []
  let cursorId: string | undefined
  while (dueCases.length < limit) {
    const waiting = await db.cddCase.findMany({
      where: {
        status: 'WAITING_FOR_CLIENT',
        particulars: null,
        client: { email: { not: null } },
        AND: [
          { OR: [{ propertyId: null }, { property: { trashedAt: null } }] },
          { OR: [{ tenancyId: null }, { tenancy: { property: { trashedAt: null } } }] },
        ],
        events: { some: { kind: 'REQUEST_SENT', createdAt: { lte: new Date(now.getTime() - minElapsedMs) } } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: batchSize,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      select: {
        id: true,
        agentId: true,
        agencyId: true,
        tenancy: { select: { agentId: true } },
        agency: {
          select: {
            members: {
              where: { status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } },
              take: 1,
              select: { stakeholderId: true },
            },
          },
        },
        events: {
          where: { kind: { in: ['REQUEST_SENT', 'PARTICULARS_REJECTED'] } },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { kind: true, createdAt: true, detail: true },
        },
      },
    })
    if (waiting.length === 0) break
    cursorId = waiting[waiting.length - 1].id
    for (const found of waiting) {
      // Reminders count from the latest request; a correction starts the count again.
      const since = found.events.findIndex((event) => event.kind === 'PARTICULARS_REJECTED')
      const requests = (since < 0 ? found.events : found.events.slice(0, since)).filter((event) => event.kind === 'REQUEST_SENT')
      if (requests.length === 0) continue
      const reminders = requests.filter((event) => (event.detail as { reminder?: boolean } | null)?.reminder).length
      if (reminders >= REMINDER_AFTER_HOURS.length) continue
      const due = requests[0].createdAt.getTime() + REMINDER_AFTER_HOURS[reminders] * 60 * 60 * 1000
      if (now.getTime() >= due) {
        dueCases.push(found)
        if (dueCases.length >= limit) break
      }
    }
    if (waiting.length < batchSize) break
  }
  const sent: string[] = []
  const concurrency = 4
  let nextIndex = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, dueCases.length) }, async () => {
      while (true) {
        const index = nextIndex++
        if (index >= dueCases.length) break
        const found = dueCases[index]
        const actorId = found.tenancy?.agentId ?? found.agency?.members[0]?.stakeholderId ?? found.agentId
        try {
          const { emailed } = await requestParticulars(found.id, actorId, { reminder: true, now })
          if (emailed) sent.push(found.id)
        } catch (error) {
          if (error instanceof Error && (error.message === NOT_FOUND || error instanceof CddStateError)) {
            continue
          }
          throw error
        }
      }
    }),
  )
  return sent
}
