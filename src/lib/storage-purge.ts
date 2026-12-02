import { db } from '@/lib/db'
import { CAPTURE_BUCKET, captureExists, serviceClient } from '@/lib/storage'
import type { StoragePurge } from '@/generated/prisma'

// Run this operator command again after failures and whenever pending tombstones
// become ready. A signed upload URL can write for two hours after the row was
// deleted, so the extra hour is intentional. Never remove an object earlier.
const uploadWindow = 3 * 60 * 60 * 1000

async function purgeObject(path: string) {
  const storage = serviceClient().storage.from(CAPTURE_BUCKET)
  if (await captureExists(path)) {
    const removed = await storage.remove([path])
    if (removed.error) throw removed.error
  }
  if (await captureExists(path)) {
    throw new Error(`Storage object ${path} is still present after removal`)
  }
}

async function purgePrefix(prefix: string) {
  const storage = serviceClient().storage.from(CAPTURE_BUCKET)
  // Room and addendum uploads are direct children of their prefix. Restart at offset
  // zero as the folder shrinks, then verify an empty listing before completion.
  for (let pass = 0; pass < 100; pass++) {
    const { data, error } = await storage.list(prefix, { limit: 1000, offset: 0 })
    if (error) throw error
    const objects = data ?? []
    if (objects.length === 0) return
    if (objects.some((object) => object.id === null)) {
      throw new Error(`Prefix ${prefix} has a nested Storage folder; inspect it before deleting`)
    }
    const paths = objects.map((object) => `${prefix}/${object.name}`)
    for (let start = 0; start < paths.length; start += 100) {
      const removed = await storage.remove(paths.slice(start, start + 100))
      if (removed.error) throw removed.error
    }
  }
  throw new Error(`Prefix ${prefix} still has Storage objects after 100 cleanup passes`)
}

export async function purgeStorageEntry(purge: StoragePurge) {
  // Enforce the delay against both timestamps, even if readyAt was set too early.
  if (purge.readyAt.getTime() > Date.now() || purge.createdAt.getTime() + uploadWindow > Date.now()) {
    return 'waiting'
  }
  if (purge.isPrefix) {
    const addendumId = /^addenda\/([A-Za-z0-9]+)$/.exec(purge.path)?.[1]
    const documentRequestId = /^supporting-documents\/[^/]+\/([^/]+)$/.exec(purge.path)?.[1]
    const inUse = () => documentRequestId
      ? db.supportingDocumentRequest.findUnique({ where: { id: documentRequestId }, select: { id: true } })
      : addendumId
      ? db.reportAddendum.findUnique({ where: { id: addendumId }, select: { id: true } })
      : db.room.findUnique({ where: { id: purge.path }, select: { id: true } })
    if (await inUse()) {
      throw new Error(`Prefix ${purge.path} still belongs to a report; refusing prefix purge`)
    }
    await purgePrefix(purge.path)
    if (await inUse()) {
      throw new Error(`Prefix ${purge.path} reappeared during prefix purge`)
    }
    // Their posters sat beside them and went with the prefix.
    await db.photoPoster.deleteMany({ where: { sourcePath: { startsWith: `${purge.path}/` } } })
  } else {
    // The path may be a video's poster or a draft update's photo.
    const inUse = async () =>
      await db.capture.findFirst({
        where: { OR: [{ storagePath: purge.path }, { posterPath: purge.path }] },
        select: { id: true },
      }) ?? await db.reportAddendumPhoto.findFirst({
        where: { storagePath: purge.path }, select: { id: true },
      }) ?? await db.findingPhoto.findFirst({
        where: { storagePath: purge.path, OR: [{ deletedAt: null }, { publishedAt: { not: null } }] },
        select: { clientId: true },
      }) ?? await db.supportingDocumentFile.findFirst({
        where: { storagePath: purge.path }, select: { id: true },
      }) ?? await db.propertyFloorPlan.findFirst({
        where: { OR: [{ storagePath: purge.path }, { posterPath: purge.path }] }, select: { id: true },
      }) ?? await db.marketingAsset.findFirst({
        where: { OR: [{ storagePath: purge.path }, { posterPath: purge.path }] },
        select: { id: true },
      }) ?? await db.assessmentVersion.findFirst({
        where: { snapshot: { path: ['findings'], array_contains: [{ photos: [{ storagePath: purge.path }] }] } },
        select: { id: true },
      })
    if (await inUse()) {
      throw new Error(`Object ${purge.path} still belongs to a report; refusing object purge`)
    }
    await purgeObject(purge.path)
    if (await inUse()) {
      throw new Error(`Object ${purge.path} reappeared during object purge`)
    }
    // A finding, repair or update photo's poster goes with it (src/lib/poster.ts). The
    // path is checked even with no row, in case the row write failed after the upload.
    await purgeObject(`${purge.path}.poster.webp`)
    await db.photoPoster.deleteMany({ where: { sourcePath: purge.path } })
  }
  await db.storagePurge.updateMany({
    where: { id: purge.id, completedAt: null },
    data: { completedAt: new Date() },
  })
  return 'completed'
}
