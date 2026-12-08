import { z } from 'zod'
import { db } from '@/lib/db'
import { actsAsAgent, standalonePropertyScope } from '@/lib/auth'
import { allowsPropertyType, countryName, validPostcode } from '@/lib/country'
import { propertyLabel } from '@/lib/format'
import { fieldChanges, recordEvent } from '@/lib/property-history'
import { PropertyType } from '@/generated/prisma'

const optionalText = (max: number) => z.preprocess(
  (value) => typeof value === 'string' ? value.trim() || null : value,
  z.string().max(max).nullable(),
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
})

export type PropertyDetailsInput = z.infer<typeof propertyDetailsInput>

/// Creates a standalone pre-lease property so an agent can shoot/stage marketing photos,
/// upload floor plans, and blast a trackable listing before a lease or check-in exists.
/// Follows Kivilo's lock order: agency (FOR SHARE) -> property insert -> history event.
export async function createStandaloneProperty(actorId: string, raw: unknown) {
  const input = createPropertyInput.parse(raw)
  const actor = await db.stakeholder.findUnique({
    where: { id: actorId },
    select: { id: true, country: true },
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

    const created = await tx.property.create({
      data: {
        line1: input.line1,
        unit,
        postalCode: input.postalCode,
        type: input.propertyType,
        country,
        createdById: actorId,
        agencyId,
        bedrooms: input.bedrooms ?? null,
        bathrooms: input.bathrooms ?? null,
        areaSqft: input.areaSqft ?? null,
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

    const changes = fieldChanges(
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
        },
        select: {
          id: true,
          line1: true,
          unit: true,
          postalCode: true,
          type: true,
          country: true,
          agencyId: true,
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
      bedrooms: updated.bedrooms,
      bathrooms: updated.bathrooms,
      areaSqft: updated.areaSqft,
    }
  })
}
