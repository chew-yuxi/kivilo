import { db } from '@/lib/db'
import { captureExists, listPrefix, removeCaptures } from '@/lib/storage'
import type { StoragePurge } from '@/generated/prisma'

// Run this operator command again after failures and whenever pending tombstones
// become ready. A signed upload URL can write for two hours after the row was
// deleted, so the extra hour is intentional. Never remove an object earlier.
const uploadWindow = 3 * 60 * 60 * 1000

async function purgeObject(path: string) {
  if (await captureExists(path)) {
    await removeCaptures([path])
  }
  if (await captureExists(path)) {
    throw new Error(`Storage object ${path} is still present after removal`)
  }
}

async function purgePrefix(prefix: string) {
  // Room and addendum uploads are direct children of their prefix. Verify there are
  // no nested sub-prefixes, delete all objects under the prefix, and confirm empty.
  const { keys, commonPrefixes } = await listPrefix(prefix, { delimiter: '/' })
  if (commonPrefixes.length > 0) {
    throw new Error(`Prefix ${prefix} has a nested Storage folder; inspect it before deleting`)
  }
  if (keys.length === 0) return
  await removeCaptures(keys)
  const remaining = await listPrefix(prefix, { maxKeys: 1, delimiter: '/' })
  if (remaining.keys.length > 0 || remaining.commonPrefixes.length > 0) {
    throw new Error(`Prefix ${prefix} still has Storage objects after cleanup`)
  }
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
    // The path may be a video's poster, a draft update's photo, or a cropped poster derivative.
    const paths = purge.path.endsWith('.poster.webp')
      ? [purge.path, purge.path.slice(0, -'.poster.webp'.length)]
      : [purge.path]
    const inUse = async () => {
      const existing =
        await db.capture.findFirst({
          where: { OR: [{ storagePath: { in: paths } }, { posterPath: { in: paths } }] },
          select: { id: true },
        }) ?? await db.reportAddendumPhoto.findFirst({
          where: { storagePath: { in: paths } }, select: { id: true },
        }) ?? await db.findingPhoto.findFirst({
          where: { storagePath: { in: paths }, OR: [{ deletedAt: null }, { publishedAt: { not: null } }] },
          select: { clientId: true },
        }) ?? await db.maintenanceEvidence.findFirst({
          where: { storagePath: { in: paths } }, select: { id: true },
        }) ?? await db.supportingDocumentFile.findFirst({
          where: { storagePath: { in: paths } }, select: { id: true },
        }) ?? await db.propertyFloorPlan.findFirst({
          where: { OR: [{ storagePath: { in: paths } }, { posterPath: { in: paths } }] }, select: { id: true },
        }) ?? await db.marketingAsset.findFirst({
          where: { OR: [{ storagePath: { in: paths } }, { posterPath: { in: paths } }] },
          select: { id: true },
        }) ?? await db.assessmentVersion.findFirst({
          where: {
            OR: paths.flatMap((path) => [
              { snapshot: { path: ['findings'], array_contains: [{ photos: [{ storagePath: path }] }] } },
              { snapshot: { path: ['findings'], array_contains: [{ maintenanceEvidence: { evidence: [{ storagePath: path }] } }] } },
            ]),
          },
          select: { id: true },
        })
      if (existing) return existing

      const agreementPdfs = await db.ceaAgencyAgreement.findMany({
        where: { pdfPath: { in: paths } },
        select: { pdfPath: true },
      })
      if (agreementPdfs.length > 0) return agreementPdfs[0]

      const checklistPdfs = await db.ceaRentalChecklist.findMany({
        where: { pdfPath: { in: paths } },
        select: { pdfPath: true },
      })
      if (checklistPdfs.length > 0) return checklistPdfs[0]

      const evidencePaths = paths.filter(
        (path) => path.startsWith('cea/checklists/') && path.includes('/evidence/'),
      )
      if (evidencePaths.length > 0) {
        const checklistIds = [
          ...new Set(
            evidencePaths
              .map((path) => /^cea\/checklists\/([^/]+)\/evidence\//.exec(path)?.[1])
              .filter((id): id is string => Boolean(id)),
          ),
        ]
        const checklists = await db.ceaRentalChecklist.findMany({
          where: checklistIds.length > 0 ? { id: { in: checklistIds } } : undefined,
          select: { id: true, evidenceFiles: true },
        })
        const pathSet = new Set(evidencePaths)
        for (const checklist of checklists) {
          const files = (checklist.evidenceFiles ?? []) as Array<{ storagePath?: unknown }>
          if (files.some((file) => typeof file.storagePath === 'string' && pathSet.has(file.storagePath))) {
            return { id: checklist.id }
          }
        }
      }
      return null
    }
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
