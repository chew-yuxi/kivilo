'use server'

import { amountEntered, optionalTenancyAmount } from '@/lib/tenancy-amounts'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireAgent, authorizeAgentTenancy, authorizeLeadTenancy } from '@/lib/auth'
import { lockAgencyTenancy } from '@/lib/agency'
import { assertCanAddProperty } from '@/lib/plan'
import { recordEvent } from '@/lib/property-history'
import { closeActiveListingForProperty } from '@/lib/listings'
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
  mode: z.enum(['CHECK_IN', 'ONGOING']).optional().default('CHECK_IN'),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  monthlyRent: optionalTenancyAmount.optional(),
  deposit: optionalTenancyAmount.optional(),
  minorRepairCap: optionalTenancyAmount.nullable().optional(),
  preservesBlankAmounts: z.boolean().optional(),
  keepCollaborators: z.boolean().default(false),
  /// The rooms the next term's check-in starts with, normally the last check-in's
  /// names. Names only: the signed report's conditions are never carried forward.
  rooms: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
}).refine(
  (data) =>
    data.mode === 'ONGOING' ||
    data.preservesBlankAmounts === true ||
    ((data.monthlyRent ?? '') !== '' && (data.deposit ?? '') !== ''),
  { message: 'Enter monthly rent and deposit' },
)

export type RenewalInput = z.input<typeof renewalInput>
export type OngoingRenewalResult = { tenancyId: string; inspectionId: null }

export async function createRenewal(
  tenancyId: string,
  raw: RenewalInput & { mode: 'ONGOING' },
): Promise<OngoingRenewalResult>
export async function createRenewal(
  tenancyId: string,
  raw: RenewalInput & { mode?: 'CHECK_IN' },
): Promise<string>
export async function createRenewal(
  tenancyId: string,
  raw: RenewalInput,
): Promise<string | OngoingRenewalResult>

/// Reuse the property and the same parties. In CHECK_IN mode (default), confirming a next
/// term creates its own working check-in; in ONGOING mode, it creates only the renewed
/// Tenancy without a check-in report. In both modes, `isRenewal: true` is recorded and the
/// previous signed term remains untouched.
export async function createRenewal(tenancyId: string, raw: RenewalInput): Promise<string | OngoingRenewalResult> {
  const agent = await requireAgent()
  await authorizeLeadTenancy(tenancyId, agent.id)
  await authorizeAgentTenancy(tenancyId, agent.id)
  const input = renewalInput.parse(raw)
  const startDate = new Date(input.startDate)
  const endDate = new Date(input.endDate)
  const result = await db.$transaction(async (tx) => {
    await lockAgencyTenancy(tenancyId, tx)
    await authorizeLeadTenancy(tenancyId, agent.id, tx)
    const source = await tx.tenancy.findUniqueOrThrow({
      where: { id: tenancyId },
      include: {
        property: { select: { archivedAt: true, trashedAt: true } },
        renewedAs: { include: { inspections: { select: { id: true }, take: 1 } } },
        inspections: { where: { kind: 'CHECK_IN' }, orderBy: { createdAt: 'desc' }, take: 1 },
        collaborators: { select: { stakeholderId: true } },
      },
    })
    if (source.property?.trashedAt) {
      throw new Error('Tenancy not found')
    }
    if (source.property?.archivedAt) {
      throw new Error('Unarchive this property before renewing its tenancy')
    }
    if (source.renewedAs) {
      if (input.mode === 'ONGOING') {
        return { tenancyId: source.renewedAs.id, inspectionId: null } satisfies OngoingRenewalResult
      }
      if (source.renewedAs.inspections[0]) {
        return source.renewedAs.inspections[0].id
      }
      throw new Error('This tenancy has already been renewed')
    }
    if (startDate <= source.endDate || endDate <= startDate) {
      throw new Error('Renewal dates must follow the current tenancy and end after they start')
    }
    if (endDate >= new Date()) {
      const quotaActor = source.agencyId
        ? agent
        : source.agentId && source.agentId !== agent.id
          ? await tx.stakeholder.findUniqueOrThrow({ where: { id: source.agentId } })
          : agent
      await assertCanAddProperty(quotaActor, source.agencyId, tx, source.propertyId)
    }

    const monthlyRent = input.monthlyRent ?? ''
    const deposit = input.deposit ?? ''
    const minorRepairCap = input.minorRepairCap === undefined
      ? source.minorRepairCap
      : input.minorRepairCap === null || input.minorRepairCap === ''
        ? null
        : input.minorRepairCap

    if (input.mode === 'ONGOING') {
      const renewed = await tx.tenancy.create({
        data: {
          propertyId: source.propertyId,
          landlordId: source.landlordId,
          tenantId: source.tenantId,
          agentId: source.agentId,
          agencyId: source.agencyId,
          renewedFromId: source.id,
          isRenewal: true,
          startDate,
          endDate,
          monthlyRentEntered: input.monthlyRent === undefined
            ? source.monthlyRentEntered
            : amountEntered(monthlyRent, true),
          depositEntered: input.deposit === undefined
            ? source.depositEntered
            : amountEntered(deposit, true),
          monthlyRent: input.monthlyRent === undefined ? source.monthlyRent : (monthlyRent || '0'),
          deposit: input.deposit === undefined ? source.deposit : (deposit || '0'),
          minorRepairCap,
          agentMayAgreeCosts: source.agentMayAgreeCosts,
          collaborators: input.keepCollaborators
            ? {
                create: source.collaborators.map(({ stakeholderId }) => ({
                  stakeholderId,
                  grantedById: agent.id,
                })),
              }
            : undefined,
        },
        select: { id: true },
      })
      await closeActiveListingForProperty(tx, source.propertyId, agent.id, 'RENTED')
      await recordEvent(tx, {
        propertyId: source.propertyId,
        tenancyId: renewed.id,
        inspectionId: null,
        actorId: agent.id,
        kind: 'TENANCY_RENEWED',
        summary: 'renewed tenancy as ongoing lease',
      })
      return { tenancyId: renewed.id, inspectionId: null } satisfies OngoingRenewalResult
    }

    const renewal = await tx.inspection.create({
      data: {
        kind: 'CHECK_IN',
        conductedBy: { connect: { id: agent.id } },
        fullyFurnished: source.inspections[0]?.fullyFurnished ?? true,
        furnishingLevel: source.inspections[0]?.furnishingLevel ?? 'FULLY_FURNISHED',
        tenancy: {
          create: {
            propertyId: source.propertyId,
            landlordId: source.landlordId,
            tenantId: source.tenantId,
            agentId: source.agentId,
            agencyId: source.agencyId,
            renewedFromId: source.id,
            isRenewal: true,
            startDate,
            endDate,
            monthlyRentEntered: amountEntered(monthlyRent, input.preservesBlankAmounts === true),
            depositEntered: amountEntered(deposit, input.preservesBlankAmounts === true),
            monthlyRent: monthlyRent || '0',
            deposit: deposit || '0',
            minorRepairCap,
            agentMayAgreeCosts: source.agentMayAgreeCosts,
            collaborators: input.keepCollaborators
              ? {
                  create: source.collaborators.map(({ stakeholderId }) => ({
                    stakeholderId,
                    grantedById: agent.id,
                  })),
                }
              : undefined,
          },
        },
      },
      select: { id: true, tenancyId: true, furnishingLevel: true },
    })
    await createStarterRooms(tx, renewal.id, input.rooms, renewal.furnishingLevel, agent.id)
    await closeActiveListingForProperty(tx, source.propertyId, agent.id, 'RENTED')
    await recordEvent(tx, {
      propertyId: source.propertyId,
      tenancyId: renewal.tenancyId,
      inspectionId: renewal.id,
      actorId: agent.id,
      kind: 'TENANCY_RENEWED',
      summary: 'renewed tenancy with a new check-in',
    })
    return renewal.id
  })
  revalidatePath('/inspections')
  revalidatePath('/properties')
  return result
}
