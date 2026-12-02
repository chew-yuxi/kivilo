import { randomUUID } from 'node:crypto'
import { Prisma } from '@/generated/prisma'
import { inspectionScope } from '@/lib/auth'
import { recordEvent, inspectionPlace } from '@/lib/property-history'
import { copyCapture, removeCaptures } from '@/lib/storage'

const COPY_CONCURRENCY = 6

const sourceSelect = {
  id: true,
  conductedAt: true,
  createdAt: true,
  tenancy: { select: { propertyId: true } },
  rooms: {
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      order: true,
      items: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          category: true,
          condition: true,
          quantity: true,
          notes: true,
          identifier: true,
          meterReading: true,
          propertyAssetId: true,
          propertyAsset: { select: { active: true } },
          evidence: { select: { captureId: true } },
        },
      },
      captures: {
        where: { kind: 'PHOTO', processedAt: { not: null } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          storagePath: true,
          posterPath: true,
          mimeType: true,
          sizeBytes: true,
          note: true,
          annotations: true,
        },
      },
    },
  },
} satisfies Prisma.InspectionSelect

export type AsIsSource = Prisma.InspectionGetPayload<{ select: typeof sourceSelect }>

function pathExtension(storagePath: string, fallback: string) {
  const segment = storagePath.split('/').pop() ?? ''
  const dot = segment.lastIndexOf('.')
  if (dot <= 0 || dot === segment.length - 1) return fallback
  return segment.slice(dot + 1).toLowerCase()
}

/// Resolves the authorized completed check-out on `propertyId` to copy from.
/// Requires `inspectionScope(actorId)` on the check-out itself so managing a property
/// never exposes a report the caller cannot read.
export async function findAsIsSource(
  client: Pick<Prisma.TransactionClient, 'inspection'>,
  input: { actorId: string; propertyId: string; asIsFromInspectionId?: string | null },
): Promise<AsIsSource> {
  const where: Prisma.InspectionWhereInput = {
    AND: [
      inspectionScope(input.actorId),
      { kind: 'CHECK_OUT', status: 'COMPLETED', tenancy: { propertyId: input.propertyId } },
      ...(input.asIsFromInspectionId ? [{ id: input.asIsFromInspectionId }] : []),
    ],
  }
  const source = await client.inspection.findFirst({
    where,
    orderBy: [{ conductedAt: 'desc' }, { createdAt: 'desc' }],
    select: sourceSelect,
  })
  if (!source) throw new Error('Completed check-out not found')
  return source
}

export type AsIsCopyPlan = ReturnType<typeof buildAsIsCopyPlan>

/// Builds deterministic IDs and flat room-owned storage paths for every copied room,
/// item, photo, poster and evidence link. The source check-out is never mutated.
export function buildAsIsCopyPlan(source: AsIsSource) {
  const storageCopies: { fromPath: string; toPath: string }[] = []

  const rooms = source.rooms.map((room) => {
    const newRoomId = randomUUID()
    const captureIdMap = new Map<string, string>()

    const captures = room.captures.map((capture) => {
      const newCaptureId = randomUUID()
      captureIdMap.set(capture.id, newCaptureId)

      const ext = pathExtension(capture.storagePath, 'jpg')
      const toPath = `${newRoomId}/${newCaptureId}.${ext}`
      storageCopies.push({ fromPath: capture.storagePath, toPath })

      let toPosterPath: string | null = null
      if (capture.posterPath) {
        const posterExt = pathExtension(capture.posterPath, 'webp')
        toPosterPath = `${newRoomId}/${newCaptureId}.poster.${posterExt}`
        storageCopies.push({ fromPath: capture.posterPath, toPath: toPosterPath })
      }

      return {
        id: newCaptureId,
        storagePath: toPath,
        posterPath: toPosterPath,
        mimeType: capture.mimeType,
        sizeBytes: capture.sizeBytes,
        note: capture.note,
        annotations: capture.annotations,
      }
    })

    const itemEvidence: { itemId: string; captureId: string }[] = []
    const items = room.items.map((item) => {
      const newItemId = randomUUID()
      for (const link of item.evidence) {
        const mappedCaptureId = captureIdMap.get(link.captureId)
        if (mappedCaptureId) {
          itemEvidence.push({ itemId: newItemId, captureId: mappedCaptureId })
        }
      }
      return {
        id: newItemId,
        name: item.name,
        category: item.category,
        condition: item.condition,
        quantity: item.quantity,
        notes: item.notes,
        identifier: item.identifier,
        meterReading: item.meterReading,
        propertyAssetId: item.propertyAsset?.active ? item.propertyAssetId : null,
      }
    })

    return {
      id: newRoomId,
      name: room.name,
      order: room.order,
      captures,
      items,
      itemEvidence,
    }
  })

  return { sourceId: source.id, rooms, storageCopies }
}

/// Duplicates every photo and poster into the new check-in's own storage paths.
/// Cleans up every object copied so far if any copy fails.
export async function copyAsIsMedia(plan: AsIsCopyPlan): Promise<string[]> {
  const copied: string[] = []
  try {
    for (let i = 0; i < plan.storageCopies.length; i += COPY_CONCURRENCY) {
      const batch = plan.storageCopies.slice(i, i + COPY_CONCURRENCY)
      const results = await Promise.allSettled(
        batch.map(async ({ fromPath, toPath }) => {
          await copyCapture(fromPath, toPath)
          return toPath
        }),
      )
      let firstError: unknown = null
      for (const result of results) {
        if (result.status === 'fulfilled') {
          copied.push(result.value)
        } else if (firstError === null) {
          firstError = result.reason
        }
      }
      if (firstError !== null) throw firstError
    }
    return copied
  } catch (error) {
    if (copied.length > 0) {
      await removeCaptures(copied).catch((cleanupError) => {
        console.error('Failed to clean up copied as-is media:', cleanupError)
      })
    }
    throw error
  }
}

/// Inserts the copied rooms (in `REVIEW` status), items, unstamped photo captures,
/// and item-evidence links inside the check-in creation transaction, and records
/// a property history entry.
export async function insertAsIsRooms(
  tx: Prisma.TransactionClient,
  inspectionId: string,
  actorId: string,
  plan: AsIsCopyPlan,
) {
  const baseTime = Date.now()
  let offset = 0

  for (const room of plan.rooms) {
    await tx.room.create({
      data: {
        id: room.id,
        inspectionId,
        name: room.name,
        order: room.order,
        status: 'REVIEW',
      },
    })

    if (room.captures.length > 0) {
      await tx.capture.createMany({
        data: room.captures.map((capture) => ({
          id: capture.id,
          roomId: room.id,
          kind: 'PHOTO',
          storagePath: capture.storagePath,
          posterPath: capture.posterPath,
          mimeType: capture.mimeType,
          sizeBytes: capture.sizeBytes,
          note: capture.note,
          annotations: capture.annotations == null
            ? Prisma.DbNull
            : (capture.annotations as Prisma.InputJsonValue),
          processedAt: null,
          createdAt: new Date(baseTime + offset++),
        })),
      })
    }

    if (room.items.length > 0) {
      await tx.inspectionItem.createMany({
        data: room.items.map((item) => ({
          id: item.id,
          roomId: room.id,
          name: item.name,
          category: item.category,
          condition: item.condition,
          quantity: item.quantity,
          notes: item.notes,
          identifier: item.identifier,
          meterReading: item.meterReading,
          propertyAssetId: item.propertyAssetId,
          editedByHuman: true,
          createdAt: new Date(baseTime + offset++),
        })),
      })
    }

    if (room.itemEvidence.length > 0) {
      await tx.itemEvidence.createMany({
        data: room.itemEvidence,
      })
    }
  }

  const photoCount = plan.rooms.reduce((sum, room) => sum + room.captures.length, 0)
  const roomCount = plan.rooms.length
  await recordEvent(tx, {
    ...await inspectionPlace(tx, inspectionId),
    actorId,
    kind: 'AS_IS_CHECK_IN_CREATED',
    summary: `started an as-is check-in from the last completed check-out (${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}, ${photoCount} ${photoCount === 1 ? 'photo' : 'photos'})`,
  })
}
