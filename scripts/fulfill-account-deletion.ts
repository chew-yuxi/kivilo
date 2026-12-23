import 'dotenv/config'
import { retireFindingDraftsForAccount, retireInspectionFindingPhotos } from '@/lib/finding-photos'
import { retireSoleSupportingDocuments, soleSupportingDocumentTenancy } from '@/lib/supporting-documents-retention'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from '@/lib/db'
import { sendAccountDeletionComplete } from '@/lib/email'
import { retirePlayBilling } from '@/lib/play-billing'
import { retireAppleBilling } from '@/lib/apple-billing'
import { retireAirwallexBilling } from '@/lib/airwallex-billing'
import { syncSubscription } from '@/lib/billing'
import { isLive } from '@/lib/plan'
import { stripe } from '@/lib/stripe'
import { listPrefix, removeCaptures } from '@/lib/storage'
import type { InspectionStatus } from '@/generated/prisma'
import { lockAgencyTenancy } from '@/lib/agency'

// This is an operator command, not an automatic cascade. Each retention choice must
// come from the company's approved policy. The request remains PROCESSING until every
// deleted room's Storage prefix is empty after outstanding signed URLs have expired.
const draftStatuses: InspectionStatus[] = ['DRAFT', 'CAPTURING', 'PROCESSING', 'REVIEW', 'FAILED']
// Presigned upload URLs last up to two hours. A further hour covers a request that
// started before the database row was deleted but reached Storage later.
const uploadWindow = 3 * 60 * 60 * 1000

async function removeAuthUser(authUserId: string) {
  await db.authUser.deleteMany({ where: { id: authUserId } })
}

async function deleteOwnedDraft(inspectionId: string, stakeholderId: string, requestId: string) {
  await db.$transaction(async (tx) => {
    const source = await tx.inspection.findUnique({ where: { id: inspectionId }, select: { tenancyId: true } })
    if (!source) return
    await lockAgencyTenancy(source.tenancyId, tx)
    // Send for signature takes this same row lock. If Send won, nothing is purged;
    // if deletion won, Send finds no inspection. Lock the tenancy too so a party
    // cannot be changed between the sole-party check and the cascade.
    const rows = await tx.$queryRaw<{
      id: string
      status: InspectionStatus
      conductedById: string | null
      landlordId: string
      tenantId: string
      agentId: string | null
      agencyId: string | null
    }[]>`
      SELECT i."id", i."status", i."conductedById",
             t."landlordId", t."tenantId", t."agentId", t."agencyId"
      FROM "Inspection" i JOIN "Tenancy" t ON t."id" = i."tenancyId"
      WHERE i."id" = ${inspectionId}
      FOR UPDATE OF i
    `
    if (rows.length === 0) return // A previous invocation completed this transaction.
    const current = rows[0]
    // Sharing takes the tenancy lock too. Read grants after acquiring it, so an
    // invitation committed while this transaction waited is visible before deleting.
    const sharedAccess = await tx.inspection.count({ where: {
      id: inspectionId,
      OR: [
        { accessGrants: { some: { stakeholderId: { not: stakeholderId } } } },
        { tenancy: { collaborators: { some: { stakeholderId: { not: stakeholderId } } } } },
      ],
    } })
    if (current.conductedById !== stakeholderId || !draftStatuses.includes(current.status) ||
        current.agencyId !== null ||
        current.landlordId !== stakeholderId || current.tenantId !== stakeholderId ||
        (current.agentId !== null && current.agentId !== stakeholderId) || sharedAccess) {
      throw new Error(`Inspection ${inspectionId} changed status, parties or access; review it before resuming deletion`)
    }
    const rooms = await tx.room.findMany({ where: { inspectionId }, select: { id: true } })
    const readyAt = new Date(Date.now() + uploadWindow)
    await tx.accountDeletionStoragePurge.createMany({
      data: rooms.map((room) => ({ requestId, roomId: room.id, readyAt })),
    })
    await retireInspectionFindingPhotos(tx, inspectionId)
    await tx.inspection.delete({ where: { id: inspectionId } })
  })
}

async function sweepRoom(roomId: string) {
  const { keys, commonPrefixes } = await listPrefix(roomId, { delimiter: '/' })
  if (commonPrefixes.length > 0) {
    throw new Error(`Room ${roomId} has a nested Storage folder; inspect it before deleting`)
  }
  if (keys.length === 0) return
  await removeCaptures(keys)
  const remaining = await listPrefix(roomId, { maxKeys: 1, delimiter: '/' })
  if (remaining.keys.length > 0 || remaining.commonPrefixes.length > 0) {
    throw new Error(`Room ${roomId} still has Storage objects after cleanup`)
  }
}

function solePartyTenancyFilter(stakeholderId: string) {
  return {
    agencyId: null,
    landlordId: stakeholderId,
    tenantId: stakeholderId,
    OR: [{ agentId: null }, { agentId: stakeholderId }],
    collaborators: { none: { stakeholderId: { not: stakeholderId } } },
  }
}

function hasNoClientSignatures(raw: unknown): boolean {
  return !Array.isArray(raw) || raw.length === 0
}

function extractChecklistStoragePaths(evidenceFiles: unknown, pdfPath: string | null): string[] {
  const paths: string[] = []
  if (Array.isArray(evidenceFiles)) {
    for (const item of evidenceFiles) {
      if (item && typeof item === 'object' && 'storagePath' in item) {
        const storagePath = (item as { storagePath?: unknown }).storagePath
        if (typeof storagePath === 'string' && storagePath.trim().length > 0) {
          paths.push(storagePath.trim())
        }
      }
    }
  }
  if (pdfPath && pdfPath.trim().length > 0) {
    paths.push(pdfPath.trim())
  }
  return [...new Set(paths)]
}

async function retireSoleCeaDrafts(stakeholderId: string) {
  const soleTenancy = solePartyTenancyFilter(stakeholderId)
  const draftAgreements = await db.ceaAgencyAgreement.findMany({
    where: {
      agentId: stakeholderId,
      agencyId: null,
      status: 'DRAFT',
      OR: [
        { tenancy: soleTenancy },
        {
          tenancyId: null,
          property: {
            agencyId: null,
            OR: [{ createdById: stakeholderId }, { createdById: null }],
            tenancies: { every: soleTenancy },
          },
        },
      ],
    },
    select: { id: true, tenancyId: true, propertyId: true },
  })
  for (const agreement of draftAgreements) {
    await db.$transaction(async (tx) => {
      if (agreement.tenancyId) {
        await lockAgencyTenancy(agreement.tenancyId, tx)
      } else {
        await tx.$queryRaw`SELECT "id" FROM "Property" WHERE "id" = ${agreement.propertyId} FOR KEY SHARE`
      }
      const current = await tx.ceaAgencyAgreement.findFirst({
        where: {
          id: agreement.id,
          agentId: stakeholderId,
          agencyId: null,
          status: 'DRAFT',
          OR: [
            { tenancy: soleTenancy },
            {
              tenancyId: null,
              property: {
                agencyId: null,
                OR: [{ createdById: stakeholderId }, { createdById: null }],
                tenancies: { every: soleTenancy },
              },
            },
          ],
        },
        select: { id: true, clientSignatures: true, pdfPath: true },
      })
      if (!current || !hasNoClientSignatures(current.clientSignatures)) return
      if (current.pdfPath) {
        await tx.storagePurge.createMany({
          data: [{ path: current.pdfPath, isPrefix: false, readyAt: new Date(Date.now() + uploadWindow) }],
          skipDuplicates: true,
        })
      }
      await tx.ceaAgencyAgreement.delete({ where: { id: current.id } })
    })
  }

  const draftChecklists = await db.ceaRentalChecklist.findMany({
    where: {
      agentId: stakeholderId,
      agencyId: null,
      status: 'DRAFT',
      tenancy: soleTenancy,
    },
    select: { id: true, tenancyId: true },
  })
  for (const checklist of draftChecklists) {
    await db.$transaction(async (tx) => {
      await lockAgencyTenancy(checklist.tenancyId, tx)
      const current = await tx.ceaRentalChecklist.findFirst({
        where: {
          id: checklist.id,
          agentId: stakeholderId,
          agencyId: null,
          status: 'DRAFT',
          tenancy: soleTenancy,
        },
        select: {
          id: true,
          evidenceFiles: true,
          pdfPath: true,
          landlordAcknowledgement: true,
          tenantAcknowledgement: true,
        },
      })
      if (!current || current.landlordAcknowledgement !== null || current.tenantAcknowledgement !== null) return
      const paths = extractChecklistStoragePaths(current.evidenceFiles, current.pdfPath)
      if (paths.length > 0) {
        const readyAt = new Date(Date.now() + uploadWindow)
        await tx.storagePurge.createMany({
          data: paths.map((path) => ({ path, isPrefix: false, readyAt })),
          skipDuplicates: true,
        })
      }
      await tx.ceaRentalChecklist.delete({ where: { id: current.id } })
    })
  }
}

export async function fulfillAccountDeletion(requestId: string | undefined, policyVersion: string | undefined) {
  if (!requestId || !policyVersion ||
      process.env.KIVILO_RETAIN_SIGNED_RECORDS !== '1' ||
      process.env.KIVILO_DELETE_SOLE_UNSIGNED_RECORDS !== '1' ||
      process.env.KIVILO_RETAIN_SHARED_UNSIGNED_RECORDS !== '1') {
    throw new Error(
      'Usage: Set KIVILO_RETENTION_POLICY_VERSION=<approved version>, ' +
      'KIVILO_RETAIN_SIGNED_RECORDS=1, KIVILO_DELETE_SOLE_UNSIGNED_RECORDS=1, ' +
      'KIVILO_RETAIN_SHARED_UNSIGNED_RECORDS=1, then run ' +
      'pnpm exec tsx scripts/fulfill-account-deletion.ts <request id>',
    )
  }
  const request = await db.accountDeletionRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { stakeholder: true },
  })

  // An operational workspace survives its members. Require an explicit handover
  // before deleting an owner, even if this request predates team ownership.
  if (await db.agencyMembership.count({ where: { stakeholderId: request.stakeholderId, role: 'OWNER', status: 'ACTIVE' } })) {
    throw new Error('Transfer team ownership and step down as owner before fulfilling this account deletion request')
  }

  if (request.status !== 'COMPLETED') {
    if (request.processingPolicyVersion && request.processingPolicyVersion !== policyVersion) {
      throw new Error('This deletion request is already processing under a different retention policy version')
    }
    if (request.status === 'REQUESTED') {
      await db.accountDeletionRequest.update({
        where: { id: requestId, status: 'REQUESTED' },
        data: { status: 'PROCESSING', processingPolicyVersion: policyVersion },
      })
    } else if (!request.processingPolicyVersion) {
      await db.accountDeletionRequest.update({
        where: { id: requestId, status: 'PROCESSING' },
        data: { processingPolicyVersion: policyVersion },
      })
    }
    const person = request.stakeholder
    if (person.authUserId) await removeAuthUser(person.authUserId)

    // Stop account-specific deliveries immediately, even when media cleanup keeps
    // the request PROCESSING for several hours. Reruns may safely repeat this.
    await db.$transaction([
      db.deviceInstallation.deleteMany({ where: { stakeholderId: person.id } }),
      db.notification.deleteMany({ where: { recipientId: person.id } }),
      db.errorEvent.deleteMany({ where: { stakeholderId: person.id } }),
      db.productEvent.deleteMany({ where: { stakeholderId: person.id } }),
      db.accountAcquisition.deleteMany({ where: { stakeholderId: person.id } }),
      db.tenancyCollaborator.deleteMany({ where: { stakeholderId: person.id } }),
      db.inspectionAccessGrant.deleteMany({ where: { stakeholderId: person.id } }),
      db.supportCase.deleteMany({ where: { stakeholderId: person.id } }),
      db.stagingCreditLedger.deleteMany({ where: { stakeholderId: person.id } }),
      db.agentSocialChannel.deleteMany({ where: { stakeholderId: person.id } }),
    ])

    // A plan this person pays for would keep charging their card after they are gone,
    // so it is canceled now and the workspace drops to Free. Clearing the manager lets a
    // teammate subscribe again, on a customer of their own: the portal only ever opens
    // for the member who manages the plan, so nobody reaches the deleted payer's invoices.
    // Stripe is re-read first, so a rerun after a partial failure never cancels twice.
    await retirePlayBilling(person.id)
    // Apple requires the subscriber to cancel in their Apple Account. Keep a
    // tombstone so a renewed/restored receipt cannot recreate an erased account.
    await retireAppleBilling(person.id)
    // Cancel any active Airwallex subscriptions and close pending checkouts so
    // an erased user is never billed after deletion.
    await retireAirwallexBilling(person.id)
    const managed = await db.subscription.findMany({ where: { managedById: person.id } })
    for (const { stripeSubscriptionId, status } of managed) {
      if (!stripeSubscriptionId || !isLive(status)) continue
      const current = await stripe().subscriptions.retrieve(stripeSubscriptionId)
      if (current.status !== 'canceled') await stripe().subscriptions.cancel(stripeSubscriptionId)
      await syncSubscription(stripeSubscriptionId)
    }
    await db.subscription.updateMany({ where: { managedById: person.id }, data: { managedById: null } })

    await retireFindingDraftsForAccount(person.id)
    await retireSoleSupportingDocuments(person.id)
    await retireSoleCeaDrafts(person.id)

    // An inspection can be this agent's work while also being a landlord's or
    // tenant's record. Keep that shared work under the explicit retention choice.
    // Only a draft whose conductor, parties and access grants are this account can
    // be deleted without erasing another person's unsigned record.
    const soleDrafts = await db.inspection.findMany({
      where: {
        conductedById: person.id,
        status: { in: draftStatuses },
        accessGrants: { none: { stakeholderId: { not: person.id } } },
        tenancy: {
          agencyId: null,
          landlordId: person.id,
          tenantId: person.id,
          OR: [{ agentId: null }, { agentId: person.id }],
          collaborators: { none: { stakeholderId: { not: person.id } } },
        },
      },
      select: { id: true },
    })
    for (const inspection of soleDrafts) {
      await deleteOwnedDraft(inspection.id, person.id, requestId)
    }

    const pendingPurges = await db.accountDeletionStoragePurge.findMany({
      where: { requestId, completedAt: null },
      orderBy: { readyAt: 'asc' },
    })
    for (const purge of pendingPurges) {
      if (purge.readyAt > new Date()) continue
      await sweepRoom(purge.roomId)
      await db.accountDeletionStoragePurge.update({
        where: { id: purge.id },
        data: { completedAt: new Date() },
      })
    }

    // Report branding carries licence numbers and a phone number. Signed reports keep
    // their content; their header simply stops naming an agency. The logo is removed
    // before the row, and removing an absent object succeeds, so a rerun after a
    // failure here repeats safely.
    const branding = await db.agentBranding.findUnique({ where: { stakeholderId: person.id } })
    if (branding?.logoPath) {
      await removeCaptures([branding.logoPath])
    }

    await db.$transaction(async (tx) => {
      const current = await tx.$queryRaw<{
        status: 'REQUESTED' | 'PROCESSING' | 'COMPLETED'
        processingPolicyVersion: string | null
      }[]>`
        SELECT "status", "processingPolicyVersion" FROM "AccountDeletionRequest"
        WHERE "id" = ${requestId} FOR UPDATE
      `
      if (current.length !== 1 || current[0].status !== 'PROCESSING' ||
          current[0].processingPolicyVersion !== policyVersion) {
        throw new Error('Deletion request status or retention policy changed; inspect it before completing')
      }

      const soleDraftsLeft = await tx.inspection.count({
        where: {
          conductedById: person.id,
          status: { in: draftStatuses },
          accessGrants: { none: { stakeholderId: { not: person.id } } },
          tenancy: {
            agencyId: null,
            landlordId: person.id,
            tenantId: person.id,
            OR: [{ agentId: null }, { agentId: person.id }],
            collaborators: { none: { stakeholderId: { not: person.id } } },
          },
        },
      })
      const storageLeft = await tx.accountDeletionStoragePurge.count({
        where: { requestId, completedAt: null },
      })
      const soleDocumentsLeft = await tx.supportingDocumentRequest.count({
        where: { tenancy: soleSupportingDocumentTenancy(person.id) },
      })
      // A capture or room deleted before this request can still have an independent
      // Storage tombstone. Wait for near-term tombstones (within 24 hours, covering
      // active upload URL expiry windows) while allowing 30-day bin tombstones to
      // drain through the scheduled trash worker instead of blocking account deletion.
      const generalStorageLeft = await tx.storagePurge.count({
        where: {
          completedAt: null,
          readyAt: { lte: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        },
      })
      if (soleDraftsLeft || soleDocumentsLeft || storageLeft || generalStorageLeft) {
        throw new Error(`Deletion remains PROCESSING: ${soleDraftsLeft} sole-party drafts, ${soleDocumentsLeft} sole-party document requests, ${storageLeft} request room prefixes, and ${generalStorageLeft} general Storage tombstones await cleanup. Rerun the Storage purge worker after signed upload URLs expire, then retry this request.`)
      }

      // Remaining unsigned records involve another party, conductor or collaborator. The
      // operator explicitly accepted retaining them under the named policy.
      const sharedUnsigned = await tx.inspection.count({
        where: {
          status: { in: draftStatuses },
          OR: [
            { conductedById: person.id },
            { tenancy: { OR: [
              { agentId: person.id },
              { landlordId: person.id },
              { tenantId: person.id },
            ] } },
          ],
        },
      })
      const signedReferences = await tx.inspection.count({
        where: {
          status: { in: ['AWAITING_SIGNATURE', 'COMPLETED'] },
          OR: [
            { conductedById: person.id },
            { tenancy: { OR: [
              { agentId: person.id },
              { landlordId: person.id },
              { tenantId: person.id },
            ] } },
            { signatures: { some: { stakeholderId: person.id } } },
          ],
        },
      })

      const documentReferences = await tx.supportingDocumentRequest.count({
        where: { OR: [
          { requestedById: person.id },
          { files: { some: { submittedById: person.id } } },
        ] },
      })
      const confirmedClauseReferences = await tx.tenancy.count({
        where: { minorRepairClause: { path: ['confirmedBy', 'id'], equals: person.id } },
      })
      // Statutory 5-year CEA and AML/CFT CDD records must preserve actor names
      // and tenancy agent links so compliance packs remain verifiable.
      const [
        ceaAgreementRefs,
        ceaChecklistRefs,
        cddCaseRefs,
        cddRiskRefs,
        cddParticularsRefs,
        screeningDecisionRefs,
        cddEventRef,
      ] = await Promise.all([
        tx.ceaAgencyAgreement.count({
          where: { agentId: person.id, status: { not: 'DRAFT' } },
        }),
        tx.ceaRentalChecklist.count({
          where: { agentId: person.id, status: { not: 'DRAFT' } },
        }),
        tx.cddCase.count({
          where: { OR: [{ agentId: person.id }, { clientId: person.id }] },
        }),
        tx.cddRiskAssessment.count({
          where: { OR: [{ assessedById: person.id }, { approvedById: person.id }] },
        }),
        tx.cddParticulars.count({
          where: { OR: [{ idSightedById: person.id }, { submittedById: person.id }] },
        }),
        tx.screeningCandidate.count({
          where: { decidedById: person.id },
        }),
        tx.cddEvent.findFirst({
          where: { actorId: person.id },
          select: { id: true },
        }),
      ])
      const ceaAndCddReferences =
        ceaAgreementRefs +
        ceaChecklistRefs +
        cddCaseRefs +
        cddRiskRefs +
        cddParticularsRefs +
        screeningDecisionRefs +
        (cddEventRef ? 1 : 0)

      // A tenancy with no inspections or statutory CEA/CDD records has no signed
      // or regulated record to keep an agent link for.
      await tx.tenancy.updateMany({
        where: {
          agentId: person.id,
          inspections: { none: {} },
          ceaAgencyAgreements: { none: {} },
          ceaRentalChecklist: null,
          cddCases: { none: {} },
        },
        data: { agentId: null },
      })

      // These belong only to the account, not to other parties' tenancy history.
      // The notification cascade also removes queued push deliveries and emailTo.
      if (await tx.agencyMembership.count({ where: { stakeholderId: person.id, role: 'OWNER', status: 'ACTIVE' } })) {
        throw new Error('Transfer team ownership and step down as owner before fulfilling this account deletion request')
      }
      await tx.agencyMembership.deleteMany({ where: { stakeholderId: person.id, status: 'INVITED' } })
      await tx.agencyMembership.updateMany({
        where: { stakeholderId: person.id, status: 'ACTIVE' },
        data: { status: 'REMOVED', removedAt: new Date() },
      })

      await tx.deviceInstallation.deleteMany({ where: { stakeholderId: person.id } })
      await tx.notification.deleteMany({ where: { recipientId: person.id } })
      await tx.accountAcquisition.deleteMany({ where: { stakeholderId: person.id } })
      await tx.tenancyCollaborator.deleteMany({ where: { stakeholderId: person.id } })
      await tx.inspectionAccessGrant.deleteMany({ where: { stakeholderId: person.id } })
      await tx.supportCase.deleteMany({ where: { stakeholderId: person.id } })
      await tx.stagingCreditLedger.deleteMany({ where: { stakeholderId: person.id } })
      await tx.agentSocialChannel.deleteMany({ where: { stakeholderId: person.id } })
      // Unpublish public listings and clear viewer enquiries on properties belonging
      // solely to this account so contact details never stay live after deletion.
      const soleListings = await tx.propertyListing.findMany({
        where: {
          property: {
            agencyId: null,
            OR: [
              { createdById: person.id },
              { tenancies: { some: { agentId: person.id } } },
            ],
            tenancies: {
              every: {
                landlordId: person.id,
                tenantId: person.id,
                OR: [{ agentId: null }, { agentId: person.id }],
                collaborators: { none: { stakeholderId: { not: person.id } } },
              },
            },
          },
        },
        select: { id: true },
      })
      const soleListingIds = soleListings.map((l) => l.id)
      if (soleListingIds.length > 0) {
        await tx.listingEnquiry.deleteMany({ where: { listingId: { in: soleListingIds } } })
        await tx.propertyListing.updateMany({
          where: { id: { in: soleListingIds } },
          data: {
            published: false,
            whatsappNumber: null,
            agentName: null,
            agentCea: null,
            agencyName: null,
            agencyLicence: null,
            agencyPhone: null,
            closedReason: null,
            closedAt: null,
          },
        })
      }
      await tx.cobrokeGrant.updateMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { approvedById: person.id },
            ...(soleListingIds.length > 0 ? [{ listingId: { in: soleListingIds } }] : []),
          ],
        },
        data: { status: 'REVOKED' },
      })
      // The logo object went before this transaction; see above.
      await tx.agentBranding.deleteMany({ where: { stakeholderId: person.id } })

      await tx.stakeholder.update({
        where: { id: person.id },
        data: {
          authUserId: null,
          email: null,
          phone: null,
          idNumber: null,
          referralCode: null,
          name: signedReferences || sharedUnsigned || documentReferences || confirmedClauseReferences || ceaAndCddReferences ? person.name : 'Deleted user',
        },
      })
      await tx.accountDeletionRequest.update({
        where: { id: requestId },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          fulfilledUnderPolicy: policyVersion,
        },
      })
    }, { isolationLevel: 'Serializable', timeout: 30_000 })
  }

  // Keep the recipient address only until the completion notice is confirmed.
  if (request.email && !request.notificationSentAt) {
    await sendAccountDeletionComplete(request.email, requestId)
    await db.accountDeletionRequest.update({
      where: { id: requestId },
      data: { email: null, notificationSentAt: new Date() },
    })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fulfillAccountDeletion(process.argv[2], process.env.KIVILO_RETENTION_POLICY_VERSION)
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
    .finally(async () => db.$disconnect())
}
