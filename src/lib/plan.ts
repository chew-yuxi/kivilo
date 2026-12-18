import { db } from '@/lib/db'
import type { Prisma, Stakeholder, Subscription } from '@/generated/prisma'
import {
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT,
} from '@/lib/plan-limits'
export {
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  PRO_ACTIVE_PROPERTIES_PER_SEAT,
  PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT,
} from '@/lib/plan-limits'

/// What a plan allows, decided here and nowhere else. A plan belongs to a workspace: the
/// agent's team, or the agent alone when they are on none. The Subscription row records
/// what was bought; this file decides what that means.
///
/// The limit is on active properties, not on everything ever made, so an agent is not
/// punished for their history: a property stops counting once its tenancy has ended or
/// its check-out is complete. Nothing is ever locked when a workspace is over its limit,
/// which happens on a downgrade; it only cannot add another property.

/// Stripe keeps a subscription `past_due` while it retries the card, and the agent keeps
/// Pro through those retries. `comped` is ours, for a plan set by `pnpm plan:set`.
const LIVE_STATUSES = ['active', 'trialing', 'past_due', 'comped']
export const STRIPE_RENEWAL_GRACE_MS = 24 * 3_600_000

export function isLive(status: string) {
  return LIVE_STATUSES.includes(status)
}

type SubscriptionState = Pick<Subscription, 'status' | 'googlePlayPurchaseId' | 'currentPeriodEnd'> &
  Partial<Pick<Subscription, 'applePurchaseId' | 'airwallexSubscriptionId'>>

/// Google cancellation preserves the paid period; expiry is enforced locally even if
/// a notification is delayed. Stripe and Airwallex renewals get a 24h webhook grace after currentPeriodEnd.
export function subscriptionIsLive(subscription: SubscriptionState, now = new Date()) {
  if (subscription.applePurchaseId) return ['APPLE_ACTIVE', 'APPLE_CANCELED', 'APPLE_GRACE_PERIOD', 'APPLE_RETIRED'].includes(subscription.status) &&
    !!subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
  if (subscription.googlePlayPurchaseId) {
    return ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED']
      .includes(subscription.status) && !!subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
  }
  if (subscription.airwallexSubscriptionId) {
    const liveAirwallex = ['AIRWALLEX_ACTIVE', 'AIRWALLEX_IN_TRIAL', 'AIRWALLEX_PAST_DUE', 'active', 'past_due'].includes(subscription.status)
    if (!liveAirwallex) return false
    if (!subscription.currentPeriodEnd) return false
    return subscription.currentPeriodEnd.getTime() + STRIPE_RENEWAL_GRACE_MS > now.getTime()
  }
  if (subscription.status === 'comped') return true
  if (!isLive(subscription.status)) return false
  if (!subscription.currentPeriodEnd) return true
  return subscription.currentPeriodEnd.getTime() + STRIPE_RENEWAL_GRACE_MS > now.getTime()
}

/// A suspended/paused Play subscription can resume billing without another purchase.
/// Keep it with its provider until Google confirms it has ended.
export function subscriptionCanResume(subscription: SubscriptionState, now = new Date()) {
  if (subscription.status === 'comped') return false
  if (subscription.applePurchaseId) return ['APPLE_CANCELED', 'APPLE_RETIRED'].includes(subscription.status)
    ? !!subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
    : ['APPLE_ACTIVE', 'APPLE_GRACE_PERIOD', 'APPLE_BILLING_RETRY'].includes(subscription.status)
  if (subscription.airwallexSubscriptionId) {
    if (['AIRWALLEX_CANCELLED', 'AIRWALLEX_EXPIRED', 'canceled'].includes(subscription.status)) return false
    return ['AIRWALLEX_ACTIVE', 'AIRWALLEX_IN_TRIAL', 'AIRWALLEX_PAST_DUE', 'AIRWALLEX_UNPAID', 'active', 'past_due'].includes(subscription.status)
  }
  if (!subscription.googlePlayPurchaseId) return isLive(subscription.status)
  if (['SUBSCRIPTION_STATE_EXPIRED', 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'].includes(subscription.status)) return false
  if (subscription.status === 'SUBSCRIPTION_STATE_CANCELED') return !!subscription.currentPeriodEnd && subscription.currentPeriodEnd > now
  return true
}

/// An explicit team is an operational Agency. Omitted context retains the response
/// older app builds expect; explicit null is the Personal view in current clients.
export function workspaceKey(agent: Pick<Stakeholder, 'id' | 'teamId'>, agencyId?: string | null) {
  return agencyId ? { agencyId } : agent.teamId ? { teamId: agent.teamId } : { stakeholderId: agent.id }
}

export async function resolveBillingWorkspace(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  agencyId?: string | null,
  client: Prisma.TransactionClient = db,
) {
  if (agencyId) {
    const membership = await client.agencyMembership.findFirst({
      where: { agencyId, stakeholderId: agent.id, status: 'ACTIVE' },
      include: { agency: { select: { name: true, _count: { select: { members: { where: { status: 'ACTIVE' } } } } } } },
    })
    if (!membership) throw new Error('Team not found')
    return {
      where: { agencyId }, kind: 'agency' as const, id: agencyId,
      workspaceKey: `agency:${agencyId}`, lockKey: `billing:agency:${agencyId}`,
      canManage: membership.role !== 'AGENT', seatsNeeded: membership.agency._count.members,
      teamName: membership.agency.name,
    }
  }
  if (agent.teamId) {
    const team = await client.team.findUniqueOrThrow({
      where: { id: agent.teamId }, select: { name: true, _count: { select: { members: true } } },
    })
    return {
      where: { teamId: agent.teamId }, kind: 'team' as const, id: agent.teamId,
      workspaceKey: `team:${agent.teamId}`, lockKey: `billing:team:${agent.teamId}`,
      canManage: true, seatsNeeded: team._count.members, teamName: team.name,
    }
  }
  return {
    where: { stakeholderId: agent.id }, kind: 'stakeholder' as const, id: agent.id,
    workspaceKey: `stakeholder:${agent.id}`, lockKey: `billing:stakeholder:${agent.id}`,
    canManage: true, seatsNeeded: 1, teamName: null,
  }
}

/// Team work belongs to the team's pool regardless of who leads it. Personal work
/// belongs to its lead's personal or legacy billing-group pool. Sharing never charges
/// a collaborator's plan. Old unfiltered clients keep their aggregate usage response.
function activeTenancy(agent: Pick<Stakeholder, 'id' | 'teamId'>, agencyId?: string | null): Prisma.TenancyWhereInput {
  return {
    AND: [
      agencyId ? { agencyId } : {
        ...(agencyId === null && { agencyId: null }),
        ...(agent.teamId ? { agent: { teamId: agent.teamId } } : { agentId: agent.id }),
      },
      { endDate: { gte: new Date() } },
      { property: { trashedAt: null, archivedAt: null } },
      { inspections: { none: { kind: 'CHECK_OUT', status: 'COMPLETED' } } },
    ],
  }
}

/// Standalone pre-lease/marketing properties without any tenancy yet also consume a
/// workspace slot until archived, trashed, or converted into a tenancy.
function activeStandaloneProperty(agent: Pick<Stakeholder, 'id' | 'teamId'>, agencyId?: string | null): Prisma.PropertyWhereInput {
  return {
    trashedAt: null,
    archivedAt: null,
    tenancies: { none: {} },
    ...(agencyId
      ? { agencyId }
      : {
          ...(agencyId === null && { agencyId: null }),
          ...(agent.teamId ? { createdBy: { teamId: agent.teamId } } : { createdById: agent.id }),
        }),
  }
}

function activeWorkspaceProperty(agent: Pick<Stakeholder, 'id' | 'teamId'>, agencyId?: string | null): Prisma.PropertyWhereInput {
  return {
    OR: [
      { tenancies: { some: activeTenancy(agent, agencyId) } },
      activeStandaloneProperty(agent, agencyId),
    ],
  }
}

/// Counts active properties across an agent's Personal pool plus all Free Teams they own
/// or manage, so creating multiple Free Teams cannot multiply the Free active-property allowance.
async function freeOwnerActiveProperties(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  client: Prisma.TransactionClient,
  now = new Date(),
): Promise<number> {
  if (agent.teamId) {
    return client.property.count({ where: activeWorkspaceProperty(agent, null) })
  }
  const managedAgencies = await client.agencyMembership.findMany({
    where: { stakeholderId: agent.id, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } },
    select: { agencyId: true, agency: { select: { subscription: true } } },
  })
  const freeAgencyIds = managedAgencies
    .filter(({ agency }) => !agency.subscription || !subscriptionIsLive(agency.subscription, now))
    .map(({ agencyId }) => agencyId)

  const scopes: Prisma.PropertyWhereInput[] = [activeWorkspaceProperty(agent, null)]
  for (const freeAgencyId of freeAgencyIds) {
    scopes.push(activeWorkspaceProperty(agent, freeAgencyId))
  }
  return client.property.count({ where: { OR: scopes } })
}

export async function workspacePlan(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  agencyId?: string | null,
  client: Prisma.TransactionClient = db,
) {
  const target = await resolveBillingWorkspace(agent, agencyId, client)
  const [subscription, workspaceActive] = await Promise.all([
    client.subscription.findUnique({
      where: target.where,
      include: { managedBy: { select: { id: true, name: true } } },
    }),
    client.property.count({ where: activeWorkspaceProperty(agent, agencyId) }),
  ])

  const pro = subscription !== null && subscriptionIsLive(subscription)
  // Share the Free property cap across Personal and Free Teams owned or managed by
  // the workspace's active owners (and managers), even when an AGENT acts in a Free Team.
  let active = workspaceActive
  if (!pro) {
    if (target.kind === 'stakeholder' && !agent.teamId) {
      active = Math.max(active, await freeOwnerActiveProperties(agent, client))
    } else if (target.kind === 'agency') {
      const holders = new Map<string, Pick<Stakeholder, 'id' | 'teamId'>>()
      if (!agent.teamId && target.canManage) {
        holders.set(agent.id, agent)
      }
      const owners = await client.agencyMembership.findMany({
        where: { agencyId: target.id, status: 'ACTIVE', role: 'OWNER' },
        select: { stakeholder: { select: { id: true, teamId: true } } },
      })
      for (const row of owners) {
        if (row.stakeholder && !row.stakeholder.teamId) {
          holders.set(row.stakeholder.id, row.stakeholder)
        }
      }
      for (const holder of holders.values()) {
        active = Math.max(active, await freeOwnerActiveProperties(holder, client))
      }
    }
  }
  const seats = pro ? subscription.seats : 1
  return {
    plan: pro ? ('PRO' as const) : ('FREE' as const),
    seats,
    unlimitedProperties: pro,
    limit: pro ? Math.max(active, seats * PRO_LEGACY_PROPERTY_LIMIT_PER_SEAT) : FREE_ACTIVE_PROPERTIES,
    active,
    team: target.teamName ? { name: target.teamName } : null,
    workspace: { kind: target.kind, id: target.id, name: target.teamName ?? 'Personal' },
    agencyId: agencyId ?? null,
    seatsNeeded: target.seatsNeeded,
    needsMoreSeats: pro && target.kind === 'agency' && target.seatsNeeded > subscription.seats,
    // Retain an ended subscription so its payer can still manage invoices or renew, while
    // allowing active owners/managers to take over billing once an old subscription has ended.
    subscription,
    isManager: target.canManage && (!subscription || !subscriptionCanResume(subscription) || !subscription.managedById || subscription.managedById === agent.id),
  }
}

/// Room evidence is billed to the tenancy's team or personal lead, including when
/// a collaborator conducts the inspection.
export async function canRecordTenancyVideo(tenancyId: string, client: Prisma.TransactionClient = db) {
  const { agencyId, agent } = await client.tenancy.findUniqueOrThrow({
    where: { id: tenancyId },
    select: { agencyId: true, agent: { select: { id: true, teamId: true } } },
  })
  const where = agencyId ? { agencyId } : agent && workspaceKey(agent)
  if (!where) return false
  const subscription = await client.subscription.findUnique({ where })
  return subscription !== null && subscriptionIsLive(subscription)
}

export async function assertCanAddProperty(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  agencyId: string | null = null,
  client: Prisma.TransactionClient = db,
  existingPropertyId?: string,
) {
  // Serialize concurrent property creations against every affected billing quota key
  // in deterministic sorted order (guards against parallel Personal + Free-Team TOCTOU races).
  if ('$executeRaw' in client && typeof client.$executeRaw === 'function') {
    const quotaKeys = new Set<string>()
    if (agencyId) {
      quotaKeys.add(`property-quota:agency:${agencyId}`)
      if (!agent.teamId) {
        quotaKeys.add(`property-quota:stakeholder:${agent.id}`)
      }
      const owners = await client.agencyMembership.findMany({
        where: { agencyId, status: 'ACTIVE', role: 'OWNER' },
        select: { stakeholderId: true },
      })
      for (const owner of owners) {
        if (owner.stakeholderId) {
          quotaKeys.add(`property-quota:stakeholder:${owner.stakeholderId}`)
        }
      }
    } else if (agent.teamId) {
      quotaKeys.add(`property-quota:team:${agent.teamId}`)
    } else {
      quotaKeys.add(`property-quota:stakeholder:${agent.id}`)
      const managed = await client.agencyMembership.findMany({
        where: { stakeholderId: agent.id, status: 'ACTIVE', role: { in: ['OWNER', 'MANAGER'] } },
        select: { agencyId: true },
      })
      for (const row of managed) {
        if (row.agencyId) {
          quotaKeys.add(`property-quota:agency:${row.agencyId}`)
        }
      }
    }
    for (const quotaKey of [...quotaKeys].sort()) {
      await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${quotaKey}, 0))`
    }
  }
  // A renewal or assignment can reuse a property already in this pool. Only an
  // increase in active properties consumes another place.
  if (existingPropertyId && await client.property.findFirst({
    where: { id: existingPropertyId, ...activeWorkspaceProperty(agent, agencyId) }, select: { id: true },
  })) return
  const { active, limit, unlimitedProperties, needsMoreSeats } = await workspacePlan(agent, agencyId, client)
  if ((!unlimitedProperties && active >= limit) || needsMoreSeats) throw new Error('Plan limit reached')
}

/// Client checks this agent may still start in this workspace: null on Pro with enough seats,
/// or on Free, what is left of the agent's own allowance, counted across workspaces.
export async function clientChecksLeft(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  agencyId: string | null = null,
  client: Prisma.TransactionClient = db,
) {
  const { plan, needsMoreSeats } = await workspacePlan(agent, agencyId, client)
  if (plan === 'PRO' && !needsMoreSeats) return null
  const used = await client.cddCase.count({ where: { agentId: agent.id } })
  return Math.max(0, FREE_CLIENT_CHECKS - used)
}

/// True when the agent is an active member of any Pro team whose purchased seats cover
/// its active member count (used for standalone client checks before a tenancy exists).
export async function hasActiveProTeam(
  agentId: string,
  client: Prisma.TransactionClient = db,
  now = new Date(),
): Promise<boolean> {
  const memberships = await client.agencyMembership.findMany({
    where: { stakeholderId: agentId, status: 'ACTIVE' },
    select: {
      agency: {
        select: {
          subscription: true,
          _count: { select: { members: { where: { status: 'ACTIVE' } } } },
        },
      },
    },
  })
  return memberships.some(({ agency }) => {
    const sub = agency.subscription
    return sub !== null && subscriptionIsLive(sub, now) && sub.seats >= agency._count.members
  })
}

export async function assertCanStartClientChecks(
  agent: Pick<Stakeholder, 'id' | 'teamId'>,
  agencyId: string | null,
  wanted: number,
  client: Prisma.TransactionClient,
) {
  // Serializes one agent's starts, so two at once cannot both take the last free check.
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`client-checks:${agent.id}`}))`
  const left = await clientChecksLeft(agent, agencyId, client)
  if (left !== null && left < wanted) throw new Error('Client check limit reached')
}
