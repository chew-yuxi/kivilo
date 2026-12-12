import sharp from 'sharp'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { actsAsAgent, inspectionScope, managedTenancies, standalonePropertyScope } from '@/lib/auth'
import { recordEvent } from '@/lib/property-history'
import { captureExists, captureInfo, createDownloadUrls, createUploadUrl, downloadCapture, uploadBytes } from '@/lib/storage'
import { supportingDocumentMagicMatches } from '@/lib/supporting-documents'
import { FloorPlanError } from '@/lib/floor-plan-errors'
import { assertWithinStorageQuota } from '@/lib/storage-quota'
import { extractFloorPlanPdf } from '@/lib/floor-plan-pdf'
import {
  FLOOR_PLAN_MAX_BYTES,
  floorPlanPinsInput,
  floorPlanRegisterInput,
  floorPlanUpdateInput,
  floorPlanUploadInput,
  normalizeRoomKey,
  type FloorPlanMimeType,
  type FloorPlanUploadInput,
  type PropertyFloorPlanView,
} from '@/lib/floor-plan-schema'
import type { Prisma, PropertyFloorPlan } from '@/generated/prisma'

const extensionByMime: Record<FloorPlanMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

/// Read access: anyone working a tenancy at the property, holding an exact
/// inspection access grant on one of its inspections, or owning a pre-lease property.
function floorPlanReadWhere(propertyId: string, actorId: string): Prisma.PropertyWhereInput {
  return {
    id: propertyId,
    trashedAt: null,
    OR: [
      { tenancies: { some: actsAsAgent(actorId) } },
      { tenancies: { some: managedTenancies(actorId) } },
      { tenancies: { some: { inspections: { some: inspectionScope(actorId) } } } },
      standalonePropertyScope(actorId),
    ],
  }
}

/// Write access: full tenancy agent (lead, collaborator, or active agency owner/manager),
/// or owner/manager of a pre-lease property.
function floorPlanWriteWhere(propertyId: string, actorId: string): Prisma.PropertyWhereInput {
  return {
    id: propertyId,
    trashedAt: null,
    OR: [
      { tenancies: { some: actsAsAgent(actorId) } },
      { tenancies: { some: managedTenancies(actorId) } },
      standalonePropertyScope(actorId),
    ],
  }
}

async function authorizeFloorPlanRead(propertyId: string, actorId: string, client: Prisma.TransactionClient = db) {
  const property = await client.property.findFirst({
    where: floorPlanReadWhere(propertyId, actorId),
    select: { id: true },
  })
  if (!property) throw new Error('Property not found')
  return property
}

async function authorizeFloorPlanWrite(propertyId: string, actorId: string, client: Prisma.TransactionClient = db) {
  const property = await client.property.findFirst({
    where: floorPlanWriteWhere(propertyId, actorId),
    select: { id: true },
  })
  if (!property) throw new Error('Property not found')
  return property
}

/// Consistent lock order across the codebase: agency (FOR SHARE, ordered by id) ->
/// property (FOR UPDATE) -> recheck authorization after acquiring locks.
async function withPropertyFloorPlanWrite<T>(
  propertyId: string,
  actorId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  await authorizeFloorPlanWrite(propertyId, actorId)
  return db.$transaction(async (tx) => {
    const [propRow, agencies] = await Promise.all([
      tx.property.findUnique({ where: { id: propertyId }, select: { agencyId: true } }),
      tx.tenancy.findMany({
        where: { propertyId, agencyId: { not: null } },
        select: { agencyId: true },
        distinct: ['agencyId'],
        orderBy: { agencyId: 'asc' },
      }),
    ])
    const agencyIds = [...new Set([
      ...(propRow?.agencyId ? [propRow.agencyId] : []),
      ...agencies.map((row) => row.agencyId).filter((id): id is string => Boolean(id)),
    ])].sort()
    for (const agencyId of agencyIds) {
      await tx.$queryRaw`SELECT "id" FROM "Agency" WHERE "id" = ${agencyId} FOR SHARE`
    }
    await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${propertyId} FOR UPDATE`
    if (await tx.accountDeletionRequest.findFirst({
      where: { stakeholderId: actorId, status: { in: ['PROCESSING', 'COMPLETED'] } },
      select: { id: true },
    })) {
      throw new Error('Property not found')
    }
    await authorizeFloorPlanWrite(propertyId, actorId, tx)
    return action(tx)
  }, { timeout: 30_000 })
}

function assertSameUploadIntent(
  plan: PropertyFloorPlan,
  propertyId: string,
  actorId: string,
  input: FloorPlanUploadInput,
) {
  if (plan.propertyId !== propertyId || plan.uploadedById !== actorId) {
    throw new Error('Floor plan not found')
  }
  if (
    plan.mimeType !== input.mimeType ||
    plan.byteSize !== input.byteSize ||
    plan.source !== input.source
  ) {
    throw new FloorPlanError(
      'floor_plan_conflict',
      'This floor plan upload was already started with different file details.',
    )
  }
}

export async function listPropertyFloorPlans(
  propertyId: string,
  actorId: string,
): Promise<{ floorPlans: PropertyFloorPlanView[]; canEdit: boolean }> {
  await authorizeFloorPlanRead(propertyId, actorId)
  const [plans, writable] = await Promise.all([
    db.propertyFloorPlan.findMany({
      where: { propertyId, submittedAt: { not: null } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: {
        pins: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    }),
    db.property.findFirst({
      where: floorPlanWriteWhere(propertyId, actorId),
      select: { id: true },
    }),
  ])

  const paths = plans.flatMap((plan) => [
    plan.storagePath,
    ...(plan.posterPath ? [plan.posterPath] : []),
  ])
  const signed = paths.length > 0 ? await createDownloadUrls(paths) : new Map<string, string>()

  return {
    canEdit: Boolean(writable),
    floorPlans: plans.map((plan) => ({
      id: plan.id,
      label: plan.label,
      sortOrder: plan.sortOrder,
      mimeType: plan.mimeType,
      width: plan.width,
      height: plan.height,
      source: plan.source,
      areaSqm: plan.areaSqm,
      url: signed.get(plan.storagePath)!,
      posterUrl: plan.posterPath ? signed.get(plan.posterPath) ?? null : null,
      createdAt: plan.createdAt.toISOString(),
      pins: plan.pins.map((pin) => ({
        id: pin.id,
        x: pin.x,
        y: pin.y,
        label: pin.label,
        roomKey: pin.roomKey,
      })),
    })),
  }
}

export async function requestFloorPlanUpload(propertyId: string, actorId: string, raw: unknown) {
  return withPropertyFloorPlanWrite(propertyId, actorId, async (tx) => {
    const input = floorPlanUploadInput.parse(raw)
    let plan = await tx.propertyFloorPlan.findUnique({ where: { clientId: input.clientId } })
    if (plan) {
      assertSameUploadIntent(plan, propertyId, actorId, input)
    } else {
      const propertyMeta = await tx.property.findUnique({
        where: { id: propertyId },
        select: {
          agencyId: true,
          createdBy: { select: { id: true, teamId: true } },
          tenancies: {
            orderBy: { startDate: 'desc' },
            take: 1,
            select: { agencyId: true, agent: { select: { id: true, teamId: true } } },
          },
        },
      })
      const billingAgencyId = propertyMeta?.tenancies[0]?.agencyId ?? propertyMeta?.agencyId ?? null
      const billingAgent = propertyMeta?.tenancies[0]?.agent ?? propertyMeta?.createdBy ?? null
      if (billingAgencyId || billingAgent) {
        await assertWithinStorageQuota(billingAgent, billingAgencyId, input.byteSize, tx)
      }
      const nextOrder = input.sortOrder ?? (await tx.propertyFloorPlan.count({
        where: { propertyId, submittedAt: { not: null } },
      }))
      plan = await tx.propertyFloorPlan.create({
        data: {
          clientId: input.clientId,
          propertyId,
          label: input.label,
          sortOrder: nextOrder,
          storagePath: `floor-plans/${propertyId}/${input.clientId}.${extensionByMime[input.mimeType]}`,
          mimeType: input.mimeType,
          byteSize: input.byteSize,
          source: input.source,
          areaSqm: input.areaSqm ?? null,
          uploadedById: actorId,
        },
      })
    }
    if (plan.submittedAt) {
      return {
        floorPlanId: plan.id,
        storagePath: plan.storagePath,
        alreadyUploaded: true,
        alreadyRegistered: true,
      }
    }
    if (await captureExists(plan.storagePath)) {
      return {
        floorPlanId: plan.id,
        storagePath: plan.storagePath,
        alreadyUploaded: true,
      }
    }
    const { signedUrl, token } = await createUploadUrl(plan.storagePath)
    return {
      floorPlanId: plan.id,
      storagePath: plan.storagePath,
      signedUrl,
      token,
    }
  })
}

async function verifyAndInspectStoredFloorPlan(plan: PropertyFloorPlan) {
  if (!await captureExists(plan.storagePath)) {
    throw new FloorPlanError(
      'floor_plan_missing',
      'The floor plan file has not reached storage. Retry the upload.',
    )
  }
  const info = await captureInfo(plan.storagePath)
  if (
    !info ||
    info.size !== plan.byteSize ||
    info.size > FLOOR_PLAN_MAX_BYTES ||
    info.contentType !== plan.mimeType
  ) {
    throw new FloorPlanError(
      'invalid_floor_plan',
      'The stored floor plan does not match its size or file type. Choose the file again.',
    )
  }
  const bytes = await downloadCapture(plan.storagePath)
  if (bytes.length !== plan.byteSize || !supportingDocumentMagicMatches(bytes, plan.mimeType)) {
    throw new FloorPlanError(
      'invalid_floor_plan',
      'Choose a PDF, JPEG, PNG or WebP floor plan with matching file contents.',
    )
  }

  let width: number | null = null
  let height: number | null = null
  let posterPath: string | null = null
  let extractedPins: { label: string; roomKey: string; x: number; y: number }[] = []

  if (plan.mimeType === 'application/pdf') {
    const pdf = await extractFloorPlanPdf(bytes)
    width = pdf.width
    height = pdf.height
    extractedPins = pdf.pins
  } else {
    const rotated = sharp(bytes).rotate()
    const metadata = await rotated.metadata()
    width = metadata.width ?? null
    height = metadata.height ?? null
    const posterBytes = new Uint8Array(
      await rotated
        .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
    )
    posterPath = `${plan.storagePath}.poster.webp`
    await uploadBytes(posterPath, posterBytes, 'image/webp')
  }

  return { width, height, posterPath, extractedPins }
}

export async function registerFloorPlan(propertyId: string, actorId: string, raw: unknown) {
  const input = floorPlanRegisterInput.parse(raw)
  await authorizeFloorPlanWrite(propertyId, actorId)
  const existing = await db.propertyFloorPlan.findUnique({ where: { clientId: input.clientId } })
  if (!existing) throw new Error('Floor plan not found')
  assertSameUploadIntent(existing, propertyId, actorId, input)
  if (existing.submittedAt) {
    return listPropertyFloorPlans(propertyId, actorId)
  }

  // Authorize before touching storage bytes, then verify and process outside the DB lock.
  await authorizeFloorPlanWrite(propertyId, actorId)
  const processed = await verifyAndInspectStoredFloorPlan(existing)

  await withPropertyFloorPlanWrite(propertyId, actorId, async (tx) => {
    const plan = await tx.propertyFloorPlan.findUnique({ where: { clientId: input.clientId } })
    if (!plan) throw new Error('Floor plan not found')
    assertSameUploadIntent(plan, propertyId, actorId, input)
    if (plan.submittedAt) return

    await tx.propertyFloorPlan.update({
      where: { id: plan.id },
      data: {
        label: input.label,
        areaSqm: input.areaSqm !== undefined ? input.areaSqm : plan.areaSqm,
        width: processed.width,
        height: processed.height,
        posterPath: processed.posterPath,
        submittedAt: new Date(),
      },
    })

    const initialPins = input.pins && input.pins.length > 0
      ? input.pins.map((pin) => ({
          floorPlanId: plan.id,
          x: pin.x,
          y: pin.y,
          label: pin.label,
          roomKey: normalizeRoomKey(pin.label),
        }))
      : processed.extractedPins.map((pin) => ({
          floorPlanId: plan.id,
          x: pin.x,
          y: pin.y,
          label: pin.label,
          roomKey: pin.roomKey,
        }))

    if (initialPins.length > 0) {
      await tx.floorPlanPin.createMany({ data: initialPins })
    }

    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'FLOOR_PLAN_ADDED',
      summary: input.source === 'LIDAR'
        ? `scanned a floor plan (${input.label})`
        : `added a floor plan (${input.label})`,
    })
  })

  revalidatePath(`/properties/${propertyId}`)
  return listPropertyFloorPlans(propertyId, actorId)
}

export async function updateFloorPlan(
  propertyId: string,
  floorPlanId: string,
  actorId: string,
  raw: unknown,
) {
  const input = floorPlanUpdateInput.parse(raw)
  await withPropertyFloorPlanWrite(propertyId, actorId, async (tx) => {
    const plan = await tx.propertyFloorPlan.findFirst({
      where: { id: floorPlanId, propertyId, submittedAt: { not: null } },
    })
    if (!plan) throw new Error('Floor plan not found')
    await tx.propertyFloorPlan.update({
      where: { id: plan.id },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.areaSqm !== undefined ? { areaSqm: input.areaSqm } : {}),
      },
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'FLOOR_PLAN_UPDATED',
      summary: `updated floor plan (${input.label ?? plan.label})`,
    })
  })

  revalidatePath(`/properties/${propertyId}`)
  return listPropertyFloorPlans(propertyId, actorId)
}

export async function saveFloorPlanPins(
  propertyId: string,
  floorPlanId: string,
  actorId: string,
  raw: unknown,
) {
  const input = floorPlanPinsInput.parse(raw)
  await withPropertyFloorPlanWrite(propertyId, actorId, async (tx) => {
    const plan = await tx.propertyFloorPlan.findFirst({
      where: { id: floorPlanId, propertyId, submittedAt: { not: null } },
      select: { id: true, label: true },
    })
    if (!plan) throw new Error('Floor plan not found')
    await tx.floorPlanPin.deleteMany({ where: { floorPlanId: plan.id } })
    if (input.pins.length > 0) {
      await tx.floorPlanPin.createMany({
        data: input.pins.map((pin) => ({
          floorPlanId: plan.id,
          x: pin.x,
          y: pin.y,
          label: pin.label,
          roomKey: normalizeRoomKey(pin.label),
        })),
      })
    }
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'FLOOR_PLAN_PINS_UPDATED',
      summary: `updated room pins on ${plan.label}`,
    })
  })

  revalidatePath(`/properties/${propertyId}`)
  return listPropertyFloorPlans(propertyId, actorId)
}

export async function deleteFloorPlan(
  propertyId: string,
  floorPlanId: string,
  actorId: string,
) {
  await withPropertyFloorPlanWrite(propertyId, actorId, async (tx) => {
    const plan = await tx.propertyFloorPlan.findFirst({
      where: { id: floorPlanId, propertyId },
    })
    if (!plan) throw new Error('Floor plan not found')

    const readyAt = new Date(Date.now() + 3 * 3600_000)
    const purgePaths = [
      plan.storagePath,
      ...(plan.posterPath ? [plan.posterPath] : []),
    ]
    await tx.propertyFloorPlan.delete({ where: { id: plan.id } })
    await tx.storagePurge.createMany({
      data: purgePaths.map((path) => ({ path, isPrefix: false, readyAt })),
      skipDuplicates: true,
    })
    await recordEvent(tx, {
      propertyId,
      tenancyId: null,
      inspectionId: null,
      actorId,
      kind: 'FLOOR_PLAN_DELETED',
      summary: `deleted floor plan (${plan.label})`,
    })
  })

  revalidatePath(`/properties/${propertyId}`)
  return listPropertyFloorPlans(propertyId, actorId)
}
