import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { en } from '@/lib/i18n/en'
import { inRecipientLanguage, type Messages } from '@/lib/i18n'
import { db } from '@/lib/db'
import { annotationInputSchema, toAnnotations, type AnnotationInput } from '@/lib/annotations'
import { actsAsAgent, authorizeTenancy, tenancyScope, notificationScope, type TenancyRole } from '@/lib/auth'
import { captureExists, captureInfo, copyCapture, createDownloadUrl, createUploadUrl, downloadCapturePrefix, removeCaptures } from '@/lib/storage'
import { posterUrls } from '@/lib/poster-urls'
import { activeNotificationRecipients } from '@/lib/notification-recipients'
import { Prisma, type Country } from '@/generated/prisma'
import { currency, shortMoney } from '@/lib/country'
import { propertyLabel } from '@/lib/format'
import { moveInDefectIntent, moveInDefectOptions } from '@/lib/move-in-defects'
import { moveInDefectWindow, singaporeCalendarDate } from '@/lib/move-in-defect-window'
import { tenancyAccess } from '@/lib/tenancy-access'
import { lockAgencyTenancy } from '@/lib/agency'
import { fieldChanges, recordEvent, tenancyPlace } from '@/lib/property-history'
import { tenancyMaintenanceTerms } from '@/lib/supporting-documents'
import { scheduleNotificationDelivery } from '@/lib/notification-outbox'

const category = z.enum([
  'APPLIANCE', 'PLUMBING', 'LOCKSMITH', 'ELECTRICAL',
  'AIR_CONDITIONING', 'STRUCTURAL', 'PEST', 'OTHER',
])
const priority = z.enum(['ROUTINE', 'URGENT', 'SAFETY_EMERGENCY'])
const status = z.enum([
  'REPORTED', 'ACKNOWLEDGED', 'SCHEDULED',
  'AWAITING_CONFIRMATION', 'RESOLVED', 'CLOSED_NO_ACTION',
])
const evidencePurpose = z.enum(['BEFORE', 'AFTER', 'RECEIPT'])
const verificationOutcome = z.enum(['FIXED', 'NOT_FIXED'])
const clientId = z.string().uuid()
const money = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/)
const party = z.enum(['LANDLORD', 'TENANT'])
const payer = z.enum(['LANDLORD', 'TENANT', 'SHARED'])
const basis = z.enum([
  'MINOR_REPAIR_CLAUSE', 'TENANT_CAUSED', 'FAIR_WEAR', 'LANDLORD_OBLIGATION', 'OTHER',
])

export const createCaseInput = z.object({
  clientId: clientId.optional(),
  propertyAssetId: z.string().min(1).nullable().default(null),
  itemName: z.preprocess(
    (value) => typeof value === 'string' ? value.trim() || null : value,
    z.string().max(120).nullable(),
  ).default(null),
  category,
  priority: priority.default('ROUTINE'),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(4000),
  wasPresentAtMoveIn: z.boolean().default(false),
})

export const updateCaseInput = z.object({
  status,
  resolutionReason: z.string().trim().min(1).max(1000).nullable().optional(),
})

export const commentInput = z.object({ body: z.string().trim().min(1).max(4000) })

export const visitInput = z.object({
  providerId: z.string().min(1).nullable().default(null),
  scheduledAt: z.iso.datetime().nullable().default(null),
  completedAt: z.iso.datetime().nullable().default(null),
  notes: z.string().trim().max(4000).nullable().default(null),
  cost: money.nullable().default(null),
})

export const evidenceUploadInput = z.object({
  clientId,
  purpose: evidencePurpose,
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf']),
  visitId: z.string().min(1).nullable().default(null),
})

export const evidenceInput = evidenceUploadInput.extend({
  storagePath: z.string().min(1),
  sizeBytes: z.number().int().positive().max(250_000_000),
  note: z.string().trim().max(1000).nullable().default(null),
  annotations: annotationInputSchema.nullable().default(null),
})

const evidenceAnnotationsInput = z.object({ annotations: annotationInputSchema.nullable() }).strict()

const MARKABLE_EVIDENCE = ['image/jpeg', 'image/png', 'image/webp']

/// Marks sit beside the photograph, as on a capture; the stored bytes never change.
function evidenceAnnotations(annotations: AnnotationInput | null, mimeType: string, actorId: string) {
  if (annotations && !MARKABLE_EVIDENCE.includes(mimeType)) throw new Error('Only a photo can be marked')
  return annotations ? { v: 1, ...annotations, by: actorId, at: new Date().toISOString() } : Prisma.DbNull
}

export const verificationInput = z.object({
  outcome: verificationOutcome,
  note: z.string().trim().max(2000).nullable().default(null),
})

export const proposalInput = z.object({
  arrangedBy: party,
  payer,
  tenantCap: money.nullable().default(null),
  basis,
  reason: z.string().trim().min(1).max(1000),
  clauseRef: z.string().trim().min(1).max(120).nullable().default(null),
}).refine((input) => (input.payer === 'SHARED') === (input.tenantCap !== null), {
  message: 'A shared split needs the amount the tenant pays, and only a shared split has one',
  path: ['tenantCap'],
})

export const proposalAnswerInput = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('ACCEPT'), note: z.string().trim().max(1000).nullable().default(null) }),
  z.object({ decision: z.literal('REJECT'), note: z.string().trim().min(1).max(1000) }),
  z.object({ decision: z.literal('WITHDRAW') }),
])

export const tenancyTermsInput = z.object({
  minorRepairCap: money.nullable().optional(),
  agentMayAgreeCosts: z.boolean().optional(),
  defectWindowDays: z.number().int().min(0).max(365).optional(),
})

const allowedTransitions: Record<string, readonly string[]> = {
  REPORTED: ['ACKNOWLEDGED', 'CLOSED_NO_ACTION'],
  ACKNOWLEDGED: ['SCHEDULED', 'CLOSED_NO_ACTION'],
  // A completed visit, not a manager status edit, requests tenant confirmation.
  SCHEDULED: ['CLOSED_NO_ACTION'],
  // RESOLVED and the return to ACKNOWLEDGED are driven only by tenant verification,
  // not by a manager PATCH that could bypass the fixed/not-fixed evidence step.
  AWAITING_CONFIRMATION: ['CLOSED_NO_ACTION'],
  RESOLVED: [],
  CLOSED_NO_ACTION: [],
}

export function assertMaintenanceTransition(
  from: string,
  to: string,
  resolutionReason?: string | null,
) {
  if (!allowedTransitions[from]?.includes(to)) {
    throw new Error('Invalid maintenance status transition')
  }
  if (to === 'CLOSED_NO_ACTION' && !resolutionReason?.trim()) {
    throw new Error('Closing without action requires a reason')
  }
}

export function repeatRepairThresholdReached(completedVisits: number) {
  return completedVisits >= 4
}

function canManage(role: TenancyRole) {
  return role === 'LANDLORD' || role === 'AGENT'
}

export function canDeleteMaintenanceCase(
  item: {
    status: string
    reportedById: string
    moveInDefectAddendum: { id: string } | null
    visits: { id: string }[]
    responsibilityProposals: { id: string }[]
  },
  role: TenancyRole,
  stakeholderId: string,
) {
  if (item.moveInDefectAddendum) return false
  if (canManage(role)) return true
  return (
    item.reportedById === stakeholderId &&
    item.status === 'REPORTED' &&
    item.visits.length === 0 &&
    item.responsibilityProposals.length === 0
  )
}

type Side = z.infer<typeof party>

/// The agent acts for the landlord, so the two are one side of every cost question.
function sideOf(role: TenancyRole): Side {
  return role === 'TENANT' ? 'TENANT' : 'LANDLORD'
}

function proposalSide(proposedById: string, tenancy: { tenantId: string }): Side {
  return proposedById === tenancy.tenantId ? 'TENANT' : 'LANDLORD'
}

/// Accepting or rejecting binds a side. The landlord can switch the agent's authority off.
function mayAnswerFor(role: TenancyRole, tenancy: { agentMayAgreeCosts: boolean }) {
  return role !== 'AGENT' || tenancy.agentMayAgreeCosts
}

/// Until both sides agree otherwise, the landlord arranges the repair, as before this
/// feature existed. The side that arranged it is never the side that confirms it.
function repairRoles(
  role: TenancyRole,
  proposals: { status: string; arrangedBy: Side }[],
) {
  const arrangedBy = proposals.find((proposal) => proposal.status === 'ACCEPTED')?.arrangedBy ?? 'LANDLORD'
  const arranges = sideOf(role) === arrangedBy
  return { arrangedBy, canLogVisit: arranges, canVerify: !arranges }
}

/// The decision an open case waits on, for Home: the same rules `answerResponsibility`,
/// the status change and `verifyMaintenanceVisit` enforce. Arranging and scheduling a
/// repair are ongoing work, not a decision, so they have no step here.
export function repairNextStep(
  role: TenancyRole,
  maintenanceCase: { status: string; responsibilityProposals: { status: string; arrangedBy: Side; proposedById: string }[] },
  tenancy: { tenantId: string; agentMayAgreeCosts: boolean },
): { step: 'ANSWER_COST' | 'ACKNOWLEDGE' | 'CONFIRM'; waitingOn: Side; mine: boolean } | null {
  const pending = maintenanceCase.responsibilityProposals.find((proposal) => proposal.status === 'PENDING')
  if (maintenanceCase.status === 'RESOLVED' || maintenanceCase.status === 'CLOSED_NO_ACTION') return null
  if (pending) {
    const answering: Side = proposalSide(pending.proposedById, tenancy) === 'TENANT' ? 'LANDLORD' : 'TENANT'
    return { step: 'ANSWER_COST', waitingOn: answering, mine: sideOf(role) === answering && mayAnswerFor(role, tenancy) }
  }
  if (maintenanceCase.status === 'REPORTED') return { step: 'ACKNOWLEDGE', waitingOn: 'LANDLORD', mine: canManage(role) }
  if (maintenanceCase.status === 'AWAITING_CONFIRMATION') {
    const { canVerify } = repairRoles(role, maintenanceCase.responsibilityProposals)
    const confirming: Side = canVerify ? sideOf(role) : sideOf(role) === 'TENANT' ? 'LANDLORD' : 'TENANT'
    return { step: 'CONFIRM', waitingOn: confirming, mine: canVerify }
  }
  return null
}

/// The one sentence both sides read, in the app and in the notification. Third person,
/// because the same words go to the proposer and the person answering. English unless
/// a reader's catalog is given; the copy stored with an event stays English.
export function describeProposal(proposal: {
  arrangedBy: Side
  payer: z.infer<typeof payer>
  tenantCap: { toString(): string } | null
}, country: Country, m: Messages = en) {
  const pays = proposal.payer === 'SHARED'
    ? m.proposal.sharedPays(shortMoney(proposal.tenantCap!, country))
    : m.proposal.pays(m.party[proposal.payer])
  return `${pays} ${m.proposal.arranges(m.party[proposal.arrangedBy])}`
}

/// Where the cost question on a case stands, for check-out review. A case closed
/// without action has no cost to settle. Anything else is settled only by an
/// accepted proposal; otherwise the latest proposal says how far it got.
export function costStanding(
  status: string,
  proposals: { status: string }[],
): 'AGREED' | 'PENDING' | 'DISPUTED' | 'NOT_PROPOSED' | null {
  if (status === 'CLOSED_NO_ACTION') return null
  if (proposals.some((proposal) => proposal.status === 'ACCEPTED')) return 'AGREED'
  const latest = proposals.at(-1)?.status
  if (latest === 'PENDING') return 'PENDING'
  if (latest === 'REJECTED') return 'DISPUTED'
  return 'NOT_PROPOSED'
}

/// Kivilo records the split; it never moves the money.
export function costShares(
  proposal: { payer: z.infer<typeof payer>; tenantCap: { toString(): string } | null },
  total: Prisma.Decimal,
) {
  const tenant = proposal.payer === 'LANDLORD'
    ? new Prisma.Decimal(0)
    : proposal.payer === 'TENANT'
      ? total
      : Prisma.Decimal.min(total, new Prisma.Decimal(proposal.tenantCap!.toString()))
  return { total: total.toFixed(2), tenant: tenant.toFixed(2), landlord: total.minus(tenant).toFixed(2) }
}

function caseInclude() {
  return {
    propertyAsset: true,
    reportedBy: { select: { id: true, name: true } },
    tenancy: {
      include: {
        property: true,
        landlord: { select: { name: true } },
        collaborators: { select: { stakeholderId: true } },
      },
    },
    events: {
      orderBy: { createdAt: 'asc' as const },
      include: { actor: { select: { id: true, name: true } } },
    },
    visits: {
      orderBy: { createdAt: 'asc' as const },
      include: { provider: true, verification: true },
    },
    evidence: { orderBy: { createdAt: 'asc' as const } },
    moveInDefectAddendum: true,
    responsibilityProposals: {
      orderBy: { createdAt: 'asc' as const },
      include: {
        proposedBy: { select: { id: true, name: true } },
        respondedBy: { select: { id: true, name: true } },
      },
    },
  }
}

export async function authorizeMaintenanceCase(caseId: string, stakeholderId: string) {
  const maintenanceCase = await db.maintenanceCase.findFirst({
    where: { id: caseId, tenancy: tenancyScope(stakeholderId) },
    include: caseInclude(),
  })
  if (!maintenanceCase) throw new Error('Maintenance case not found')
  const role: TenancyRole = maintenanceCase.tenancy.landlordId === stakeholderId
    ? 'LANDLORD'
    : maintenanceCase.tenancy.tenantId === stakeholderId
      ? 'TENANT'
      : 'AGENT'
  return { maintenanceCase, role }
}

async function lockMaintenanceCase(
  tx: Prisma.TransactionClient,
  caseId: string,
  stakeholderId: string,
  tenancyIdHint?: string,
) {
  const target = tenancyIdHint
    ? { tenancyId: tenancyIdHint }
    : await tx.maintenanceCase.findUnique({ where: { id: caseId }, select: { tenancyId: true } })
  if (!target) throw new Error('Maintenance case not found')
  await lockAgencyTenancy(target.tenancyId, tx)
  await tx.$queryRaw`SELECT "id" FROM "MaintenanceCase" WHERE "id" = ${caseId} FOR UPDATE`
  const maintenanceCase = await tx.maintenanceCase.findFirst({
    where: { id: caseId, tenancy: tenancyScope(stakeholderId) },
    include: caseInclude(),
  })
  if (!maintenanceCase) throw new Error('Maintenance case not found')
  const role: TenancyRole = maintenanceCase.tenancy.landlordId === stakeholderId
    ? 'LANDLORD'
    : maintenanceCase.tenancy.tenantId === stakeholderId
      ? 'TENANT'
      : 'AGENT'
  return { maintenanceCase, role }
}

function notificationRows(
  tenancy: { id: string; landlordId: string; tenantId: string; agentId: string | null; endDate: Date; collaborators: { stakeholderId: string }[] },
  excludeId: string,
  input: { kind: 'MAINTENANCE_REPORTED' | 'MAINTENANCE_STATUS' | 'MAINTENANCE_VISIT' | 'MAINTENANCE_VERIFICATION' | 'MAINTENANCE_RESPONSIBILITY' | 'REPEAT_REPAIR'; words: (m: Messages) => { title: string; body: string }; href: string; dedupeKey?: string },
) {
  const ids = [tenancy.landlordId, tenancy.tenantId]
  if (tenancy.endDate >= new Date()) {
    if (tenancy.agentId) ids.push(tenancy.agentId)
    ids.push(...tenancy.collaborators.map((person) => person.stakeholderId))
  }
  return [...new Set(ids)].filter((id) => id !== excludeId).map((recipientId) => ({
    ...input,
    recipientId,
    tenancyId: tenancy.id,
    dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${recipientId}` : null,
  }))
}

async function createNotificationRows(
  client: Pick<Prisma.TransactionClient, 'accountDeletionRequest' | 'notification' | 'stakeholder'>,
  rows: ReturnType<typeof notificationRows>,
) {
  const recipients = new Set(await activeNotificationRecipients(
    client,
    rows.map((row) => row.recipientId),
  ))
  const active = rows.filter((row) => recipients.has(row.recipientId))
  if (active.length) await client.notification.createMany({
    data: await inRecipientLanguage(client, active),
    skipDuplicates: true,
  })
}

export async function listTenancies(
  stakeholderId: string,
  filters: { agencyId?: string; personal?: boolean; party?: 'LANDLORD' | 'TENANT'; propertyId?: string; tenancyIds?: string[] } = {},
) {
  if (filters.tenancyIds && filters.tenancyIds.length === 0) return []
  const scope: Prisma.TenancyWhereInput[] = [tenancyScope(stakeholderId)]
  if (filters.party === 'LANDLORD') scope.push({ landlordId: stakeholderId })
  if (filters.party === 'TENANT') scope.push({ tenantId: stakeholderId })
  if (filters.propertyId) scope.push({ propertyId: filters.propertyId })
  if (filters.tenancyIds) scope.push({ id: { in: filters.tenancyIds } })
  if (filters.agencyId) scope.push({
    agencyId: filters.agencyId,
    agency: { members: { some: { stakeholderId, status: 'ACTIVE' } } },
  })
  if (filters.personal) scope.push({ agencyId: null })
  const tenancies = await db.tenancy.findMany({
    where: { AND: scope },
    orderBy: { startDate: 'desc' },
    include: {
      property: true,
      landlord: { select: { id: true, name: true } },
      tenant: { select: { id: true, name: true } },
      agent: { select: { id: true, name: true } },
      collaborators: { where: { stakeholderId }, select: { id: true } },
      agency: { select: { members: { where: { stakeholderId, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } }, select: { id: true } } } },
      _count: { select: { maintenanceCases: true, inspections: true } },
      // The newest report sent for signature, which `authorizeReport` lets every party read.
      inspections: {
        where: { status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          id: true,
          kind: true,
          status: true,
          signatures: { where: { stakeholderId }, select: { id: true } },
        },
      },
    },
  })
  return tenancies.map((tenancy) => ({
    id: tenancy.id,
    role: tenancy.landlordId === stakeholderId ? 'LANDLORD' : tenancy.tenantId === stakeholderId ? 'TENANT' : 'AGENT',
    /// Every capacity this account holds here; `role` keeps its single-role precedence.
    /// AGENT follows `actsAsAgent`, the same rule that admitted the row.
    capacities: [
      ...(tenancy.landlordId === stakeholderId ? ['LANDLORD'] : []),
      ...(tenancy.tenantId === stakeholderId ? ['TENANT'] : []),
      ...((tenancy.agentId === stakeholderId || tenancy.collaborators.length > 0 ||
        (tenancy.agency?.members.length ?? 0) > 0) ? ['AGENT'] : []),
    ],
    propertyId: tenancy.propertyId,
    property: [tenancy.property.line1, tenancy.property.unit].filter(Boolean).join(' '),
    postalCode: tenancy.property.postalCode,
    landlord: tenancy.landlord.name,
    tenant: tenancy.tenant.name,
    agent: tenancy.agent?.name ?? null,
    startDate: tenancy.startDate.toISOString(),
    endDate: tenancy.endDate.toISOString(),
    maintenanceCases: tenancy._count.maintenanceCases,
    inspections: tenancy._count.inspections,
    latestReport: tenancy.inspections[0]
      ? {
        id: tenancy.inspections[0].id,
        kind: tenancy.inspections[0].kind,
        status: tenancy.inspections[0].status,
        // Only a landlord or tenant signs; an agent collects signatures, never gives one.
        awaitingMySignature: tenancy.inspections[0].status === 'AWAITING_SIGNATURE' &&
          (tenancy.landlordId === stakeholderId || tenancy.tenantId === stakeholderId) &&
          tenancy.inspections[0].signatures.length === 0,
      }
      : null,
  }))
}

export async function tenancyDetail(tenancyId: string, stakeholderId: string) {
  const { tenancy, role } = await authorizeTenancy(tenancyId, stakeholderId)
  const moveInDefects = await moveInDefectOptions(tenancy, role)
  return {
    id: tenancy.id,
    role,
    propertyId: tenancy.propertyId,
    property: [tenancy.property.line1, tenancy.property.unit].filter(Boolean).join(' '),
    postalCode: tenancy.property.postalCode,
    landlord: tenancy.landlord.name,
    tenant: tenancy.tenant.name,
    agent: tenancy.agent?.name ?? null,
    startDate: tenancy.startDate.toISOString(),
    endDate: tenancy.endDate.toISOString(),
    minorRepairCap: tenancy.minorRepairCap?.toString() ?? null,
    /// The property's country, which names where the move-in deadline's day ends, and
    /// the currency of the cap and of the maintenance terms' amounts.
    country: tenancy.property.country,
    currency: currency(tenancy.property.country),
    maintenanceTerms: await tenancyMaintenanceTerms(tenancy),
    agentMayAgreeCosts: tenancy.agentMayAgreeCosts,
    moveInDefects,
    access: role === 'AGENT' ? await tenancyAccess(tenancyId, stakeholderId) : null,
    capabilities: {
      report: true,
      manage: canManage(role),
      verify: role === 'TENANT',
      editMinorRepairCap: canManage(role),
      editAgentAuthority: role === 'LANDLORD',
    },
  }
}

export type RepairBucket = 'open' | 'waiting' | 'resolved'

export type PortfolioMaintenanceCase = {
  id: string
  tenancyId: string
  propertyId: string
  role: TenancyRole
  address: string
  country: Country
  currency: string
  agencyName: string | null
  tenantName: string
  asset: string | null
  category: string
  priority: 'ROUTINE' | 'URGENT' | 'SAFETY_EMERGENCY'
  title: string
  status: string
  reportedByName: string
  minorRepairCap: string | null
  repairAttempts: number
  nextScheduledVisitAt: string | null
  nextStep: ReturnType<typeof repairNextStep>
  pastDue: boolean
  bucket: RepairBucket
  createdAt: string
  updatedAt: string
}

const PRIORITY_RANK: Record<PortfolioMaintenanceCase['priority'], number> = {
  SAFETY_EMERGENCY: 0,
  URGENT: 1,
  ROUTINE: 2,
}

const STATUS_RANK: Record<string, number> = {
  REPORTED: 0,
  ACKNOWLEDGED: 1,
  SCHEDULED: 2,
  AWAITING_CONFIRMATION: 3,
  RESOLVED: 4,
  CLOSED_NO_ACTION: 5,
}

/// Partitions cases into Open (actionable now), Waiting (blocked on schedule, confirmation,
/// or the other party's reply), and Resolved (closed), so counts always sum cleanly.
export function repairBucket(
  statusValue: string,
  nextStep: ReturnType<typeof repairNextStep>,
): RepairBucket {
  if (statusValue === 'RESOLVED' || statusValue === 'CLOSED_NO_ACTION') return 'resolved'
  if (nextStep) return nextStep.mine ? 'open' : 'waiting'
  if (statusValue === 'SCHEDULED' || statusValue === 'AWAITING_CONFIRMATION') return 'waiting'
  return 'open'
}

/// Exception-first ordering: active past-due and safety/urgent repairs rise to the top,
/// followed by actionable cases oldest-first; resolved cases sort newest-first.
export function sortPortfolioRepairs<T extends Pick<
  PortfolioMaintenanceCase,
  'bucket' | 'pastDue' | 'priority' | 'nextStep' | 'status' | 'createdAt' | 'updatedAt'
>>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const aResolved = a.bucket === 'resolved' ? 1 : 0
    const bResolved = b.bucket === 'resolved' ? 1 : 0
    if (aResolved !== bResolved) return aResolved - bResolved
    if (aResolved === 1) return b.updatedAt.localeCompare(a.updatedAt)

    if (a.pastDue !== b.pastDue) return a.pastDue ? -1 : 1
    const priorityDiff = (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2)
    if (priorityDiff !== 0) return priorityDiff

    const aMine = a.nextStep?.mine ? 0 : 1
    const bMine = b.nextStep?.mine ? 0 : 1
    if (aMine !== bMine) return aMine - bMine

    const statusDiff = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9)
    if (statusDiff !== 0) return statusDiff

    return a.createdAt.localeCompare(b.createdAt)
  })
}

/// Portfolio-wide repairs queue scoped by `tenancyScope` (never looser), optionally
/// narrowed by the signed-in user's workspace filter. Excludes archived properties
/// and bounds historical resolved/closed cases to the 100 most recent.
export async function listPortfolioMaintenanceCases(
  stakeholderId: string,
  filters: { agencyId?: string; personal?: boolean; mine?: boolean; tenancyId?: string } = {},
  now = new Date(),
): Promise<PortfolioMaintenanceCase[]> {
  const scope: Prisma.TenancyWhereInput[] = [
    tenancyScope(stakeholderId),
    { property: { archivedAt: null } },
  ]
  if (filters.tenancyId) scope.push({ id: filters.tenancyId })
  if (filters.agencyId) {
    scope.push({
      OR: [
        {
          agencyId: filters.agencyId,
          agency: { members: { some: { stakeholderId, status: 'ACTIVE' } } },
        },
        { landlordId: stakeholderId },
        { tenantId: stakeholderId },
      ],
    })
  }
  if (filters.personal) {
    scope.push({
      OR: [
        { agencyId: null },
        { landlordId: stakeholderId },
        { tenantId: stakeholderId },
      ],
    })
  }
  if (filters.mine) {
    scope.push({
      OR: [
        { landlordId: stakeholderId },
        { tenantId: stakeholderId },
        { agentId: stakeholderId },
        { collaborators: { some: { stakeholderId } } },
      ],
    })
  }

  const include = {
    propertyAsset: { select: { name: true } },
    reportedBy: { select: { name: true } },
    visits: { select: { scheduledAt: true, completedAt: true } },
    responsibilityProposals: {
      orderBy: { createdAt: 'asc' as const },
      select: { status: true, arrangedBy: true, proposedById: true },
    },
    tenancy: {
      select: {
        id: true,
        propertyId: true,
        landlordId: true,
        tenantId: true,
        agentMayAgreeCosts: true,
        minorRepairCap: true,
        property: { select: { line1: true, unit: true, postalCode: true, country: true } },
        agency: { select: { name: true } },
        tenant: { select: { name: true } },
      },
    },
  }

  const [activeCases, historicalCases] = await Promise.all([
    db.maintenanceCase.findMany({
      where: {
        tenancy: { AND: scope },
        status: { notIn: ['RESOLVED', 'CLOSED_NO_ACTION'] },
      },
      include,
    }),
    db.maintenanceCase.findMany({
      where: {
        tenancy: { AND: scope },
        status: { in: ['RESOLVED', 'CLOSED_NO_ACTION'] },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include,
    }),
  ])
  const cases = [...activeCases, ...historicalCases]

  const nowMs = now.getTime()
  const rows: PortfolioMaintenanceCase[] = cases.map((item) => {
    const role: TenancyRole = item.tenancy.landlordId === stakeholderId
      ? 'LANDLORD'
      : item.tenancy.tenantId === stakeholderId
        ? 'TENANT'
        : 'AGENT'
    const nextStep = repairNextStep(role, item, item.tenancy)
    const bucket = repairBucket(item.status, nextStep)
    const incompleteScheduled = item.visits
      .filter((visit) => visit.completedAt === null && visit.scheduledAt !== null)
      .map((visit) => visit.scheduledAt!)
      .sort((a, b) => a.getTime() - b.getTime())
    const nextScheduledVisitAt = incompleteScheduled[0]?.toISOString() ?? null
    const ageHours = (nowMs - item.createdAt.getTime()) / 3_600_000
    const overdueUnacknowledged = item.status === 'REPORTED' && (
      (item.priority === 'SAFETY_EMERGENCY' && ageHours >= 4) ||
      (item.priority === 'URGENT' && ageHours >= 24) ||
      ageHours >= 48
    )
    const overdueScheduledVisit = bucket !== 'resolved' && incompleteScheduled.some((at) => at.getTime() < nowMs)

    return {
      id: item.id,
      tenancyId: item.tenancyId,
      propertyId: item.tenancy.propertyId,
      role,
      address: propertyLabel(item.tenancy.property),
      country: item.tenancy.property.country,
      currency: currency(item.tenancy.property.country),
      agencyName: item.tenancy.agency?.name ?? null,
      tenantName: item.tenancy.tenant.name,
      asset: item.propertyAsset?.name ?? item.itemName,
      category: item.category,
      priority: item.priority,
      title: item.title,
      status: item.status,
      reportedByName: item.reportedBy.name,
      minorRepairCap: item.tenancy.minorRepairCap?.toString() ?? null,
      repairAttempts: item.visits.filter((visit) => visit.completedAt !== null).length,
      nextScheduledVisitAt,
      nextStep,
      pastDue: bucket !== 'resolved' && (overdueUnacknowledged || overdueScheduledVisit),
      bucket,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }
  })

  return sortPortfolioRepairs(rows)
}

export async function listMaintenanceCases(tenancyId: string, stakeholderId: string) {
  await authorizeTenancy(tenancyId, stakeholderId)
  const cases = await db.maintenanceCase.findMany({
    where: { tenancyId },
    orderBy: { createdAt: 'desc' },
    include: { propertyAsset: true, visits: { select: { completedAt: true } } },
  })
  return cases.map((item) => ({
    id: item.id,
    tenancyId: item.tenancyId,
    asset: item.propertyAsset?.name ?? item.itemName,
    category: item.category,
    priority: item.priority,
    title: item.title,
    description: item.description,
    status: item.status,
    resolutionReason: item.resolutionReason,
    repairAttempts: item.visits.filter((visit) => visit.completedAt !== null).length,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }))
}

export async function maintenanceCaseDetail(caseId: string, stakeholderId: string) {
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  const posters = await posterUrls(maintenanceCase.evidence.map((item) => item.storagePath))
  const evidence = await Promise.all(maintenanceCase.evidence.map(async (item) => {
    const ext = evidenceExtension(item.mimeType) ?? 'bin'
    const downloadAs = item.mimeType.startsWith('image/')
      ? undefined
      : `repair-evidence-${item.id}.${ext}`
    return {
      id: item.id,
      visitId: item.visitId,
      purpose: item.purpose,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      note: item.note,
      annotations: toAnnotations(item.annotations),
      canMark: item.uploadedById === stakeholderId && MARKABLE_EVIDENCE.includes(item.mimeType),
      createdAt: item.createdAt.toISOString(),
      url: await createDownloadUrl(item.storagePath, 3600, downloadAs, item.mimeType),
      posterUrl: posters.get(item.storagePath) ?? null,
    }
  }))
  const { tenancy } = maintenanceCase
  const proposals = maintenanceCase.responsibilityProposals.map((proposal) => ({
    id: proposal.id,
    side: proposalSide(proposal.proposedById, tenancy),
    proposedBy: proposal.proposedBy,
    arrangedBy: proposal.arrangedBy,
    payer: proposal.payer,
    tenantCap: proposal.tenantCap?.toString() ?? null,
    basis: proposal.basis,
    reason: proposal.reason,
    clauseRef: proposal.clauseRef,
    summary: describeProposal(proposal, tenancy.property.country),
    status: proposal.status,
    respondedBy: proposal.respondedBy,
    respondedAt: proposal.respondedAt?.toISOString() ?? null,
    responseNote: proposal.responseNote,
    createdAt: proposal.createdAt.toISOString(),
  }))
  const pending = proposals.find((proposal) => proposal.status === 'PENDING') ?? null
  const agreement = proposals.find((proposal) => proposal.status === 'ACCEPTED') ?? null
  const totalCost = maintenanceCase.visits.reduce(
    (sum, visit) => (visit.cost ? sum.plus(visit.cost) : sum),
    new Prisma.Decimal(0),
  )
  const repair = repairRoles(role, maintenanceCase.responsibilityProposals)
  const moveInOptions = await moveInDefectOptions(tenancy, role, maintenanceCase.moveInDefectInspectionId)
  const notice = maintenanceCase.moveInDefectAddendum
  const window = moveInDefectWindow(tenancy, maintenanceCase.createdAt)
  return {
    id: maintenanceCase.id,
    tenancyId: maintenanceCase.tenancyId,
    propertyId: maintenanceCase.tenancy.propertyId,
    country: tenancy.property.country,
    role,
    /// The currency of every amount on the case: caps, shares and repair costs.
    currency: currency(tenancy.property.country),
    canManage: canManage(role),
    canDelete: canDeleteMaintenanceCase(maintenanceCase, role, stakeholderId),
    canLogVisit: repair.canLogVisit,
    canVerify: repair.canVerify,
    moveInDefect: {
      wasPresentAtMoveIn: maintenanceCase.wasPresentAtMoveIn,
      canSubmit: role === 'TENANT' && maintenanceCase.reportedById === stakeholderId &&
        maintenanceCase.wasPresentAtMoveIn && window.open && Boolean(moveInOptions.checkInId) && !notice && !moveInOptions.checkOutSigned,
      addendumId: notice?.id ?? null,
      inspectionId: maintenanceCase.moveInDefectInspectionId,
      status: notice ? notice.disputedAt ? 'DISPUTED' : notice.acknowledgedAt ? 'ACKNOWLEDGED' : 'PENDING' : null,
      canRespond: role === 'LANDLORD' && Boolean(notice) && !notice?.disputedAt && !notice?.acknowledgedAt && !moveInOptions.checkOutSigned,
      reportedAt: maintenanceCase.wasPresentAtMoveIn ? maintenanceCase.createdAt.toISOString() : null,
      deadline: window.deadline ? singaporeCalendarDate(window.deadline) : null,
      dispute: notice?.disputedAt ? {
        disputedAt: notice.disputedAt.toISOString(), disputedById: notice.disputedById!,
        disputedBy: tenancy.landlord.name, reason: notice.disputeReason!,
      } : null,
      targets: moveInOptions.targets,
    },
    responsibility: {
      arrangedBy: repair.arrangedBy,
      minorRepairCap: tenancy.minorRepairCap?.toString() ?? null,
      maintenanceTerms: await tenancyMaintenanceTerms(tenancy),
      agreement,
      pending,
      history: proposals,
      shares: agreement ? costShares(agreement, totalCost) : null,
      canPropose: maintenanceCase.status !== 'CLOSED_NO_ACTION',
      canAnswer: Boolean(pending && pending.side !== sideOf(role) && mayAnswerFor(role, tenancy)),
      canWithdraw: Boolean(pending && pending.side === sideOf(role)),
    },
    property: [maintenanceCase.tenancy.property.line1, maintenanceCase.tenancy.property.unit].filter(Boolean).join(' '),
    propertyAsset: maintenanceCase.propertyAsset,
    category: maintenanceCase.category,
    priority: maintenanceCase.priority,
    title: maintenanceCase.title,
    description: maintenanceCase.description,
    status: maintenanceCase.status,
    resolutionReason: maintenanceCase.resolutionReason,
    reportedBy: maintenanceCase.reportedBy,
    createdAt: maintenanceCase.createdAt.toISOString(),
    events: maintenanceCase.events.map((event) => ({
      id: event.id, kind: event.kind, body: event.body, metadata: event.metadata,
      actor: event.actor, createdAt: event.createdAt.toISOString(),
    })),
    visits: maintenanceCase.visits.map((visit) => ({
      id: visit.id,
      provider: visit.provider,
      scheduledAt: visit.scheduledAt?.toISOString() ?? null,
      completedAt: visit.completedAt?.toISOString() ?? null,
      notes: visit.notes,
      cost: visit.cost?.toString() ?? null,
      verification: visit.verification && {
        outcome: visit.verification.outcome,
        note: visit.verification.note,
        createdAt: visit.verification.createdAt.toISOString(),
      },
    })),
    evidence,
  }
}

export async function createMaintenanceCase(tenancyId: string, stakeholderId: string, raw: unknown) {
  const input = createCaseInput.parse(raw)
  const { tenancy } = await authorizeTenancy(tenancyId, stakeholderId)
  if (input.clientId) {
    const existing = await db.maintenanceCase.findUnique({ where: { clientId: input.clientId } })
    if (existing) {
      if (existing.tenancyId !== tenancyId || existing.reportedById !== stakeholderId) {
        throw new Error('Maintenance case not found')
      }
      return { id: existing.id }
    }
  }
  if (input.propertyAssetId) {
    const asset = await db.propertyAsset.findFirst({
      where: { id: input.propertyAssetId, propertyId: tenancy.propertyId, active: true },
      select: { id: true },
    })
    if (!asset) throw new Error('Property asset not found')
  }
  const created = await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    if (!await tx.tenancy.findFirst({ where: { id: tenancyId, AND: [tenancyScope(stakeholderId)] }, select: { id: true } })) throw new Error('Tenancy not found')
    const moveInDefectInspectionId = input.wasPresentAtMoveIn
      ? await moveInDefectIntent(tx, tenancy, stakeholderId)
      : null
    const item = await tx.maintenanceCase.create({
      data: {
        ...input, tenancyId, reportedById: stakeholderId, moveInDefectInspectionId,
        itemName: input.propertyAssetId ? null : input.itemName,
        createdAt: input.wasPresentAtMoveIn ? new Date() : undefined,
      },
    })
    await tx.maintenanceEvent.create({
      data: { caseId: item.id, actorId: stakeholderId, kind: 'REPORTED', body: input.description },
    })
    const rows = notificationRows(tenancy, stakeholderId, {
      kind: 'MAINTENANCE_REPORTED',
      words: (m) => ({ title: input.title, body: m.notification.maintenanceReported(tenancy.property.line1) }),
      href: `/maintenance/${item.id}`,
    })
    await createNotificationRows(tx, rows)
    return item
  })
  scheduleNotificationDelivery(10)
  return { id: created.id }
}

export async function updateMaintenanceCase(caseId: string, stakeholderId: string, raw: unknown) {
  const input = updateCaseInput.parse(raw)
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  if (!canManage(role)) throw new Error('Maintenance case not found')
  assertMaintenanceTransition(maintenanceCase.status, input.status, input.resolutionReason)
  const now = new Date()
  await db.$transaction(async (tx) => {
    const { maintenanceCase: current, role: currentRole } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    if (!canManage(currentRole)) throw new Error('Maintenance case not found')
    assertMaintenanceTransition(current.status, input.status, input.resolutionReason)
    await tx.maintenanceCase.update({
      where: { id: caseId },
      data: {
        status: input.status,
        resolutionReason: input.status === 'CLOSED_NO_ACTION' ? input.resolutionReason : null,
        acknowledgedAt: input.status === 'ACKNOWLEDGED' && !current.acknowledgedAt ? now : undefined,
        resolvedAt: ['RESOLVED', 'CLOSED_NO_ACTION'].includes(input.status) ? now : null,
      },
    })
    await tx.maintenanceEvent.create({
      data: {
        caseId, actorId: stakeholderId, kind: 'STATUS_CHANGED',
        body: input.resolutionReason ?? null,
        metadata: { from: current.status, to: input.status },
      },
    })
    const rows = notificationRows(current.tenancy, stakeholderId, {
      kind: 'MAINTENANCE_STATUS',
      words: (m) => ({
        title: current.title,
        body: m.notification.maintenanceStatus(m.maintenanceStatus[input.status] ?? input.status),
      }),
      href: `/maintenance/${caseId}`,
    })
    await createNotificationRows(tx, rows)
  })
  scheduleNotificationDelivery(10)
}

export async function deleteMaintenanceCase(caseId: string, stakeholderId: string) {
  const { maintenanceCase } = await authorizeMaintenanceCase(caseId, stakeholderId)
  const now = new Date()
  await db.$transaction(async (tx) => {
    await lockAgencyTenancy(maintenanceCase.tenancyId, tx)
    await tx.$queryRaw`SELECT "id" FROM "MaintenanceCase" WHERE "id" = ${caseId} FOR UPDATE`
    const current = await tx.maintenanceCase.findFirst({
      where: { id: caseId, tenancy: tenancyScope(stakeholderId) },
      include: {
        tenancy: { select: { id: true, propertyId: true, landlordId: true, tenantId: true } },
        moveInDefectAddendum: { select: { id: true } },
        visits: { select: { id: true } },
        responsibilityProposals: { select: { id: true } },
        evidence: { select: { storagePath: true } },
      },
    })
    if (!current) throw new Error('Maintenance case not found')
    const currentRole: TenancyRole = current.tenancy.landlordId === stakeholderId
      ? 'LANDLORD'
      : current.tenancy.tenantId === stakeholderId
        ? 'TENANT'
        : 'AGENT'
    if (!canDeleteMaintenanceCase(current, currentRole, stakeholderId)) {
      throw new Error('Maintenance case not found')
    }
    const evidencePaths = current.evidence.map((entry) => entry.storagePath)
    if (evidencePaths.length > 0) {
      const referenced = new Set(
        (await tx.reportAddendumPhoto.findMany({
          where: { storagePath: { in: evidencePaths } },
          select: { storagePath: true },
        })).map((entry) => entry.storagePath),
      )
      const unreferenced = evidencePaths.filter((path) => !referenced.has(path))
      if (unreferenced.length > 0) {
        const posters = await tx.photoPoster.findMany({
          where: { sourcePath: { in: unreferenced } },
          select: { posterPath: true },
        })
        const readyAt = new Date(now.getTime() + 3 * 3600_000)
        await tx.storagePurge.createMany({
          data: [
            ...unreferenced.map((path) => ({ path, isPrefix: false, readyAt })),
            ...posters.flatMap(({ posterPath }) =>
              posterPath ? [{ path: posterPath, isPrefix: false, readyAt }] : []),
          ],
          skipDuplicates: true,
        })
      }
    }
    await tx.notification.deleteMany({
      where: { tenancyId: current.tenancyId, href: `/maintenance/${caseId}` },
    })
    await recordEvent(tx, {
      ...(await tenancyPlace(tx, current.tenancyId)),
      actorId: stakeholderId,
      kind: 'MAINTENANCE_DELETED',
      summary: `Deleted maintenance report: ${current.title}`,
    })
    await tx.maintenanceCase.delete({ where: { id: caseId } })
  })
}

export async function addMaintenanceComment(caseId: string, stakeholderId: string, raw: unknown) {
  const input = commentInput.parse(raw)
  const { maintenanceCase } = await authorizeMaintenanceCase(caseId, stakeholderId)
  return db.$transaction(async (tx) => {
    await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    return tx.maintenanceEvent.create({
      data: { caseId, actorId: stakeholderId, kind: 'COMMENT', body: input.body },
      select: { id: true, createdAt: true },
    })
  })
}

export async function addMaintenanceVisit(caseId: string, stakeholderId: string, raw: unknown) {
  const input = visitInput.parse(raw)
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  if (!repairRoles(role, maintenanceCase.responsibilityProposals).canLogVisit) {
    throw new Error('Maintenance case not found')
  }
  if (!['ACKNOWLEDGED', 'SCHEDULED'].includes(maintenanceCase.status)) {
    throw new Error('Invalid maintenance status transition')
  }
  const nextStatus = input.completedAt ? 'AWAITING_CONFIRMATION' : 'SCHEDULED'
  const { visit, propertyAssetId, tenancyId } = await db.$transaction(async (tx) => {
    const { maintenanceCase: current, role: currentRole } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    if (!repairRoles(currentRole, current.responsibilityProposals).canLogVisit) {
      throw new Error('Maintenance case not found')
    }
    if (!['ACKNOWLEDGED', 'SCHEDULED'].includes(current.status)) {
      throw new Error('Invalid maintenance status transition')
    }
    if (input.providerId) {
      const provider = await tx.serviceProvider.findFirst({ where: { id: input.providerId, active: true }, select: { id: true } })
      if (!provider) throw new Error('Service provider not found')
    }
    await tx.maintenanceCase.update({
      where: { id: caseId },
      data: { status: nextStatus },
    })
    const created = await tx.maintenanceVisit.create({
      data: {
        caseId, providerId: input.providerId,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        completedAt: input.completedAt ? new Date(input.completedAt) : null,
        notes: input.notes, cost: input.cost,
      },
    })
    await tx.maintenanceEvent.create({
      data: { caseId, actorId: stakeholderId, kind: 'VISIT_RECORDED', metadata: { visitId: created.id, completed: Boolean(input.completedAt) } },
    })
    const rows = notificationRows(current.tenancy, stakeholderId, {
      kind: input.completedAt ? 'MAINTENANCE_VERIFICATION' : 'MAINTENANCE_VISIT',
      words: (m) => ({
        title: current.title,
        body: input.completedAt ? m.notification.visitCompleted : m.notification.visitScheduled,
      }),
      href: `/maintenance/${caseId}`,
    })
    await createNotificationRows(tx, rows)
    return { visit: created, propertyAssetId: current.propertyAssetId, tenancyId: current.tenancyId }
  })
  if (input.completedAt && propertyAssetId) {
    await createRepeatRepairAlerts(propertyAssetId, tenancyId, caseId)
  }
  scheduleNotificationDelivery(10)
  return { id: visit.id }
}

async function createRepeatRepairAlerts(assetId: string, tenancyId: string, caseId: string) {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
  const count = await db.maintenanceVisit.count({
    where: { completedAt: { gte: since }, maintenanceCase: { propertyAssetId: assetId } },
  })
  if (!repeatRepairThresholdReached(count)) return
  const tenancy = await db.tenancy.findUniqueOrThrow({
    where: { id: tenancyId },
    include: { collaborators: { select: { stakeholderId: true } } },
  })
  const recipients = [tenancy.landlordId]
  if (tenancy.endDate >= new Date()) {
    if (tenancy.agentId) recipients.push(tenancy.agentId)
    recipients.push(...tenancy.collaborators.map((person) => person.stakeholderId))
  }
  await createNotificationRows(db, [...new Set(recipients)].map((recipientId) => ({
    recipientId,
    tenancyId,
    kind: 'REPEAT_REPAIR' as const,
    words: (m: Messages) => ({
      title: m.notification.repeatRepairTitle,
      body: m.notification.repeatRepairBody(count),
    }),
    href: `/maintenance/${caseId}`,
    dedupeKey: `repeat-repair:${assetId}:${recipientId}`,
  })))
}

export async function verifyMaintenanceVisit(caseId: string, visitId: string, stakeholderId: string, raw: unknown) {
  const input = verificationInput.parse(raw)
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  if (!repairRoles(role, maintenanceCase.responsibilityProposals).canVerify) {
    throw new Error('Maintenance case not found')
  }
  const visit = maintenanceCase.visits.find((candidate) => candidate.id === visitId)
  if (!visit) throw new Error('Maintenance visit not found')
  if (!visit.completedAt) throw new Error('Only a completed visit can be verified')
  if (visit.verification) {
    if (visit.verification.outcome !== input.outcome || visit.verification.note !== input.note) {
      throw new Error('Maintenance visit already verified')
    }
    return { id: visit.verification.id }
  }
  if (maintenanceCase.status !== 'AWAITING_CONFIRMATION') {
    throw new Error('Invalid maintenance status transition')
  }
  const nextStatus = input.outcome === 'FIXED' ? 'RESOLVED' : 'ACKNOWLEDGED'
  const result = await db.$transaction(async (tx) => {
    const { maintenanceCase: current, role: currentRole } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    if (!repairRoles(currentRole, current.responsibilityProposals).canVerify) {
      throw new Error('Maintenance case not found')
    }
    const currentVisit = current.visits.find((candidate) => candidate.id === visitId)
    if (!currentVisit) throw new Error('Maintenance visit not found')
    if (!currentVisit.completedAt) throw new Error('Only a completed visit can be verified')
    if (currentVisit.verification) {
      if (currentVisit.verification.outcome !== input.outcome || currentVisit.verification.note !== input.note) {
        throw new Error('Maintenance visit already verified')
      }
      return { id: currentVisit.verification.id }
    }
    if (current.status !== 'AWAITING_CONFIRMATION') {
      throw new Error('Invalid maintenance status transition')
    }
    await tx.maintenanceCase.update({
      where: { id: caseId },
      data: { status: nextStatus, resolvedAt: input.outcome === 'FIXED' ? new Date() : null },
    })
    const verification = await tx.maintenanceVerification.create({
      data: { visitId, verifiedById: stakeholderId, outcome: input.outcome, note: input.note },
    })
    await tx.maintenanceEvent.create({
      data: {
        caseId, actorId: stakeholderId,
        kind: input.outcome === 'FIXED' ? 'VERIFICATION' : 'REOPENED',
        body: input.note, metadata: { visitId, outcome: input.outcome },
      },
    })
    const rows = notificationRows(current.tenancy, stakeholderId, {
      kind: 'MAINTENANCE_VERIFICATION',
      words: (m) => ({
        title: current.title,
        body: input.outcome === 'FIXED'
          ? m.notification.verifiedFixed(m.party[sideOf(currentRole)])
          : m.notification.verifiedNotFixed(m.party[sideOf(currentRole)]),
      }),
      href: `/maintenance/${caseId}`,
    })
    await createNotificationRows(tx, rows)
    return { id: verification.id }
  })
  scheduleNotificationDelivery(10)
  return result
}

/// One side proposes who arranges a repair and who pays; the other answers. Proposing
/// while your own side's proposal is open replaces it. Proposing while the other side's
/// is open is a counter-offer, which rejects theirs and so needs the authority to answer.
export async function proposeResponsibility(caseId: string, stakeholderId: string, raw: unknown) {
  const input = proposalInput.parse(raw)
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  if (maintenanceCase.status === 'CLOSED_NO_ACTION') {
    throw new Error('Invalid maintenance status transition')
  }
  const { tenancy } = maintenanceCase
  const pending = maintenanceCase.responsibilityProposals.find((proposal) => proposal.status === 'PENDING')
  const counters = pending && proposalSide(pending.proposedById, tenancy) !== sideOf(role)
  if (counters && !mayAnswerFor(role, tenancy)) throw new Error('Maintenance case not found')
  const result = await db.$transaction(async (tx) => {
    const { maintenanceCase: current, role: currentRole } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    if (current.status === 'CLOSED_NO_ACTION') {
      throw new Error('Invalid maintenance status transition')
    }
    const currentTenancy = current.tenancy
    const currentPending = current.responsibilityProposals.find((proposal) => proposal.status === 'PENDING')
    const currentCounters = currentPending && proposalSide(currentPending.proposedById, currentTenancy) !== sideOf(currentRole)
    if (currentCounters && !mayAnswerFor(currentRole, currentTenancy)) throw new Error('Maintenance case not found')
    if (currentPending) {
      const closed = await tx.responsibilityProposal.updateMany({
        where: { id: currentPending.id, status: 'PENDING' },
        data: currentCounters
          ? { status: 'REJECTED', respondedById: stakeholderId, respondedAt: new Date() }
          : { status: 'SUPERSEDED' },
      })
      if (closed.count !== 1) throw new Error('Maintenance responsibility conflict')
    }
    const proposal = await tx.responsibilityProposal.create({
      data: { ...input, caseId, proposedById: stakeholderId },
    }).catch((error: unknown) => {
      // The partial unique index: someone else opened a proposal since we read the case.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new Error('Maintenance responsibility conflict')
      }
      throw error
    })
    const summary = describeProposal(input, currentTenancy.property.country)
    await tx.maintenanceEvent.create({
      data: {
        caseId, actorId: stakeholderId, kind: 'RESPONSIBILITY_PROPOSED', body: input.reason,
        metadata: { proposalId: proposal.id, summary, replaces: currentPending?.id ?? null, counter: Boolean(currentCounters) },
      },
    })
    await createNotificationRows(tx, notificationRows(currentTenancy, stakeholderId, {
      kind: 'MAINTENANCE_RESPONSIBILITY',
      words: (m) => ({
        title: current.title,
        body: m.notification.costProposed(m.party[sideOf(currentRole)], describeProposal(input, currentTenancy.property.country, m)),
      }),
      href: `/maintenance/${caseId}`,
    }))
    return { id: proposal.id }
  })
  scheduleNotificationDelivery(10)
  return result
}

/// Accept or reject is for the other side; withdraw is for the side that proposed.
/// Accepting replaces any earlier agreement, and a case nobody had acknowledged is
/// acknowledged by both sides agreeing on it.
export async function answerResponsibility(
  caseId: string,
  proposalId: string,
  stakeholderId: string,
  raw: unknown,
) {
  const input = proposalAnswerInput.parse(raw)
  const { maintenanceCase, role } = await authorizeMaintenanceCase(caseId, stakeholderId)
  const { tenancy } = maintenanceCase
  const proposal = maintenanceCase.responsibilityProposals.find((candidate) => candidate.id === proposalId)
  if (!proposal) throw new Error('Responsibility proposal not found')
  const ownSide = proposalSide(proposal.proposedById, tenancy) === sideOf(role)
  const permitted = input.decision === 'WITHDRAW' ? ownSide : !ownSide && mayAnswerFor(role, tenancy)
  if (!permitted) throw new Error('Responsibility proposal not found')
  if (proposal.status !== 'PENDING') throw new Error('Maintenance responsibility conflict')

  const now = new Date()
  const note = input.decision === 'WITHDRAW' ? null : input.note
  await db.$transaction(async (tx) => {
    const { maintenanceCase: current, role: currentRole } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    const currentTenancy = current.tenancy
    const currentProposal = current.responsibilityProposals.find((candidate) => candidate.id === proposalId)
    if (!currentProposal) throw new Error('Responsibility proposal not found')
    const currentOwnSide = proposalSide(currentProposal.proposedById, currentTenancy) === sideOf(currentRole)
    const currentPermitted = input.decision === 'WITHDRAW' ? currentOwnSide : !currentOwnSide && mayAnswerFor(currentRole, currentTenancy)
    if (!currentPermitted) throw new Error('Responsibility proposal not found')
    if (currentProposal.status !== 'PENDING') throw new Error('Maintenance responsibility conflict')
    if (input.decision !== 'WITHDRAW' && current.status === 'CLOSED_NO_ACTION') {
      throw new Error('Invalid maintenance status transition')
    }
    const acknowledges = input.decision === 'ACCEPT' && current.status === 'REPORTED'
    if (input.decision === 'ACCEPT') {
      await tx.responsibilityProposal.updateMany({
        where: { caseId, status: 'ACCEPTED' },
        data: { status: 'SUPERSEDED' },
      })
    }
    const answered = await tx.responsibilityProposal.updateMany({
      where: { id: proposalId, status: 'PENDING' },
      data: input.decision === 'WITHDRAW'
        ? { status: 'WITHDRAWN' }
        : {
            status: input.decision === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED',
            respondedById: stakeholderId, respondedAt: now, responseNote: note,
          },
    })
    if (answered.count !== 1) throw new Error('Maintenance responsibility conflict')
    await tx.maintenanceEvent.create({
      data: {
        caseId, actorId: stakeholderId,
        kind: input.decision === 'ACCEPT'
          ? 'RESPONSIBILITY_ACCEPTED'
          : input.decision === 'REJECT' ? 'RESPONSIBILITY_REJECTED' : 'RESPONSIBILITY_WITHDRAWN',
        body: note,
        metadata: { proposalId, summary: describeProposal(currentProposal, currentTenancy.property.country) },
      },
    })
    if (acknowledges) {
      await tx.maintenanceCase.update({
        where: { id: caseId },
        data: { status: 'ACKNOWLEDGED', acknowledgedAt: now },
      })
      await tx.maintenanceEvent.create({
        data: {
          caseId, actorId: stakeholderId, kind: 'STATUS_CHANGED',
          metadata: { from: 'REPORTED', to: 'ACKNOWLEDGED' },
        },
      })
    }
    await createNotificationRows(tx, notificationRows(currentTenancy, stakeholderId, {
      kind: 'MAINTENANCE_RESPONSIBILITY',
      words: (m) => ({
        title: current.title,
        body: input.decision === 'WITHDRAW'
          ? m.notification.costWithdrawn(m.party[sideOf(currentRole)])
          : input.decision === 'ACCEPT'
            ? m.notification.costAccepted(m.party[sideOf(currentRole)], describeProposal(currentProposal, currentTenancy.property.country, m))
            : m.notification.costRejected(m.party[sideOf(currentRole)], describeProposal(currentProposal, currentTenancy.property.country, m)),
      }),
      href: `/maintenance/${caseId}`,
    }))
  })
  scheduleNotificationDelivery(10)
}

/// The minor repair cap only prefills proposals, so either landlord-side party may set
/// it. The agent's authority to agree costs belongs to the landlord alone.
export async function updateTenancyTerms(tenancyId: string, stakeholderId: string, raw: unknown) {
  const input = tenancyTermsInput.parse(raw)
  const { role } = await authorizeTenancy(tenancyId, stakeholderId)
  if (input.minorRepairCap !== undefined && !canManage(role)) throw new Error('Tenancy not found')
  if (input.agentMayAgreeCosts !== undefined && role !== 'LANDLORD') throw new Error('Tenancy not found')
  if (input.defectWindowDays !== undefined && !canManage(role)) throw new Error('Tenancy not found')
  await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    const current = await tx.tenancy.findFirst({
      where: { id: tenancyId, AND: [tenancyScope(stakeholderId)] },
      select: {
        id: true,
        landlordId: true,
        tenantId: true,
        minorRepairCap: true,
        agentMayAgreeCosts: true,
        defectWindowDays: true,
      },
    })
    if (!current) throw new Error('Tenancy not found')
    const currentRole: TenancyRole =
      current.landlordId === stakeholderId
        ? 'LANDLORD'
        : current.tenantId === stakeholderId
          ? 'TENANT'
          : 'AGENT'
    if (input.minorRepairCap !== undefined && !canManage(currentRole)) throw new Error('Tenancy not found')
    if (input.agentMayAgreeCosts !== undefined && currentRole !== 'LANDLORD') throw new Error('Tenancy not found')
    if (input.defectWindowDays !== undefined && !canManage(currentRole)) throw new Error('Tenancy not found')
    if (input.defectWindowDays !== undefined) {
      await tx.$queryRaw`SELECT "id" FROM "Inspection" WHERE "tenancyId" = ${tenancyId} AND "kind" = 'CHECK_IN' ORDER BY "id" FOR UPDATE`
      const tenancy = await tx.tenancy.findUniqueOrThrow({ where: { id: tenancyId }, select: { tenantId: true, defectWindowDays: true } })
      const tenantSignature = await tx.signature.findFirst({
        where: { stakeholderId: tenancy.tenantId, inspection: { tenancyId, kind: 'CHECK_IN' } },
        select: { id: true },
      })
      if (tenantSignature && input.defectWindowDays !== tenancy.defectWindowDays) {
        throw new Error('The move-in defect window is fixed after the tenant signs')
      }
    }
    await tx.tenancy.update({ where: { id: tenancyId }, data: {
      ...input,
      ...(input.minorRepairCap !== undefined && (input.minorRepairCap === null
        ? current.minorRepairCap !== null
        : !current.minorRepairCap?.equals(input.minorRepairCap)) ? { minorRepairClause: Prisma.DbNull } : {}),
    } })
    const changes = fieldChanges(current, input, {
      minorRepairCap: 'Minor repair cap', agentMayAgreeCosts: 'Agent may agree costs', defectWindowDays: 'Defect window (days)',
    })
    if (changes.length) {
      await recordEvent(tx, { ...await tenancyPlace(tx, tenancyId), actorId: stakeholderId, kind: 'TENANCY_TERMS_CHANGED', summary: 'changed the tenancy terms', changes })
    }
  })
}

function evidenceExtension(mimeType: string) {
  return ({
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'video/mp4': 'mp4', 'application/pdf': 'pdf',
  } as Record<string, string>)[mimeType]
}

export async function requestMaintenanceEvidenceUpload(caseId: string, stakeholderId: string, raw: unknown) {
  const input = evidenceUploadInput.parse(raw)
  const { maintenanceCase } = await authorizeMaintenanceCase(caseId, stakeholderId)
  if (input.purpose === 'AFTER') {
    const visit = maintenanceCase.visits.find((candidate) => candidate.id === input.visitId)
    if (!visit?.completedAt) throw new Error('After evidence requires a completed visit')
  }
  const existing = await db.maintenanceEvidence.findUnique({ where: { clientId: input.clientId } })
  if (existing) {
    if (existing.caseId !== caseId) throw new Error('Maintenance case not found')
    return {
      alreadyRegistered: true,
      alreadyUploaded: true,
      evidenceId: existing.id,
      storagePath: existing.storagePath,
    }
  }
  const storagePath = `maintenance/${caseId}/${input.clientId}.${evidenceExtension(input.mimeType)}`
  if (await captureExists(storagePath)) return { storagePath, alreadyUploaded: true }
  const upload = await createUploadUrl(storagePath)
  return { storagePath, token: upload.token, signedUrl: upload.signedUrl }
}

export const MAINTENANCE_EVIDENCE_MAX_BYTES = 250_000_000

export function maintenanceEvidenceMagicMatches(bytes: Uint8Array, mimeType: string): boolean {
  const matchesAt = (signature: number[], offset = 0) =>
    bytes.length >= offset + signature.length &&
    signature.every((byte, index) => bytes[offset + index] === byte)
  if (mimeType === 'image/jpeg') return matchesAt([0xff, 0xd8, 0xff])
  if (mimeType === 'image/png') return matchesAt([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (mimeType === 'image/webp') return matchesAt([0x52, 0x49, 0x46, 0x46]) && matchesAt([0x57, 0x45, 0x42, 0x50], 8)
  if (mimeType === 'application/pdf') return matchesAt([0x25, 0x50, 0x44, 0x46, 0x2d])
  if (mimeType === 'video/mp4') return matchesAt([0x66, 0x74, 0x79, 0x70], 4)
  return false
}

export async function registerMaintenanceEvidence(caseId: string, stakeholderId: string, raw: unknown) {
  const input = evidenceInput.parse(raw)
  const { maintenanceCase } = await authorizeMaintenanceCase(caseId, stakeholderId)
  const ext = evidenceExtension(input.mimeType)
  const expectedPath = `maintenance/${caseId}/${input.clientId}.${ext}`
  if (input.storagePath !== expectedPath) throw new Error('Maintenance evidence path is invalid')

  const existingResult = (row: { id: string; caseId: string; storagePath: string; mimeType: string; annotations: unknown }) => {
    const validPath =
      row.storagePath === input.storagePath ||
      (row.storagePath.startsWith(`maintenance/${caseId}/verified-`) && row.mimeType === input.mimeType)
    if (row.caseId !== caseId || !validPath) {
      throw new Error('Maintenance case not found')
    }
    // A retry whose first response was lost. The phone sends any differing marks next.
    const stored = toAnnotations(row.annotations)
    const geometry = stored ? { w: stored.w, h: stored.h, marks: stored.marks } : null
    return { id: row.id, annotationsApplied: isDeepStrictEqual(geometry, input.annotations) }
  }
  const existing = await db.maintenanceEvidence.findUnique({ where: { clientId: input.clientId } })
  if (existing) return existingResult(existing)

  if (input.visitId && !maintenanceCase.visits.some((visit) => visit.id === input.visitId)) {
    throw new Error('Maintenance visit not found')
  }
  if (input.purpose === 'AFTER') {
    const visit = maintenanceCase.visits.find((candidate) => candidate.id === input.visitId)
    if (!visit?.completedAt) throw new Error('After evidence requires a completed visit')
  }

  const cleanupPath = (path: string) =>
    typeof removeCaptures === 'function' ? removeCaptures([path]).catch(() => undefined) : Promise.resolve()

  const info = await captureInfo(input.storagePath)
  if (!info || info.size <= 0) throw new Error('Maintenance evidence has not reached storage')
  if (info.size > MAINTENANCE_EVIDENCE_MAX_BYTES) {
    await cleanupPath(input.storagePath)
    throw new Error('Uploaded file exceeds the maximum allowed size.')
  }
  const headerBytes = await downloadCapturePrefix(input.storagePath, 64)
  if (!maintenanceEvidenceMagicMatches(headerBytes, input.mimeType)) {
    await cleanupPath(input.storagePath)
    throw new Error('Uploaded file does not match its declared type.')
  }

  let storedPath = input.storagePath
  let copiedFinalPath: string | null = null
  if (typeof copyCapture === 'function') {
    const finalPath = `maintenance/${caseId}/verified-${randomUUID()}.${ext}`
    await copyCapture(input.storagePath, finalPath, input.mimeType)
    storedPath = finalPath
    copiedFinalPath = finalPath
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const { maintenanceCase: current } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
      if (input.visitId && !current.visits.some((visit) => visit.id === input.visitId)) {
        throw new Error('Maintenance visit not found')
      }
      if (input.purpose === 'AFTER') {
        const visit = current.visits.find((candidate) => candidate.id === input.visitId)
        if (!visit?.completedAt) throw new Error('After evidence requires a completed visit')
      }
      if (await tx.storagePurge.findUnique({ where: { path: input.storagePath }, select: { id: true } })) {
        throw new Error('Maintenance evidence was deleted')
      }
      const inTx = await tx.maintenanceEvidence.findUnique({ where: { clientId: input.clientId } })
      if (inTx) return { outcome: existingResult(inTx), createdNew: false }
      const created = await tx.maintenanceEvidence.create({
        data: {
          ...input,
          storagePath: storedPath,
          sizeBytes: info.size,
          caseId,
          uploadedById: stakeholderId,
          annotations: evidenceAnnotations(input.annotations, input.mimeType, stakeholderId),
        },
      })
      return { outcome: { id: created.id, annotationsApplied: true }, createdNew: true }
    })
    if (result.createdNew && copiedFinalPath) {
      await cleanupPath(input.storagePath)
    } else if (!result.createdNew && copiedFinalPath) {
      await cleanupPath(copiedFinalPath)
    }
    return result.outcome
  } catch (error) {
    if (copiedFinalPath) {
      await cleanupPath(copiedFinalPath)
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await db.maintenanceEvidence.findUnique({ where: { clientId: input.clientId } })
      if (raced) return existingResult(raced)
    }
    throw error
  }
}

/// Only the person who took a photo marks it. Reports and updates that already used it
/// keep the marks they copied, so a later change never rewrites what was published.
export async function annotateMaintenanceEvidence(
  caseId: string,
  evidenceId: string,
  stakeholderId: string,
  raw: unknown,
) {
  const input = evidenceAnnotationsInput.parse(raw)
  const { maintenanceCase } = await authorizeMaintenanceCase(caseId, stakeholderId)
  await db.$transaction(async (tx) => {
    const { maintenanceCase: current } = await lockMaintenanceCase(tx, caseId, stakeholderId, maintenanceCase.tenancyId)
    const evidence = current.evidence.find((item) =>
      item.id === evidenceId && item.uploadedById === stakeholderId)
    if (!evidence) throw new Error('Maintenance evidence not found')
    await tx.maintenanceEvidence.update({
      where: { id: evidence.id },
      data: { annotations: evidenceAnnotations(input.annotations, evidence.mimeType, stakeholderId) },
    })
  })
  return { ok: true }
}

export async function listPropertyAssets(propertyId: string, stakeholderId: string) {
  const property = await db.property.findFirst({
    where: { id: propertyId, tenancies: { some: tenancyScope(stakeholderId) } },
    select: { id: true },
  })
  if (!property) throw new Error('Property not found')
  const casesWhere: Prisma.MaintenanceCaseWhereInput = { tenancy: tenancyScope(stakeholderId) }
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
  const assets = await db.propertyAsset.findMany({
    where: { propertyId, active: true },
    orderBy: { name: 'asc' },
    include: {
      maintenanceCases: {
        where: casesWhere,
        select: { id: true, status: true, createdAt: true, visits: { where: { completedAt: { gte: since } }, select: { id: true } } },
      },
    },
  })
  return assets.map((asset) => ({
    id: asset.id, name: asset.name, category: asset.category,
    roomLabel: asset.roomLabel, identifier: asset.identifier,
    repairVisitsLast365Days: asset.maintenanceCases.reduce((sum, item) => sum + item.visits.length, 0),
    cases: asset.maintenanceCases.map((item) => ({ id: item.id, status: item.status, createdAt: item.createdAt.toISOString() })),
  }))
}

export async function listServiceProviders(categoryFilter?: string, postalSector?: string) {
  const parsedCategory = z.enum(['PLUMBING', 'LOCKSMITH']).optional().parse(categoryFilter || undefined)
  const providers = await db.serviceProvider.findMany({
    where: {
      active: true,
      category: parsedCategory,
      ...(postalSector ? { OR: [{ serviceAreas: { has: postalSector } }, { serviceAreas: { has: 'ALL' } }] } : {}),
    },
    orderBy: { name: 'asc' },
  })
  return {
    emergency: { police: '999', fireAmbulance: '995', source: 'https://www.gov.sg/contact-us/', checkedAt: '2026-10-10' },
    disclaimer: 'Kivilo lists contacts only and does not guarantee availability, pricing, or workmanship.',
    providers: providers.map((provider) => ({
      id: provider.id, name: provider.name, category: provider.category,
      phone: provider.phone, whatsapp: provider.whatsapp,
      serviceAreas: provider.serviceAreas, hours: provider.hours,
      lastVerifiedAt: provider.lastVerifiedAt.toISOString(),
    })),
  }
}

export async function listNotifications(stakeholderId: string) {
  const notifications = await db.notification.findMany({
    where: notificationScope(stakeholderId), orderBy: { createdAt: 'desc' }, take: 100,
  })
  return notifications.map((item) => ({
    id: item.id, kind: item.kind, title: item.title, body: item.body, href: item.href,
    readAt: item.readAt?.toISOString() ?? null, createdAt: item.createdAt.toISOString(),
  }))
}

export async function markNotificationRead(notificationId: string, stakeholderId: string) {
  const result = await db.notification.updateMany({
    where: { id: notificationId, AND: [notificationScope(stakeholderId)] },
    data: { readAt: new Date() },
  })
  if (result.count === 0) throw new Error('Notification not found')
}

export async function createPropertyAsset(
  propertyId: string,
  stakeholderId: string,
  raw: unknown,
) {
  const input = z.object({
    name: z.string().trim().min(1).max(120),
    category: z.enum(['APPLIANCE', 'FIXTURE', 'FURNITURE', 'SURFACE', 'SYSTEM', 'OTHER']),
    roomLabel: z.string().trim().max(120).nullable().default(null),
    identifier: z.string().trim().max(250).nullable().default(null),
    inspectionItemId: z.string().min(1).nullable().default(null),
  }).parse(raw)
  const managerTenancies = await db.tenancy.findMany({
    where: {
      propertyId,
      property: { trashedAt: null },
      OR: [{ landlordId: stakeholderId }, actsAsAgent(stakeholderId)],
    },
    select: { id: true, landlordId: true },
  })
  if (managerTenancies.length === 0) throw new Error('Property not found')
  const tenancyScopeForItem: Prisma.TenancyWhereInput = managerTenancies.some(
    (tenancy) => tenancy.landlordId === stakeholderId,
  )
    ? { propertyId }
    : { AND: [{ propertyId }, actsAsAgent(stakeholderId)] }
  let targetInspection: { id: string; tenancyId: string } | undefined
  if (input.inspectionItemId) {
    const item = await db.inspectionItem.findFirst({
      where: { id: input.inspectionItemId, room: { inspection: { tenancy: tenancyScopeForItem } } },
      select: { editedByHuman: true, room: { select: { inspection: { select: { id: true, tenancyId: true, status: true } } } } },
    })
    if (!item) throw new Error('Inspection item not found')
    if (!item.editedByHuman) throw new Error('Only a human-reviewed inspection item can be linked')
    if (['AWAITING_SIGNATURE', 'COMPLETED'].includes(item.room.inspection.status)) {
      throw new Error('This report has been sent for signature and can no longer be changed')
    }
    targetInspection = item.room.inspection
  }
  return db.$transaction(async (tx) => {
    await lockAgencyTenancy(targetInspection?.tenancyId ?? managerTenancies[0].id, tx)
    if (!await tx.tenancy.findFirst({ where: {
      propertyId, property: { trashedAt: null }, OR: [{ landlordId: stakeholderId }, actsAsAgent(stakeholderId)],
    }, select: { id: true } })) throw new Error('Property not found')
    if (targetInspection) await tx.$queryRaw`SELECT "id" FROM "Inspection" WHERE "id" = ${targetInspection.id} FOR UPDATE`
    const asset = await tx.propertyAsset.create({
      data: { propertyId, name: input.name, category: input.category, roomLabel: input.roomLabel, identifier: input.identifier },
    })
    if (input.inspectionItemId) {
      const linked = await tx.inspectionItem.updateMany({
        where: {
          id: input.inspectionItemId,
          editedByHuman: true,
          room: {
            inspection: {
              tenancy: tenancyScopeForItem,
              status: { notIn: ['AWAITING_SIGNATURE', 'COMPLETED'] },
            },
          },
        },
        data: { propertyAssetId: asset.id },
      })
      if (linked.count !== 1) throw new Error('Inspection item not found')
    }
    await recordEvent(tx, {
      propertyId, tenancyId: targetInspection?.tenancyId ?? null, inspectionId: targetInspection?.id ?? null,
      actorId: stakeholderId, kind: 'ASSET_ADDED', summary: `added ${asset.name} to the appliance register`,
    })
    return { id: asset.id }
  })
}

const assetDetailsInput = z.object({
  action: z.literal('update'),
  name: z.string().trim().min(1).max(120),
  category: z.enum(['APPLIANCE', 'FIXTURE', 'FURNITURE', 'SURFACE', 'SYSTEM', 'OTHER']),
  roomLabel: z.preprocess(
    (value) => typeof value === 'string' ? value.trim() || null : value,
    z.string().max(120).nullable(),
  ),
  identifier: z.preprocess(
    (value) => typeof value === 'string' ? value.trim() || null : value,
    z.string().max(250).nullable(),
  ),
})

export async function updatePropertyAsset(
  propertyId: string,
  assetId: string,
  stakeholderId: string,
  raw: unknown,
) {
  const input = z.discriminatedUnion('action', [
    assetDetailsInput,
    z.object({ action: z.literal('retire') }),
  ]).parse(raw)
  const managerTenancy = await db.tenancy.findFirst({
    where: {
      propertyId,
      property: { trashedAt: null },
      OR: [{ landlordId: stakeholderId }, actsAsAgent(stakeholderId)],
    },
    select: { id: true },
  })
  if (!managerTenancy) throw new Error('Property asset not found')

  return db.$transaction(async (tx) => {
    await lockAgencyTenancy(managerTenancy.id, tx)
    const authorized = await tx.tenancy.findFirst({
      where: {
        propertyId,
        property: { trashedAt: null },
        OR: [{ landlordId: stakeholderId }, actsAsAgent(stakeholderId)],
      },
      select: { id: true },
    })
    if (!authorized) throw new Error('Property asset not found')
    await tx.$queryRaw`SELECT "id" FROM "PropertyAsset" WHERE "id" = ${assetId} FOR UPDATE`
    const asset = await tx.propertyAsset.findFirst({
      where: { id: assetId, propertyId, active: true },
    })
    if (!asset) throw new Error('Property asset not found')

    if (input.action === 'retire') {
      await tx.propertyAsset.update({ where: { id: assetId }, data: { active: false } })
      await recordEvent(tx, {
        propertyId, tenancyId: authorized.id, inspectionId: null,
        actorId: stakeholderId, kind: 'ASSET_RETIRED',
        summary: `retired ${asset.name} from the appliance register`,
      })
      return { ok: true }
    }

    const changes = fieldChanges(asset, input, {
      name: 'Asset name', category: 'Category', roomLabel: 'Room', identifier: 'Make, model or serial',
    })
    if (changes.length) {
      await tx.propertyAsset.update({ where: { id: assetId }, data: {
        name: input.name,
        category: input.category,
        roomLabel: input.roomLabel,
        identifier: input.identifier,
      } })
      await recordEvent(tx, {
        propertyId, tenancyId: authorized.id, inspectionId: null,
        actorId: stakeholderId, kind: 'ASSET_CHANGED',
        summary: `changed ${asset.name} in the appliance register`, changes,
      })
    }
    return { ok: true }
  })
}
