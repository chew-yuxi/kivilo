'use server'

import { amountEntered, optionalTenancyAmount } from '@/lib/tenancy-amounts'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireAgent, authorizeAgentTenancy, authorizeLeadTenancy } from '@/lib/auth'
import { lockAgencyTenancy } from '@/lib/agency'
import { assertCanAddProperty } from '@/lib/plan'
import { createStarterRooms } from '@/lib/starter-rooms'

export async function respondToRenewal(tenancyId: string, choice: 'NOT_RENEWING' | 'DISMISSED' | 'LATER') {
  const agent = await requireAgent()
  await authorizeLeadTenancy(tenancyId, agent.id)
  await authorizeAgentTenancy(tenancyId, agent.id)
  const decision = z.enum(['NOT_RENEWING', 'DISMISSED', 'LATER']).parse(choice)
  await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    await authorizeLeadTenancy(tenancyId, agent.id, tx)
    await tx.tenancy.update({
      where: { id: tenancyId },
      data: decision === 'LATER'
        ? { renewalSnoozedUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) }
        : { renewalDecision: decision, renewalSnoozedUntil: null },
    })
  })
  revalidatePath('/inspections')
  revalidatePath('/properties')
}

const renewalInput = z.object({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  monthlyRent: optionalTenancyAmount,
  deposit: optionalTenancyAmount,
  minorRepairCap: optionalTenancyAmount.nullable().optional(),
  preservesBlankAmounts: z.boolean().optional(),
  keepCollaborators: z.boolean().default(false),
  /// The rooms the next term's check-in starts with, normally the last check-in's
  /// names. Names only: the signed report's conditions are never carried forward.
  rooms: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
}).refine(
  (data) => data.preservesBlankAmounts === true || (data.monthlyRent !== '' && data.deposit !== ''),
  { message: 'Enter monthly rent and deposit' },
)

/// Reuse the property and the same parties. Confirming a next term creates its own
/// working check-in; the signed report, its dates and inventory remain untouched.
/// The next term is private unless its lead explicitly carries collaborators forward.
export async function createRenewal(tenancyId: string, raw: z.input<typeof renewalInput>) {
  const agent = await requireAgent()
  await authorizeLeadTenancy(tenancyId, agent.id)
  await authorizeAgentTenancy(tenancyId, agent.id)
  const input = renewalInput.parse(raw)
  const startDate = new Date(input.startDate)
  const endDate = new Date(input.endDate)
  const inspectionId = await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    await authorizeLeadTenancy(tenancyId, agent.id, tx)
    const source = await tx.tenancy.findUniqueOrThrow({
      where: { id: tenancyId },
      include: {
        renewedAs: { include: { inspections: { select: { id: true }, take: 1 } } },
        inspections: { where: { kind: 'CHECK_IN' }, orderBy: { createdAt: 'desc' }, take: 1 },
        collaborators: { select: { stakeholderId: true } },
      },
    })
    if (source.renewedAs) return source.renewedAs.inspections[0].id
    if (startDate <= source.endDate || endDate <= startDate) {
      throw new Error('Renewal dates must follow the current tenancy and end after they start')
    }
    if (endDate >= new Date()) {
      const lead = source.agentId && source.agentId !== agent.id
        ? await tx.stakeholder.findUniqueOrThrow({ where: { id: source.agentId } }) : agent
      await assertCanAddProperty(lead, source.agencyId, tx, source.propertyId)
    }
    const renewal = await tx.inspection.create({
      data: {
        kind: 'CHECK_IN',
        conductedBy: { connect: { id: agent.id } },
        fullyFurnished: source.inspections[0]?.fullyFurnished ?? true,
        furnishingLevel: source.inspections[0]?.furnishingLevel ?? 'FULLY_FURNISHED',
        tenancy: { create: {
          propertyId: source.propertyId,
          landlordId: source.landlordId,
          tenantId: source.tenantId,
          agentId: source.agentId,
          agencyId: source.agencyId,
          renewedFromId: source.id,
          startDate,
          endDate,
          monthlyRentEntered: amountEntered(input.monthlyRent, input.preservesBlankAmounts === true),
          depositEntered: amountEntered(input.deposit, input.preservesBlankAmounts === true),
          monthlyRent: input.monthlyRent || '0',
          deposit: input.deposit || '0',
          minorRepairCap: input.minorRepairCap === undefined
            ? source.minorRepairCap
            : input.minorRepairCap === null || input.minorRepairCap === ''
              ? null
              : input.minorRepairCap,
          agentMayAgreeCosts: source.agentMayAgreeCosts,
          collaborators: input.keepCollaborators ? { create: source.collaborators.map(({ stakeholderId }) => ({
            stakeholderId,
            grantedById: agent.id,
          })) } : undefined,
        } },
      },
      select: { id: true, furnishingLevel: true },
    })
    await createStarterRooms(tx, renewal.id, input.rooms, renewal.furnishingLevel, agent.id)
    return renewal.id
  })
  revalidatePath('/inspections')
  revalidatePath('/properties')
  return inspectionId
}
