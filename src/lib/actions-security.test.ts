import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '@/generated/prisma/client'

const mockState = vi.hoisted(() => ({
  agent: { id: 'agent-1', name: 'Agent One', email: 'agent@example.com', teamId: null as string | null },
  requireAgent: vi.fn(),
  authorizeItem: vi.fn(),
  authorizeInspection: vi.fn(),
  authorizeRoom: vi.fn(),
  lockAgentInspection: vi.fn(),
  lockAgencyTenancy: vi.fn(),
  lockAgency: vi.fn(),
  requireAgencyMembership: vi.fn(),
  lockInspection: vi.fn(),
  inspectionScope: vi.fn(() => ({ id: { not: '' } })),
  tenancyScope: vi.fn(() => ({ agentId: 'agent-1' })),
  assertNotCountersigned: vi.fn(),
  assertWithinStorageQuota: vi.fn(),
  captureExists: vi.fn(),
  captureInfo: vi.fn(),
  createUploadUrl: vi.fn(),
  removeCaptures: vi.fn(),
  makePhotoCapturePoster: vi.fn(),
  recordEvent: vi.fn(),
  recordBurst: vi.fn(),
  inspectionPlace: vi.fn(),
  claimFindingPhotoDraft: vi.fn(),
  revalidatePath: vi.fn(),
  tx: {
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
    inspectionItem: {
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    itemEvidence: {
      create: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    capture: {
      count: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    maintenanceCase: {
      findFirst: vi.fn(),
    },
    finding: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    room: {
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      updateMany: vi.fn(),
    },
    tenancy: {
      findUniqueOrThrow: vi.fn(),
    },
    storagePurge: {
      findUnique: vi.fn(),
    },
    inspection: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
  db: {
    $transaction: vi.fn(),
    finding: { findUnique: vi.fn() },
    capture: { findUnique: vi.fn(), findFirst: vi.fn() },
    storagePurge: { findUnique: vi.fn() },
    inspection: { findUnique: vi.fn(), findFirst: vi.fn() },
    inspectionItem: { findUnique: vi.fn() },
  },
}))

vi.mock('@/lib/db', () => ({ db: mockState.db }))
vi.mock('@/lib/auth', () => ({
  requireAgent: mockState.requireAgent,
  authorizeItem: mockState.authorizeItem,
  authorizeInspection: mockState.authorizeInspection,
  authorizeRoom: mockState.authorizeRoom,
  lockAgentInspection: mockState.lockAgentInspection,
  lockInspection: mockState.lockInspection,
  inspectionScope: mockState.inspectionScope,
  tenancyScope: mockState.tenancyScope,
  managedTenancies: vi.fn(() => ({})),
  standalonePropertyScope: vi.fn(() => ({})),
  assertOpen: vi.fn(),
  assertNotCountersigned: mockState.assertNotCountersigned,
}))
vi.mock('@/lib/agency', () => ({
  lockAgencyTenancy: mockState.lockAgencyTenancy,
  lockAgency: mockState.lockAgency,
  requireAgencyMembership: mockState.requireAgencyMembership,
}))
vi.mock('@/lib/storage', () => ({
  captureExists: mockState.captureExists,
  captureInfo: mockState.captureInfo,
  createUploadUrl: mockState.createUploadUrl,
  removeCaptures: mockState.removeCaptures,
  makePhotoCapturePoster: mockState.makePhotoCapturePoster,
  copyCapture: vi.fn(),
  signCaptureUrl: vi.fn(),
  CAPTURE_PHOTO_MAX_BYTES: 15 * 1024 * 1024,
  CAPTURE_VIDEO_MAX_BYTES: 100 * 1024 * 1024,
  CAPTURE_VIDEO_MAX_DURATION_SEC: 60,
  CAPTURE_MAX_VIDEOS_PER_ROOM: 2,
}))
vi.mock('@/lib/storage-quota', () => ({
  assertWithinStorageQuota: mockState.assertWithinStorageQuota,
}))
vi.mock('@/lib/property-history', () => ({
  recordEvent: mockState.recordEvent,
  recordBurst: mockState.recordBurst,
  inspectionPlace: mockState.inspectionPlace,
  tenancyPlace: vi.fn(),
  fieldChanges: vi.fn(() => []),
}))
vi.mock('@/lib/finding-photos', () => ({
  claimFindingPhotoDraft: mockState.claimFindingPhotoDraft,
}))
vi.mock('next/cache', () => ({
  revalidatePath: mockState.revalidatePath,
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}))

import {
  createInspection,
  registerCapture,
  requestUploadUrl,
  updateFinding,
  updateItem,
} from './actions'

describe('actions security & integrity hardening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.requireAgent.mockResolvedValue(mockState.agent)
    mockState.db.$transaction.mockImplementation(async (fn: (tx: typeof mockState.tx) => Promise<unknown>) => fn(mockState.tx))
    mockState.tx.$executeRaw.mockResolvedValue(1)
    mockState.tx.$queryRaw.mockResolvedValue([{
      status: 'CAPTURING',
      kind: 'CHECK_IN',
      signingRound: 0,
      signingClosedByAgent: false,
    }])
    mockState.tx.inspection.findFirst.mockResolvedValue({ id: 'insp-1' })
    mockState.tx.inspection.findUnique.mockResolvedValue({ id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' })
    mockState.inspectionPlace.mockResolvedValue({ propertyId: 'prop-1', tenancyId: 'ten-1', inspectionId: 'insp-1' })
  })

  it('rejects unallowlisted Prisma relation/FK keys in updateItem without starting a transaction', async () => {
    mockState.db.inspectionItem.findUnique.mockResolvedValue({
      id: 'item-1',
      roomId: 'room-1',
      room: { inspectionId: 'insp-1' },
    })
    mockState.authorizeInspection.mockResolvedValue({ id: 'insp-1', status: 'DRAFT', tenancyId: 'ten-1' })

    await expect(
      updateItem('item-1', 'insp-1', { name: 'Sofa', roomId: 'room-other' } as never),
    ).rejects.toThrow()
    expect(mockState.db.$transaction).not.toHaveBeenCalled()
  })

  it('writes only allowlisted item fields in updateItem', async () => {
    mockState.db.inspectionItem.findUnique.mockResolvedValue({
      id: 'item-1',
      roomId: 'room-1',
      room: { inspectionId: 'insp-1' },
    })
    mockState.authorizeInspection.mockResolvedValue({ id: 'insp-1', status: 'DRAFT', tenancyId: 'ten-1' })
    mockState.lockAgentInspection.mockResolvedValue({ id: 'insp-1', status: 'DRAFT', tenancyId: 'ten-1' })
    mockState.tx.inspection.findUnique.mockResolvedValue({ id: 'insp-1', status: 'DRAFT', tenancyId: 'ten-1' })
    mockState.tx.$queryRaw.mockResolvedValueOnce([{
      status: 'DRAFT',
      kind: 'CHECK_IN',
      signingRound: 0,
      signingClosedByAgent: false,
    }])
    mockState.tx.inspectionItem.findUniqueOrThrow.mockResolvedValue({
      id: 'item-1',
      name: 'Old Sofa',
      room: { name: 'Living Room' },
      _count: { evidence: 0 },
    })

    await updateItem('item-1', 'insp-1', { name: 'L-Shaped Sofa', notes: null })

    expect(mockState.tx.inspectionItem.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: {
        name: 'L-Shaped Sofa',
        notes: null,
        editedByHuman: true,
        confidence: null,
      },
    })
  })

  it('rejects extra keys in updateFinding and enforces in-tenancy authorization on maintenanceCaseId', async () => {
    await expect(
      updateFinding('find-1', 'insp-1', { rationale: 'Crack', inspectionId: 'insp-2' } as never),
    ).rejects.toThrow()

    mockState.db.finding.findUnique.mockResolvedValue({
      inspectionId: 'insp-1',
      inspection: { tenancyId: 'ten-1' },
    })
    mockState.authorizeInspection.mockResolvedValue({ id: 'insp-1', tenancyId: 'ten-1', status: 'COMPLETED' })
    mockState.tx.maintenanceCase.findFirst.mockResolvedValue(null)

    await expect(
      updateFinding('find-1', 'insp-1', { maintenanceCaseId: 'case-foreign' }),
    ).rejects.toThrow('Maintenance case not found')
    expect(mockState.lockAgencyTenancy).toHaveBeenCalledWith('ten-1', mockState.tx)
    expect(mockState.tx.finding.update).not.toHaveBeenCalled()
  })

  it('exempts pre-authorized queued room videos from upload storage quota while enforcing quota without clientId', async () => {
    const validClientId = '11111111-1111-4111-8111-111111111111'
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' },
    })
    mockState.lockAgentInspection.mockResolvedValue({ id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' })
    mockState.tx.inspection.findUnique.mockResolvedValue({ id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' })
    mockState.tx.room.findFirst.mockResolvedValue({ id: 'room-1', acceptsQueuedVideo: true })
    mockState.tx.storagePurge.findUnique.mockResolvedValue(null)
    mockState.captureExists.mockResolvedValue(false)
    mockState.tx.capture.count.mockResolvedValue(0)
    mockState.createUploadUrl.mockResolvedValue({ signedUrl: 'https://upload.example', token: 'tok-1' })

    const res = await requestUploadUrl('room-1', 'insp-1', 'walkthrough.mp4', validClientId)
    expect(res.alreadyUploaded).toBe(false)
    expect(mockState.assertWithinStorageQuota).not.toHaveBeenCalled()

    mockState.tx.tenancy.findUniqueOrThrow.mockResolvedValue({
      agencyId: null,
      agent: { id: 'agent-1', teamId: null },
    })
    await requestUploadUrl('room-1', 'insp-1', 'walkthrough.mp4', undefined)
    expect(mockState.assertWithinStorageQuota).toHaveBeenCalledTimes(1)
  })

  it('rejects nested or poster paths in registerCapture before deleting any storage object', async () => {
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' },
    })

    await expect(
      registerCapture({
        roomId: 'room-1',
        inspectionId: 'insp-1',
        kind: 'PHOTO',
        storagePath: 'room-1/sub/photo.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        durationSec: null,
        note: null,
      }),
    ).rejects.toThrow('Capture path does not match room')

    await expect(
      registerCapture({
        roomId: 'room-1',
        inspectionId: 'insp-1',
        kind: 'PHOTO',
        storagePath: 'room-1/video.poster.webp',
        mimeType: 'image/webp',
        sizeBytes: 1024,
        durationSec: null,
        note: null,
      }),
    ).rejects.toThrow('Capture path does not match room')
    expect(mockState.removeCaptures).not.toHaveBeenCalled()
  })

  it('treats idempotent clientId retry in registerCapture as valid when stored size matches captureInfo', async () => {
    const clientId = '22222222-2222-4222-8222-222222222222'
    const path = `room-1/${clientId}.jpg`
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'CAPTURING', tenancyId: 'ten-1' },
    })
    mockState.db.capture.findUnique.mockResolvedValue({
      id: 'cap-existing',
      roomId: 'room-1',
      storagePath: path,
      kind: 'PHOTO',
      mimeType: 'image/jpeg',
      durationSec: null,
      sizeBytes: 2048,
    })
    mockState.captureInfo.mockResolvedValue({ size: 2048 })

    const id = await registerCapture({
      roomId: 'room-1',
      inspectionId: 'insp-1',
      clientId,
      kind: 'PHOTO',
      storagePath: path,
      mimeType: 'image/jpeg',
      sizeBytes: 1900,
      durationSec: null,
      note: null,
    })
    expect(id).toBe('cap-existing')
  })

  it('recovers cleanly from P2002 clientId race in createInspection', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '7.0.0',
    })
    mockState.db.inspection.findUnique.mockResolvedValueOnce(null)
    mockState.db.$transaction.mockRejectedValueOnce(p2002)
    mockState.db.inspection.findFirst.mockResolvedValueOnce({
      id: 'insp-race-won',
      conductedById: 'agent-1',
      kind: 'CHECK_IN',
      moveOutRequestHash: null,
      tenancy: { property: { trashedAt: null } },
    })

    const id = await createInspection({
      clientId: '33333333-3333-4333-8333-333333333333',
      line1: '100 Orchard Rd',
      unit: null,
      postalCode: '238840',
      propertyType: 'PRIVATE_NON_LANDED',
      landlordName: 'Owner',
      landlordEmail: null,
      tenantName: 'Tenant',
      tenantEmail: null,
      startDate: '2026-12-10',
      endDate: '2027-12-09',
      monthlyRent: '',
      deposit: '',
    })
    expect(id).toBe('insp-race-won')
  })

  it('backfills ItemEvidence on clientId retry only when open, unstamped, and unlinked', async () => {
    const clientId = '44444444-4444-4444-8444-444444444444'
    const path = `room-1/${clientId}.jpg`
    const existingRow = {
      id: 'cap-late',
      roomId: 'room-1',
      storagePath: path,
      kind: 'PHOTO' as const,
      mimeType: 'image/jpeg',
      durationSec: null,
      sizeBytes: 2048,
      processedAt: null,
    }
    const baseInput = {
      roomId: 'room-1',
      inspectionId: 'insp-1',
      itemId: 'item-1',
      clientId,
      kind: 'PHOTO' as const,
      storagePath: path,
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      durationSec: null,
      note: null,
    }

    // 1) Open (REVIEW), unstamped, 0 existing links -> creates ItemEvidence
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'REVIEW', tenancyId: 'ten-1' },
    })
    mockState.db.capture.findUnique.mockResolvedValueOnce(existingRow)
    mockState.lockAgentInspection.mockResolvedValueOnce({ id: 'insp-1', status: 'REVIEW', tenancyId: 'ten-1' })
    mockState.tx.capture.findUnique.mockResolvedValueOnce({ processedAt: null, _count: { itemEvidence: 0 } })
    mockState.tx.inspectionItem.findFirst.mockResolvedValueOnce({ id: 'item-1' })

    expect(await registerCapture(baseInput)).toBe('cap-late')
    expect(mockState.tx.itemEvidence.create).toHaveBeenCalledWith({
      data: { itemId: 'item-1', captureId: 'cap-late' },
    })

    // 2) While AWAITING_SIGNATURE -> does NOT create ItemEvidence
    mockState.tx.itemEvidence.create.mockClear()
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'AWAITING_SIGNATURE', tenancyId: 'ten-1' },
    })
    mockState.db.capture.findUnique.mockResolvedValueOnce(existingRow)
    expect(await registerCapture(baseInput)).toBe('cap-late')
    expect(mockState.tx.itemEvidence.create).not.toHaveBeenCalled()

    // 3) Already linked -> does NOT reassign or create a duplicate ItemEvidence
    mockState.authorizeRoom.mockResolvedValue({
      id: 'room-1',
      inspectionId: 'insp-1',
      inspection: { id: 'insp-1', status: 'REVIEW', tenancyId: 'ten-1' },
    })
    mockState.db.capture.findUnique.mockResolvedValueOnce(existingRow)
    mockState.lockAgentInspection.mockResolvedValueOnce({ id: 'insp-1', status: 'REVIEW', tenancyId: 'ten-1' })
    mockState.tx.capture.findUnique.mockResolvedValueOnce({ processedAt: null, _count: { itemEvidence: 1 } })
    expect(await registerCapture({ ...baseInput, itemId: 'item-2' })).toBe('cap-late')
    expect(mockState.tx.itemEvidence.create).not.toHaveBeenCalled()
  })
})
