import type { Prisma, Stakeholder } from '@/generated/prisma'
import { db } from '@/lib/db'
import { subscriptionIsLive } from '@/lib/plan'
import { FREE_STORAGE_BYTES, PRO_STORAGE_BYTES_PER_SEAT } from '@/lib/plan-limits'

export class StorageQuotaError extends Error {
  readonly code = 'storage_quota_exceeded' as const

  constructor(message: string) {
    super(message)
    this.name = 'StorageQuotaError'
  }
}

export type WorkspaceStorageUsage = {
  usedBytes: number
  limitBytes: number
  remainingBytes: number
  plan: 'FREE' | 'PRO'
  seats: number
}

function workspacePropertyFilter(
  agent: Pick<Stakeholder, 'id' | 'teamId'> | null,
  agencyId?: string | null,
): Prisma.PropertyWhereInput {
  if (agencyId) {
    return {
      trashedAt: null,
      OR: [{ agencyId }, { tenancies: { some: { agencyId } } }],
    }
  }
  if (!agent) throw new Error('Billing workspace requires an agency or agent')
  const ownerTenancy: Prisma.TenancyWhereInput = agent.teamId
    ? { agencyId: null, agent: { teamId: agent.teamId } }
    : { agencyId: null, agentId: agent.id }
  const ownerProperty: Prisma.PropertyWhereInput = agent.teamId
    ? { agencyId: null, tenancies: { none: {} }, createdBy: { teamId: agent.teamId } }
    : { agencyId: null, tenancies: { none: {} }, createdById: agent.id }
  return {
    trashedAt: null,
    OR: [{ tenancies: { some: ownerTenancy } }, ownerProperty],
  }
}

export async function workspaceStorageUsage(
  agent: Pick<Stakeholder, 'id' | 'teamId'> | null,
  agencyId?: string | null,
  client: Prisma.TransactionClient = db,
): Promise<WorkspaceStorageUsage> {
  const propertyFilter = workspacePropertyFilter(agent, agencyId)
  const [subscription, captures, documents, floorPlans, marketing] = await Promise.all([
    client.subscription.findUnique({
      where: agencyId
        ? { agencyId }
        : agent?.teamId
          ? { teamId: agent.teamId }
          : { stakeholderId: agent!.id },
    }),
    client.capture.aggregate({
      _sum: { sizeBytes: true },
      where: { room: { inspection: { tenancy: { property: propertyFilter } } } },
    }),
    client.supportingDocumentFile.aggregate({
      _sum: { byteSize: true },
      where: {
        submittedAt: { not: null },
        request: { tenancy: { property: propertyFilter } },
      },
    }),
    client.propertyFloorPlan.aggregate({
      _sum: { byteSize: true },
      where: {
        submittedAt: { not: null },
        property: propertyFilter,
      },
    }),
    client.marketingAsset.aggregate({
      _sum: { sizeBytes: true },
      where: { property: propertyFilter },
    }),
  ])

  const pro = subscription !== null && subscriptionIsLive(subscription)
  const plan: 'FREE' | 'PRO' = pro ? 'PRO' : 'FREE'
  const seats = pro ? Math.max(1, subscription.seats) : 1

  const usedBytes =
    (captures._sum.sizeBytes ?? 0) +
    (documents._sum.byteSize ?? 0) +
    (floorPlans._sum.byteSize ?? 0) +
    (marketing._sum.sizeBytes ?? 0)

  const limitBytes = plan === 'PRO' ? seats * PRO_STORAGE_BYTES_PER_SEAT : FREE_STORAGE_BYTES
  return {
    usedBytes,
    limitBytes,
    remainingBytes: Math.max(0, limitBytes - usedBytes),
    plan,
    seats,
  }
}

export async function assertWithinStorageQuota(
  agent: Pick<Stakeholder, 'id' | 'teamId'> | null,
  agencyId: string | null,
  additionalBytes = 0,
  client: Prisma.TransactionClient = db,
): Promise<WorkspaceStorageUsage> {
  const usage = await workspaceStorageUsage(agent, agencyId, client)
  if (usage.usedBytes + Math.max(0, additionalBytes) > usage.limitBytes) {
    const proGib = Math.round(PRO_STORAGE_BYTES_PER_SEAT / (1024 * 1024 * 1024))
    throw new StorageQuotaError(
      `Workspace storage limit reached. Delete unused media or upgrade to Pro for ${proGib} GB per seat.`,
    )
  }
  return usage
}
