import { db } from '@/lib/db'
import { lockPropertyRecords, protectedPropertyHistory } from '@/lib/property-management'
import { purgeStorageEntry } from '@/lib/storage-purge'

// Moving to trash never deletes bytes. Only expiry cascades the draft rows, and
// durable media tombstones survive that cascade for independent, verified retries.
export async function purgeExpiredProperty(propertyId: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    await lockPropertyRecords(tx, propertyId)
    const expired = await tx.property.findFirst({
      where: { id: propertyId, trashedAt: { not: null }, trashExpiresAt: { lte: now } },
      select: { id: true },
    })
    if (!expired) return 'not_due' as const
    if (await tx.property.findFirst({
      where: { AND: [{ id: propertyId }, protectedPropertyHistory] }, select: { id: true },
    })) return 'protected' as const

    const rooms = await tx.room.findMany({
      where: { inspection: { tenancy: { propertyId } } }, select: { id: true },
    })
    const photos = await tx.findingPhoto.findMany({
      where: { draft: { inspection: { tenancy: { propertyId } } } }, select: { storagePath: true },
    })
    const documents = await tx.supportingDocumentRequest.findMany({
      where: { tenancy: { propertyId } }, select: { id: true, tenancyId: true },
    })
    const floorPlans = await tx.propertyFloorPlan.findMany({
      where: { propertyId }, select: { storagePath: true, posterPath: true },
    })
    const marketingAssets = await tx.marketingAsset.findMany({
      where: { propertyId }, select: { storagePath: true, posterPath: true },
    })
    const draftAgreements = await tx.ceaAgencyAgreement.findMany({
      where: { propertyId }, select: { id: true, pdfPath: true },
    })
    const draftChecklists = await tx.ceaRentalChecklist.findMany({
      where: { propertyId }, select: { id: true, pdfPath: true, evidenceFiles: true },
    })
    const checklistEvidencePaths = draftChecklists.flatMap(({ evidenceFiles }) =>
      Array.isArray(evidenceFiles)
        ? evidenceFiles
            .map((entry) => (entry && typeof entry === 'object' ? (entry as { storagePath?: unknown }).storagePath : null))
            .filter((p): p is string => typeof p === 'string' && p.length > 0)
        : [],
    )
    const readyAt = new Date(now.getTime() + 3 * 3600_000)
    await tx.storagePurge.createMany({
      data: [
        ...rooms.map(({ id }) => ({ path: id, isPrefix: true, readyAt })),
        ...photos.map(({ storagePath }) => ({ path: storagePath, isPrefix: false, readyAt })),
        ...documents.map(({ id, tenancyId }) => ({
          path: `supporting-documents/${tenancyId}/${id}`, isPrefix: true, readyAt,
        })),
        ...floorPlans.flatMap(({ storagePath, posterPath }) => [
          { path: storagePath, isPrefix: false, readyAt },
          ...(posterPath ? [{ path: posterPath, isPrefix: false, readyAt }] : []),
        ]),
        ...marketingAssets.flatMap(({ storagePath, posterPath }) => [
          { path: storagePath, isPrefix: false, readyAt },
          ...(posterPath ? [{ path: posterPath, isPrefix: false, readyAt }] : []),
        ]),
        ...draftAgreements.flatMap(({ pdfPath }) => (pdfPath ? [{ path: pdfPath, isPrefix: false, readyAt }] : [])),
        ...draftChecklists.flatMap(({ pdfPath }) => (pdfPath ? [{ path: pdfPath, isPrefix: false, readyAt }] : [])),
        ...checklistEvidencePaths.map((storagePath) => ({ path: storagePath, isPrefix: false, readyAt })),
      ],
      skipDuplicates: true,
    })
    if (draftAgreements.length > 0) {
      await tx.ceaAgencyAgreement.deleteMany({ where: { propertyId } })
    }
    if (draftChecklists.length > 0) {
      await tx.ceaRentalChecklist.deleteMany({ where: { propertyId } })
    }
    await tx.property.delete({ where: { id: propertyId } })
    return 'deleted' as const
  }, { timeout: 15000 })
}

export async function emptyExpiredPropertyTrash(now = new Date()) {
  const result = { deleted: 0, protected: 0, binExpired: 0, mediaDeleted: 0, failed: [] as string[] }
  let propertyCursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const expired = await db.property.findMany({
      where: {
        AND: [
          { trashedAt: { not: null }, trashExpiresAt: { lte: now } },
          { NOT: protectedPropertyHistory },
        ],
      },
      orderBy: [{ trashExpiresAt: 'asc' }, { id: 'asc' }],
      ...(propertyCursor ? { cursor: { id: propertyCursor }, skip: 1 } : {}),
      take: 50,
      select: { id: true },
    })
    if (expired.length === 0) break
    for (const property of expired) {
      try {
        const outcome = await purgeExpiredProperty(property.id, now)
        if (outcome === 'deleted') result.deleted++
        if (outcome === 'protected') result.protected++
      } catch (error) {
        console.error('Property trash cleanup failed:', property.id, error)
        result.failed.push(property.id)
      }
    }
    if (expired.length < 50) break
    propertyCursor = expired[expired.length - 1].id
  }
  // A bin item past its 30 days can no longer be restored. Its media tombstones fall
  // due at the same moment and are removed below like any other.
  result.binExpired = (await db.binItem.deleteMany({ where: { expiresAt: { lte: now } } })).count
  // Purge expired 24-hour Dilisense PEP cache rows to bound PII retention.
  await db.dilisenseCache.deleteMany({ where: { expiresAt: { lte: now } } })
  const cutoff = new Date(now.getTime() - 3 * 3600_000)
  let mediaCursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const media = await db.storagePurge.findMany({
      where: { completedAt: null, readyAt: { lte: now }, createdAt: { lte: cutoff } },
      orderBy: [{ readyAt: 'asc' }, { id: 'asc' }],
      ...(mediaCursor ? { cursor: { id: mediaCursor }, skip: 1 } : {}),
      take: 100,
    })
    if (media.length === 0) break
    for (const purge of media) {
      try {
        if (await purgeStorageEntry(purge) === 'completed') result.mediaDeleted++
      } catch (error) {
        console.error('Property media cleanup failed:', purge.id, error)
        result.failed.push(purge.id)
      }
    }
    if (media.length < 100) break
    mediaCursor = media[media.length - 1].id
  }
  return result
}
