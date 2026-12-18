import { recordedAmount } from '@/lib/tenancy-amounts'
import { z } from 'zod'
import { authed } from '@/lib/api/route'
import { createRenewal, respondToRenewal } from '@/lib/renewal-actions'
import { authorizeAgentTenancy, authorizeLeadTenancy } from '@/lib/auth'
import { tenancyAccess } from '@/lib/tenancy-access'
import { propertyLabel } from '@/lib/format'
import { currency } from '@/lib/country'
import { db } from '@/lib/db'
import { previousRoomNames } from '@/lib/starter-rooms'

export const GET = authed<{ tenancyId: string }>(async (agent, { tenancyId }) => {
  await authorizeLeadTenancy(tenancyId, agent.id)
  const tenancy = await authorizeAgentTenancy(tenancyId, agent.id)
  const access = await tenancyAccess(tenancyId, agent.id)
  return {
    id: tenancy.id,
    property: propertyLabel(tenancy.property),
    tenant: tenancy.tenant.name,
    endDate: tenancy.endDate.toISOString().slice(0, 10),
    monthlyRent: recordedAmount(tenancy.monthlyRent, tenancy.monthlyRentEntered) ?? '',
    deposit: recordedAmount(tenancy.deposit, tenancy.depositEntered) ?? '',
    minorRepairCap: tenancy.minorRepairCap?.toString() ?? '',
    /// The property's, which the renewal keeps.
    country: tenancy.property.country,
    currency: currency(tenancy.property.country),
    collaborators: access.collaborators.map(({ stakeholderId, name, email }) => ({ stakeholderId, name, email })),
    /// Offered for the next term's check-in; the agent chooses which to keep.
    rooms: (await previousRoomNames(db, [tenancy.propertyId])).get(tenancy.propertyId) ?? [],
  }
})

export const PATCH = authed<{ tenancyId: string }>(async (_agent, { tenancyId }, request) => {
  const { choice } = z.object({ choice: z.enum(['NOT_RENEWING', 'DISMISSED', 'LATER']) }).parse(await request.json())
  await respondToRenewal(tenancyId, choice)
  return { ok: true }
})

export const POST = authed<{ tenancyId: string }>(async (_agent, { tenancyId }, request) => {
  const result = await createRenewal(tenancyId, await request.json())
  if (typeof result === 'string') return { id: result }
  return result
})
