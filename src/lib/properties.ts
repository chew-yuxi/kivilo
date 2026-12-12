import { z } from 'zod'
import { db } from '@/lib/db'
import { assertCanAddProperty } from '@/lib/plan'
import { actsAsAgent, standalonePropertyScope } from '@/lib/auth'
import { allowsPropertyType, countryName, validPostcode } from '@/lib/country'
import { propertyLabel } from '@/lib/format'
import { fieldChanges, recordEvent } from '@/lib/property-history'
import { sendLandlordInvite, sendTenantInvite } from '@/lib/email'
import { PropertyType, type Prisma } from '@/generated/prisma'

const optionalText = (max: number) => z.preprocess(
  (value) => typeof value === 'string' ? value.trim() || null : value,
  z.string().max(max).nullable(),
)
const optionalEmail = z.preprocess(
  (value) => typeof value === 'string' ? value.trim().toLowerCase() || null : value,
  z.email().nullable(),
)

export const createPropertyInput = z.object({
  line1: z.string().trim().min(3, 'Enter the property address').max(160),
  unit: z.string().trim().max(32).optional().nullable(),
  postalCode: z.string().trim().min(4).max(16),
  propertyType: z.nativeEnum(PropertyType),
  country: z.enum(['SG', 'MY']).optional(),
  agencyId: z.string().trim().min(1).optional().nullable(),
  bedrooms: z.number().int().min(0).max(20).optional().nullable(),
  bathrooms: z.number().int().min(0).max(20).optional().nullable(),
  areaSqft: z.number().int().min(100).max(100_000).optional().nullable(),
  landlordName: optionalText(120).optional(),
  landlordEmail: optionalEmail.optional(),
})

export type CreatePropertyInput = z.infer<typeof createPropertyInput>

export const propertyDetailsInput = z.object({
  line1: z.string().trim().min(1, 'Enter the property address').max(250),
  unit: optionalText(80).optional(),
  postalCode: z.string().trim().min(1, 'Enter the postal code').max(20),
  propertyType: z.enum(['HDB', 'PRIVATE_NON_LANDED', 'LANDED', 'COMMERCIAL']),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  areaSqft: z.number().int().min(100).max(100_000).nullable().optional(),
  landlordName: optionalText(120).optional(),
  landlordEmail: optionalEmail.optional(),
})

export type PropertyDetailsInput = z.infer<typeof propertyDetailsInput>

async function resolvePropertyLandlord(
  tx: Prisma.TransactionClient,
  currentLandlord: { id: string; name: string; email: string | null; authUserId: string | null } | null,
  rawName: string | null | undefined,
  rawEmail: string | null | undefined,
): Promise<{ id: string | null; name: string | null; email: string | null }> {
  if (rawName === undefined && rawEmail === undefined) {
    return {
      id: currentLandlord?.id ?? null,
      name: currentLandlord?.name ?? null,
      email: currentLandlord?.email ?? null,
    }
  }
  const nextName = rawName !== undefined ? rawName : (currentLandlord?.name ?? null)
  const nextEmail = rawEmail !== undefined ? rawEmail : (currentLandlord?.email ?? null)
  if (!nextName && !nextEmail) {
    return { id: null, name: null, email: null }
  }
  if (!nextName) {
    throw new Error('Enter the landlord name')
  }
  if (nextEmail) {
    if (currentLandlord && currentLandlord.email === nextEmail) {
      if (currentLandlord.name !== nextName && currentLandlord.authUserId === null) {
        const [tenancies, ownedCount] = await Promise.all([
          tx.tenancy.count({
            where: { OR: [{ landlordId: currentLandlord.id }, { tenantId: currentLandlord.id }] },
          }),
          tx.property.count({ where: { landlordId: currentLandlord.id } }),
        ])
        if (tenancies === 0 && ownedCount <= 1) {
          await tx.stakeholder.update({ where: { id: currentLandlord.id }, data: { name: nextName } })
          return { id: currentLandlord.id, name: nextName, email: nextEmail }
        }
      }
      return { id: currentLandlord.id, name: currentLandlord.name, email: currentLandlord.email }
    }
    const existing = await tx.stakeholder.findUnique({ where: { email: nextEmail } })
    if (existing) {
      return { id: existing.id, name: existing.name, email: existing.email }
    }
    const created = await tx.stakeholder.create({ data: { name: nextName, email: nextEmail } })
    return { id: created.id, name: created.name, email: created.email }
  }

  if (currentLandlord && currentLandlord.email === null && currentLandlord.authUserId === null) {
    const [tenancies, ownedCount] = await Promise.all([
      tx.tenancy.count({
        where: { OR: [{ landlordId: currentLandlord.id }, { tenantId: currentLandlord.id }] },
      }),
      tx.property.count({ where: { landlordId: currentLandlord.id } }),
    ])
    if (tenancies === 0 && ownedCount <= 1) {
      if (currentLandlord.name !== nextName) {
        await tx.stakeholder.update({ where: { id: currentLandlord.id }, data: { name: nextName } })
      }
      return { id: currentLandlord.id, name: nextName, email: null }
    }
  }
  const created = await tx.stakeholder.create({ data: { name: nextName, email: null } })
  return { id: created.id, name: created.name, email: null }
}

/// Creates a standalone pre-lease property so an agent can shoot/stage marketing photos,
/// upload floor plans, and blast a trackable listing before a lease or check-in exists.
/// Follows Kivilo's lock order: agency (FOR SHARE) -> property insert -> history event.
export async function createStandaloneProperty(actorId: string, raw: unknown) {
  const input = createPropertyInput.parse(raw)
  const actor = await db.stakeholder.findUnique({
    where: { id: actorId },
    select: { id: true, teamId: true, country: true },
  })
  if (!actor) throw new Error('Account not found')

  const country = input.country ?? actor.country ?? 'SG'
  if (!allowsPropertyType(country, input.propertyType)) {
    throw new Error(`That property type is not offered in ${countryName(country)}`)
  }
  if (!validPostcode(country, input.postalCode)) {
    throw new Error(country === 'MY' ? 'Enter a 5-digit postcode' : 'Enter a 6-digit postal code')
  }

  const agencyId = input.agencyId || null
  const unit = input.unit?.trim() || null

  const property = await db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Account is scheduled for deletion')
    }

    if (agencyId) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
      const member = await tx.agencyMembership.findFirst({
        where: { agencyId, stakeholderId: actorId, status: 'ACTIVE' },
        select: { id: true },
      })
      if (!member) throw new Error('Team not found')
    }

    await assertCanAddProperty(actor, agencyId, tx)

    const resolvedLandlord =
      input.landlordName !== undefined || input.landlordEmail !== undefined
        ? await resolvePropertyLandlord(tx, null, input.landlordName, input.landlordEmail)
        : { id: null, name: null, email: null }

    const created = await tx.property.create({
      data: {
        line1: input.line1,
        unit,
        postalCode: input.postalCode,
        type: input.propertyType,
        country,
        createdById: actorId,
        landlordId: resolvedLandlord.id,
        agencyId,
        bedrooms: input.bedrooms ?? null,
        bathrooms: input.bathrooms ?? null,
        areaSqft: input.areaSqft ?? null,
      },
      include: {
        landlord: { select: { id: true, name: true, email: true } },
      },
    })

    await recordEvent(tx, {
      propertyId: created.id,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'PROPERTY_CREATED',
      summary: `added property ${propertyLabel(created)}`,
    })

    return created
  })

  return {
    id: property.id,
    address: propertyLabel(property),
    line1: property.line1,
    unit: property.unit,
    postalCode: property.postalCode,
    propertyType: property.type,
    country: property.country,
    agencyId: property.agencyId,
    landlordId: property.landlordId ?? null,
    landlordName: property.landlord?.name ?? null,
    landlordEmail: property.landlord?.email ?? null,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    areaSqft: property.areaSqft,
  }
}

/// Edits a property's address, unit, postal code, property type, and optional size details.
/// Refuses edits once any report at the property has been sent for signature, keeping
/// signed report records intact. Lock order: agency (FOR SHARE) -> property -> tenancy -> inspection.
export async function updatePropertyDetails(propertyId: string, actorId: string, raw: unknown) {
  const input = propertyDetailsInput.parse(raw)

  return db.$transaction(async (tx) => {
    if (
      await tx.accountDeletionRequest.findFirst({
        where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
        select: { id: true },
      })
    ) {
      throw new Error('Account is scheduled for deletion')
    }

    const [propAgency, tenancyAgencies] = await Promise.all([
      tx.property.findUnique({ where: { id: propertyId }, select: { agencyId: true } }),
      tx.tenancy.findMany({
        where: { propertyId, agencyId: { not: null } },
        select: { agencyId: true },
        distinct: ['agencyId'],
      }),
    ])
    if (!propAgency) throw new Error('Property not found')

    const agencyIds = [...new Set([
      ...(propAgency.agencyId ? [propAgency.agencyId] : []),
      ...tenancyAgencies.map((tenancy) => tenancy.agencyId!),
    ])].sort()
    for (const agencyId of agencyIds) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
    }
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR UPDATE`
    await tx.$queryRaw`SELECT "id" FROM "Tenancy" WHERE "propertyId" = ${propertyId} ORDER BY "id" FOR UPDATE`
    await tx.$queryRaw`
      SELECT i."id" FROM "Inspection" i JOIN "Tenancy" t ON i."tenancyId" = t."id"
      WHERE t."propertyId" = ${propertyId} ORDER BY i."id" FOR UPDATE OF i
    `

    const [current, latestTenancy] = await Promise.all([
      tx.property.findUnique({
        where: { id: propertyId },
        select: {
          id: true,
          line1: true,
          unit: true,
          postalCode: true,
          type: true,
          country: true,
          agencyId: true,
          landlordId: true,
          landlord: { select: { id: true, name: true, email: true, authUserId: true } },
          bedrooms: true,
          bathrooms: true,
          areaSqft: true,
          trashedAt: true,
        },
      }),
      tx.tenancy.findFirst({
        where: { propertyId },
        orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
        select: { id: true },
      }),
    ])
    if (!current || current.trashedAt || current.agencyId !== propAgency.agencyId) {
      throw new Error('Property not found')
    }

    if (!latestTenancy) {
      const authorized = await tx.property.findFirst({
        where: { id: propertyId, AND: [standalonePropertyScope(actorId)] },
        select: { id: true },
      })
      if (!authorized) throw new Error('Property not found')
    } else {
      const authorized = await tx.tenancy.findFirst({
        where: { id: latestTenancy.id, AND: [actsAsAgent(actorId)] },
        select: { id: true },
      })
      if (!authorized) throw new Error('Property not found')
    }

    if (!allowsPropertyType(current.country, input.propertyType)) {
      throw new Error(`That property type is not offered in ${countryName(current.country)}`)
    }
    if (!validPostcode(current.country, input.postalCode)) {
      throw new Error(current.country === 'MY' ? 'A Malaysian postcode has 5 digits' : 'Enter a 6-digit postal code')
    }

    const hasSentReport = (await tx.inspection.count({
      where: {
        tenancy: { propertyId },
        status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
      },
    })) > 0
    if (hasSentReport) {
      throw new Error('Property details are fixed after a report is sent for signature')
    }

    const canEditLandlord = !latestTenancy
    const resolvedLandlord = canEditLandlord && (input.landlordName !== undefined || input.landlordEmail !== undefined)
      ? await resolvePropertyLandlord(tx, current.landlord ?? null, input.landlordName, input.landlordEmail)
      : {
          id: current.landlordId ?? null,
          name: current.landlord?.name ?? null,
          email: current.landlord?.email ?? null,
        }

    const propertyChanges = fieldChanges(
      current,
      {
        line1: input.line1,
        unit: input.unit,
        postalCode: input.postalCode,
        type: input.propertyType,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        areaSqft: input.areaSqft,
      },
      {
        line1: 'Address',
        unit: 'Unit',
        postalCode: 'Postal code',
        type: 'Property type',
        bedrooms: 'Bedrooms',
        bathrooms: 'Bathrooms',
        areaSqft: 'Floor area (sqft)',
      },
    )
    const landlordChanges = canEditLandlord && (input.landlordName !== undefined || input.landlordEmail !== undefined)
      ? fieldChanges(
          {
            landlordName: current.landlord?.name ?? null,
            landlordEmail: current.landlord?.email ?? null,
          },
          {
            landlordName: resolvedLandlord.name,
            landlordEmail: resolvedLandlord.email,
          },
          {
            landlordName: 'Landlord name',
            landlordEmail: 'Landlord email',
          },
        )
      : []
    const changes = [...propertyChanges, ...landlordChanges]

    let updated = current
    if (changes.length > 0) {
      updated = await tx.property.update({
        where: { id: propertyId },
        data: {
          line1: input.line1,
          ...(input.unit !== undefined ? { unit: input.unit } : {}),
          postalCode: input.postalCode,
          type: input.propertyType,
          ...(input.bedrooms !== undefined ? { bedrooms: input.bedrooms } : {}),
          ...(input.bathrooms !== undefined ? { bathrooms: input.bathrooms } : {}),
          ...(input.areaSqft !== undefined ? { areaSqft: input.areaSqft } : {}),
          ...(canEditLandlord && resolvedLandlord.id !== (current.landlordId ?? null)
            ? { landlordId: resolvedLandlord.id }
            : {}),
        },
        select: {
          id: true,
          line1: true,
          unit: true,
          postalCode: true,
          type: true,
          country: true,
          agencyId: true,
          landlordId: true,
          landlord: { select: { id: true, name: true, email: true, authUserId: true } },
          bedrooms: true,
          bathrooms: true,
          areaSqft: true,
          trashedAt: true,
        },
      })
      await recordEvent(tx, {
        propertyId,
        tenancyId: null,
        inspectionId: null,
        actorId,
        kind: 'PROPERTY_DETAILS_CHANGED',
        summary: 'changed the property details',
        changes,
      })
    }

    return {
      id: updated.id,
      address: propertyLabel(updated),
      line1: updated.line1,
      unit: updated.unit,
      postalCode: updated.postalCode,
      propertyType: updated.type,
      country: updated.country,
      agencyId: updated.agencyId,
      landlordId: updated.landlordId ?? null,
      landlordName: updated.landlord?.name ?? resolvedLandlord.name ?? null,
      landlordEmail: updated.landlord?.email ?? resolvedLandlord.email ?? null,
      bedrooms: updated.bedrooms,
      bathrooms: updated.bathrooms,
      areaSqft: updated.areaSqft,
    }
  })
}

const PARTY_INVITE_COOLDOWN_MS = 5 * 60 * 1000

async function invitePropertyParty(
  propertyId: string,
  actorId: string,
  role: 'LANDLORD' | 'TENANT',
) {
  const isLandlord = role === 'LANDLORD'
  const eventKind = isLandlord ? 'LANDLORD_INVITED' : 'TENANT_INVITED'
  const [deletion, actor, property, recentInvite] = await Promise.all([
    db.accountDeletionRequest.findFirst({
      where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
      select: { id: true },
    }),
    db.stakeholder.findUnique({
      where: { id: actorId },
      select: { name: true },
    }),
    db.property.findFirst({
      where: {
        id: propertyId,
        trashedAt: null,
        archivedAt: null,
        ...(isLandlord
          ? { OR: [{ tenancies: { some: actsAsAgent(actorId) } }, standalonePropertyScope(actorId)] }
          : { tenancies: { some: actsAsAgent(actorId) } }),
      },
      select: {
        id: true,
        line1: true,
        unit: true,
        postalCode: true,
        country: true,
        agency: { select: { name: true } },
        landlord: { select: { id: true, name: true, email: true } },
        tenancies: {
          where: actsAsAgent(actorId),
          orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: {
            id: true,
            agency: { select: { name: true } },
            landlord: { select: { id: true, name: true, email: true } },
            tenant: { select: { id: true, name: true, email: true } },
          },
        },
      },
    }),
    db.propertyEvent.findFirst({
      where: {
        propertyId,
        kind: eventKind,
        createdAt: { gt: new Date(Date.now() - PARTY_INVITE_COOLDOWN_MS) },
      },
      select: { id: true },
    }),
  ])

  if (deletion) throw new Error('Account is scheduled for deletion')
  const latestTenancy = property?.tenancies[0] ?? null
  if (!property || (!isLandlord && !latestTenancy)) throw new Error('Property not found')
  if (!actor) throw new Error('Account not found')

  const target = isLandlord ? (latestTenancy?.landlord ?? property.landlord) : latestTenancy?.tenant ?? null
  if (!target?.email) {
    throw new Error(
      isLandlord
        ? 'Add the landlord email before sending an invite'
        : 'Add the tenant email before sending an invite',
    )
  }
  if (recentInvite) {
    throw new Error('An invite was just sent. Wait a few minutes before sending another.')
  }

  const bucket = Math.floor(Date.now() / PARTY_INVITE_COOLDOWN_MS)
  const agencyName = latestTenancy?.agency?.name ?? property.agency?.name ?? null
  const address = propertyLabel(property)
  if (isLandlord) {
    await sendLandlordInvite(
      target.email,
      {
        landlordName: target.name,
        agentName: actor.name,
        agencyName,
        address,
        email: target.email,
      },
      `landlord-invite-${propertyId}-${bucket}`,
    )
  } else {
    await sendTenantInvite(
      target.email,
      {
        tenantName: target.name,
        agentName: actor.name,
        agencyName,
        address,
        email: target.email,
      },
      `tenant-invite-${propertyId}-${bucket}`,
    )
  }

  const event = await db.propertyEvent.create({
    data: {
      propertyId,
      tenancyId: latestTenancy?.id ?? null,
      inspectionId: null,
      actorId,
      actorName: actor.name,
      kind: eventKind,
      summary: `sent a Kivilo invite to ${target.name}`,
      detail: { email: target.email },
    },
    select: { createdAt: true },
  })

  return {
    sentTo: target.email,
    invitedAt: event.createdAt.toISOString(),
  }
}

/// Sends a privacy-safe Kivilo invite email to the property's assigned landlord without
/// disclosing whether an account already existed, rate-limited to once every 5 minutes.
export async function invitePropertyLandlord(propertyId: string, actorId: string) {
  return invitePropertyParty(propertyId, actorId, 'LANDLORD')
}

/// Sends a privacy-safe Kivilo invite email to the property's newest visible tenancy's tenant
/// without disclosing whether an account already existed, rate-limited to once every 5 minutes.
export async function invitePropertyTenant(propertyId: string, actorId: string) {
  return invitePropertyParty(propertyId, actorId, 'TENANT')
}
