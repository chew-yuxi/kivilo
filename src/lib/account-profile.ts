import { z } from 'zod'
import { db } from '@/lib/db'
import { tenancyScope } from '@/lib/auth'
import { homeContexts } from '@/lib/home-tasks'
import type { Stakeholder } from '@/generated/prisma'

export const accountProfileInput = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(120).optional(),
  phone: z.string().trim().max(40).transform((value) => value || null).nullable().optional(),
  country: z.enum(['SG', 'MY']).optional(),
}).strict()

/// The account as the native client knows it: what `GET /api/v1/me` answers, and what
/// setting the country answers with, so the app keeps one saved copy either way.
export async function accountProfile(stakeholder: Stakeholder) {
  const [tenancies, teamMember, contexts] = await Promise.all([
    db.tenancy.findMany({
      where: tenancyScope(stakeholder.id),
      select: { id: true, landlordId: true, tenantId: true, agentId: true },
    }),
    db.agencyMembership.findFirst({
      where: { stakeholderId: stakeholder.id, status: 'ACTIVE' },
      select: { id: true },
    }),
    homeContexts(stakeholder.id),
  ])
  const roles = [...new Set(tenancies.map((tenancy) =>
    tenancy.landlordId === stakeholder.id
      ? 'LANDLORD'
      : tenancy.tenantId === stakeholder.id
        ? 'TENANT'
        : 'AGENT',
  ))]
  // Team members need their workspace even before their first assignment. This is
  // navigation metadata; every property still goes through the shared scopes.
  if (teamMember && !roles.includes('AGENT')) roles.push('AGENT')
  if (contexts.landlord && !roles.includes('LANDLORD')) roles.push('LANDLORD')
  return {
    id: stakeholder.id,
    name: stakeholder.name,
    email: stakeholder.email,
    phone: stakeholder.phone,
    roles,
    /// Every relationship the account holds, for the context picker. `roles` keeps its
    /// one-role-per-tenancy meaning for released builds.
    contexts,
    /// Where the account works, which its new properties are made in. Null until the app
    /// has asked; every account from before countries is Singapore.
    country: stakeholder.country,
    capabilities: {
      reportMaintenance: roles.includes('TENANT') || roles.includes('LANDLORD') || roles.includes('AGENT'),
      manageMaintenance: roles.includes('LANDLORD') || roles.includes('AGENT'),
      verifyRepairs: roles.includes('TENANT'),
    },
  }
}

export async function updateAccountProfile(stakeholderId: string, raw: unknown) {
  const parsed = accountProfileInput.parse(raw)
  const data: { name?: string; phone?: string | null; country?: 'SG' | 'MY' } = {}
  if (parsed.name !== undefined) data.name = parsed.name
  if (parsed.phone !== undefined) data.phone = parsed.phone
  if (parsed.country !== undefined) data.country = parsed.country

  const updated = Object.keys(data).length > 0
    ? await db.stakeholder.update({ where: { id: stakeholderId }, data })
    : await db.stakeholder.findUniqueOrThrow({ where: { id: stakeholderId } })
  return accountProfile(updated)
}
