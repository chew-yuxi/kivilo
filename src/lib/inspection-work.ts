import type { InspectionStatus, Prisma } from '@/generated/prisma'
import { actsAsAgent, inspectionScope } from '@/lib/auth'

export type InspectionWorkFilters = {
  agencyId?: string
  personal?: boolean
  assigneeId?: string
  mine?: boolean
  state?: 'active' | 'archived'
  status?: InspectionStatus
}

// Filters only narrow the shared authorization boundary. Agency membership lets a
// person select a workspace; it never exposes other agents' assigned work by itself.
export function inspectionWorkScope(actorId: string, filters: InspectionWorkFilters = {}): Prisma.InspectionWhereInput {
  const and: Prisma.InspectionWhereInput[] = [inspectionScope(actorId), {
    tenancy: { property: { trashedAt: null, archivedAt: filters.state === 'archived' ? { not: null } : null } },
  }]
  if (filters.agencyId) and.push({ tenancy: {
    agencyId: filters.agencyId, agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } },
  } })
  if (filters.personal) and.push({ tenancy: { agencyId: null } })
  if (filters.mine ?? !filters.agencyId) and.push({ OR: [
    { tenancy: { agentId: actorId } },
    { tenancy: { collaborators: { some: { stakeholderId: actorId } } } },
    { accessGrants: { some: { stakeholderId: actorId } } },
  ] })
  if (filters.assigneeId) and.push({ tenancy: { agentId: filters.assigneeId } })
  if (filters.status) and.push({ status: filters.status })
  return { AND: and }
}

/// Same workspace narrowing as `inspectionWorkScope`, for ongoing tenancies that may
/// not have any check-in or check-out report yet.
export function tenancyWorkScope(
  actorId: string,
  filters: Omit<InspectionWorkFilters, 'status'> = {},
): Prisma.TenancyWhereInput {
  const and: Prisma.TenancyWhereInput[] = [
    actsAsAgent(actorId),
    { property: { trashedAt: null, archivedAt: filters.state === 'archived' ? { not: null } : null } },
  ]
  if (filters.agencyId) and.push({
    agencyId: filters.agencyId,
    agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } },
  })
  if (filters.personal) and.push({ agencyId: null })
  if (filters.mine ?? !filters.agencyId) and.push({ OR: [
    { agentId: actorId },
    { collaborators: { some: { stakeholderId: actorId } } },
  ] })
  if (filters.assigneeId) and.push({ agentId: filters.assigneeId })
  return { AND: and }
}

/// The same workspace narrowing for tenancy-level work (repairs, documents), where an
/// exact inspection grant has no part: the lead and collaborators, or the chosen team.
export function workspaceTenancies(actorId: string, filters: Pick<InspectionWorkFilters, 'agencyId' | 'personal'> = {}): Prisma.TenancyWhereInput {
  const and: Prisma.TenancyWhereInput[] = [{ property: { archivedAt: null } }]
  if (filters.agencyId) and.push({
    agencyId: filters.agencyId, agency: { members: { some: { stakeholderId: actorId, status: 'ACTIVE' } } },
  })
  if (filters.personal) and.push({ agencyId: null })
  if (!filters.agencyId) and.push({ OR: [{ agentId: actorId }, { collaborators: { some: { stakeholderId: actorId } } }] })
  return { AND: and }
}
