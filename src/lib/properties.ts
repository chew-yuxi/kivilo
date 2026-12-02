import { z } from 'zod'
import { db } from '@/lib/db'
import { validPostcode } from '@/lib/country'
import { propertyLabel } from '@/lib/format'
import { recordEvent } from '@/lib/property-history'
import { PropertyType } from '@/generated/prisma'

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
