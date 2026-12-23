import { z } from 'zod'
import { db } from '@/lib/db'
import { actsAsAgent, managedTenancies, standalonePropertyScope } from '@/lib/auth'
import { AgencyActionError } from '@/lib/agency-errors'
import { lockAgencyTenancy, requireAgencyMembership } from '@/lib/agency'
import { currentState } from '@/lib/addenda'
import { roomBaselines } from '@/lib/check-in-reference'
import { propertyLabel } from '@/lib/format'
import { inRecipientLanguage, type Messages } from '@/lib/i18n'
import { activeNotificationRecipients } from '@/lib/notification-recipients'
import { assertCanAddProperty } from '@/lib/plan'
import { inspectionPlace, recordEvent, tenancyPlace } from '@/lib/property-history'
import { closeActiveListingForProperty } from '@/lib/listings'
import { createStarterRooms } from '@/lib/starter-rooms'
import { amountEntered, optionalTenancyAmount } from '@/lib/tenancy-amounts'
import { Prisma, type FurnishingLevel } from '@/generated/prisma'

const optionalText = (max: number) => z.preprocess(
  (value) => typeof value === 'string' ? value.trim() || null : value,
  z.string().max(max).nullable(),
)
const optionalEmail = z.preprocess(
  (value) => typeof value === 'string' ? value.trim().toLowerCase() || null : value,
  z.email().nullable(),
)

export const createTenancyInput = z.object({
  sameLandlord: z.boolean().optional(),
  landlordName: optionalText(120).optional(),
  landlordEmail: optionalEmail.optional(),
  tenantName: z.string().trim().min(1, 'Enter the tenant name').max(120),
  tenantEmail: optionalEmail.optional(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  monthlyRent: optionalTenancyAmount.optional().default(''),
  deposit: optionalTenancyAmount.optional().default(''),
  minorRepairCap: optionalTenancyAmount.nullable().optional(),
  preservesBlankAmounts: z.boolean().optional(),
  isRenewal: z.boolean().optional().default(false),
  memberIds: z.array(z.string().min(1)).max(50).optional(),
})

export const startTenancyInspectionInput = z.object({
  kind: z.enum(['CHECK_IN', 'CHECK_OUT']),
  furnishingLevel: z.enum(['FULLY_FURNISHED', 'PARTIALLY_FURNISHED', 'UNFURNISHED']).optional(),
  rooms: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
})

async function resolveParty(
  tx: Prisma.TransactionClient,
  name: string,
  email: string | null,
) {
  if (email) {
    const existing = await tx.stakeholder.findUnique({
      where: { email },
      select: { id: true, name: true, email: true },
    })
    if (existing) return existing
  }
  return tx.stakeholder.create({
    data: { name: name.trim(), email },
    select: { id: true, name: true, email: true },
  })
}

/// Creates a standalone ongoing tenancy on an existing property without requiring a
/// check-in or check-out report first. Lock order: agency (FOR SHARE) -> property (FOR KEY SHARE)
/// -> tenancy & child rows.
export async function createOngoingTenancy(propertyId: string, actorId: string, raw: unknown) {
  const input = createTenancyInput.parse(raw)
  const startDate = new Date(`${input.startDate}T00:00:00.000Z`)
  const endDate = new Date(`${input.endDate}T00:00:00.000Z`)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new Error('Tenancy dates are not valid')
  }
  if (endDate <= startDate) {
    throw new Error('The tenancy must end after it starts')
  }

  const landlordEmail = input.sameLandlord ? null : (input.landlordEmail ?? null)
  const tenantEmail = input.tenantEmail ?? null
  if (landlordEmail && landlordEmail === tenantEmail) {
    throw new Error('The landlord and tenant need different email addresses')
  }

  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Account is scheduled for deletion')
    }

    const propMeta = await tx.property.findUnique({
      where: { id: propertyId },
      select: {
        agencyId: true,
        tenancies: {
          where: managedTenancies(actorId),
          orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: { agencyId: true },
        },
      },
    })
    if (!propMeta) throw new Error('Property not found')
    const expectedAgencyId = propMeta.tenancies[0]?.agencyId ?? propMeta.agencyId ?? null
    if (expectedAgencyId) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${expectedAgencyId} FOR SHARE`
      await requireAgencyMembership(expectedAgencyId, actorId, tx)
    }

    // Use FOR NO KEY UPDATE because this transaction may sync Property.landlordId below,
    // avoiding a concurrent FOR KEY SHARE -> FOR NO KEY UPDATE lock-upgrade deadlock.
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR NO KEY UPDATE`

    const [property, actor] = await Promise.all([
      tx.property.findFirst({
        where: {
          id: propertyId,
          trashedAt: null,
          archivedAt: null,
          OR: [{ tenancies: { some: managedTenancies(actorId) } }, standalonePropertyScope(actorId)],
        },
        select: {
          id: true,
          country: true,
          line1: true,
          unit: true,
          postalCode: true,
          agencyId: true,
          landlordId: true,
          landlord: { select: { id: true, name: true, email: true } },
          tenancies: {
            where: managedTenancies(actorId),
            orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: {
              agencyId: true,
              landlordId: true,
              landlord: { select: { id: true, name: true, email: true } },
            },
          },
        },
      }),
      tx.stakeholder.findUnique({
        where: { id: actorId },
        select: { id: true, name: true, teamId: true },
      }),
    ])
    const agencyId = property ? (property.tenancies[0]?.agencyId ?? property.agencyId ?? null) : null
    if (!property || agencyId !== expectedAgencyId) {
      throw new Error('Property not found')
    }
    if (!actor) throw new Error('Account not found')

    await assertCanAddProperty(actor, agencyId, tx, propertyId)

    let landlord: { id: string; name: string; email: string | null }
    const shouldReuse = Boolean(input.sameLandlord) || (!input.landlordName && !input.landlordEmail)
    if (shouldReuse) {
      const inherited = property.tenancies[0]?.landlord ?? property.landlord ?? null
      if (!inherited) {
        throw new Error('Enter the landlord name')
      }
      if (tenantEmail && tenantEmail === inherited.email) {
        throw new Error('The landlord and tenant need different email addresses')
      }
      landlord = inherited
    } else {
      if (!input.landlordName) {
        throw new Error('Enter the landlord name')
      }
      landlord = await resolveParty(tx, input.landlordName, landlordEmail)
    }

    const tenant = await resolveParty(tx, input.tenantName, tenantEmail)
    if (landlord.id === tenant.id) {
      throw new Error('The landlord and tenant must be different people')
    }

    const monthlyRent = input.monthlyRent || ''
    const deposit = input.deposit || ''
    const minorRepairCap = input.minorRepairCap && input.minorRepairCap !== '' ? input.minorRepairCap : null

    const created = await tx.tenancy.create({
      data: {
        propertyId,
        landlordId: landlord.id,
        tenantId: tenant.id,
        agentId: actorId,
        agencyId,
        startDate,
        endDate,
        monthlyRent: monthlyRent || '0',
        deposit: deposit || '0',
        monthlyRentEntered: amountEntered(monthlyRent, input.preservesBlankAmounts === true),
        depositEntered: amountEntered(deposit, input.preservesBlankAmounts === true),
        minorRepairCap,
        isRenewal: input.isRenewal,
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
      },
    })

    if (property.landlordId !== landlord.id) {
      await tx.property.update({
        where: { id: propertyId },
        data: { landlordId: landlord.id },
      })
    }

    const memberIds = [...new Set(input.memberIds ?? [])].filter((id) => id !== actorId)
    if (memberIds.length > 0) {
      if (!agencyId) throw new AgencyActionError('Choose a team before assigning team members.')
      const members = await tx.agencyMembership.findMany({
        where: { agencyId, stakeholderId: { in: memberIds }, status: 'ACTIVE', role: 'AGENT' },
        select: { stakeholder: { select: { id: true, name: true } } },
      })
      if (members.length !== memberIds.length) throw new AgencyActionError('Choose active members of this team.')
      if (memberIds.includes(landlord.id) || memberIds.includes(tenant.id)) {
        throw new AgencyActionError('A landlord or tenant cannot be assigned as an agent on their own tenancy.')
      }
      await tx.tenancyCollaborator.createMany({
        data: memberIds.map((stakeholderId) => ({ tenancyId: created.id, stakeholderId, grantedById: actorId })),
      })
      await tx.agencyActivity.create({
        data: {
          agencyId,
          actorId,
          actorName: actor.name,
          subjectId: created.id,
          subjectName: property.line1,
          action: 'Changed property assignments',
        },
      })
      const place = await tenancyPlace(tx, created.id)
      for (const { stakeholder } of members) {
        await recordEvent(tx, { ...place, actorId, kind: 'ACCESS_ADDED', summary: `gave ${stakeholder.name} access` })
      }
      const recipients = await activeNotificationRecipients(tx, memberIds)
      await tx.notification.createMany({
        data: await inRecipientLanguage(tx, recipients.map((recipientId) => ({
          recipientId,
          tenancyId: created.id,
          kind: 'PROPERTY_SHARED' as const,
          words: (m: Messages) => ({
            title: m.notification.propertySharedTitle(actor.name),
            body: m.notification.propertySharedBody(actor.name, propertyLabel(property)),
          }),
          href: `/properties/${propertyId}`,
        }))),
      })
    }

    await closeActiveListingForProperty(tx, propertyId, actorId, 'RENTED')
    await recordEvent(tx, {
      propertyId,
      tenancyId: created.id,
      inspectionId: null,
      actorId,
      kind: 'TENANCY_CREATED',
      summary: input.isRenewal ? `added renewal tenancy with ${tenant.name}` : `added ongoing tenancy with ${tenant.name}`,
    })

    return {
      id: created.id,
      propertyId,
      address: propertyLabel(property),
      landlord: landlord.name,
      tenant: tenant.name,
      isRenewal: input.isRenewal,
      startDate: created.startDate.toISOString(),
      endDate: created.endDate.toISOString(),
    }
  })
}

/// Starts an optional check-in or check-out report on an existing tenancy.
export async function startTenancyInspection(tenancyId: string, actorId: string, raw: unknown) {
  const input = startTenancyInspectionInput.parse(raw)
  const furnishingLevel: FurnishingLevel = input.furnishingLevel ?? 'FULLY_FURNISHED'

  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Account is scheduled for deletion')
    }

    await lockAgencyTenancy(tenancyId, tx)
    const tenancy = await tx.tenancy.findFirst({
      where: {
        id: tenancyId,
        AND: [actsAsAgent(actorId)],
        property: { trashedAt: null, archivedAt: null },
      },
      select: {
        id: true,
        propertyId: true,
        inspections: {
          where: { kind: { in: ['CHECK_IN', 'CHECK_OUT'] } },
          orderBy: { createdAt: 'desc' },
          select: { id: true, kind: true, status: true, fullyFurnished: true, furnishingLevel: true },
        },
      },
    })
    if (!tenancy) throw new Error('Tenancy not found')

    const existing = tenancy.inspections.find((row) => row.kind === input.kind)
    if (existing) return { id: existing.id }

    const completedCheckIn = input.kind === 'CHECK_OUT'
      ? tenancy.inspections.find((row) => row.kind === 'CHECK_IN' && row.status === 'COMPLETED')
      : undefined

    let createdId: string
    if (completedCheckIn) {
      const rooms = await currentState(completedCheckIn.id, { acknowledgedOnly: true }, tx)
      const baselines = await roomBaselines(rooms, tx)
      const checkOut = await tx.inspection.create({
        data: {
          tenancyId: tenancy.id,
          kind: 'CHECK_OUT',
          status: 'DRAFT',
          fullyFurnished: completedCheckIn.fullyFurnished,
          furnishingLevel: completedCheckIn.furnishingLevel,
          baselineId: completedCheckIn.id,
          conductedById: actorId,
          rooms: {
            create: rooms.map((room, order) => ({
              name: room.name,
              order,
              baseline: baselines[order],
              items: {
                create: room.lines.map((line) => ({
                  name: line.name,
                  category: line.category,
                  condition: line.condition,
                  quantity: line.quantity,
                  notes: line.notes,
                  identifier: line.identifier,
                  meterReading: line.meterReading,
                  editedByHuman: true,
                  propertyAssetId: line.propertyAssetId,
                  baselineKey: line.key,
                  createdAt: line.createdAt,
                })),
              },
            })),
          },
        },
      })
      createdId = checkOut.id
    } else {
      const created = await tx.inspection.create({
        data: {
          tenancyId: tenancy.id,
          kind: input.kind,
          status: 'DRAFT',
          furnishingLevel,
          fullyFurnished: furnishingLevel === 'FULLY_FURNISHED',
          conductedById: actorId,
        },
      })
      createdId = created.id
      await createStarterRooms(tx, createdId, input.rooms ?? [], furnishingLevel, actorId)
    }

    if (input.kind === 'CHECK_IN') {
      await closeActiveListingForProperty(tx, tenancy.propertyId, actorId, 'RENTED')
    }

    await recordEvent(tx, {
      ...await inspectionPlace(tx, createdId),
      actorId,
      kind: input.kind === 'CHECK_OUT' ? 'CHECK_OUT_STARTED' : 'CHECK_IN_STARTED',
      summary: input.kind === 'CHECK_OUT' ? 'started the check-out report' : 'started the check-in report',
    })

    return { id: createdId }
  })
}
