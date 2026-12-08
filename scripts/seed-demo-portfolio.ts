import 'dotenv/config'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { db } from '@/lib/db'
import { assertCanAddProperty, workspacePlan } from '@/lib/plan'
import { captureExists, downloadCapture, uploadBytes } from '@/lib/storage'
import { storedAnnotationsSchema } from '@/lib/annotations'
import { reportFingerprint } from '@/lib/report-fingerprint'
import { addendumHash, addendumSnapshotSchema, currentState } from '@/lib/addenda'
import { roomBaselines, roomBaselineSchema } from '@/lib/check-in-reference'
import { assessmentSnapshotSchema, depositStatement } from '@/lib/assessment-schema'
import { Prisma, type ItemCategory, type ItemCondition, type RoomStatus } from '@/generated/prisma'

// A one-off, explicitly synthetic portfolio for the account named below. Default is
// read-only. Never sends mail, creates credentials, or changes a workspace's plan.
//
// pnpm exec tsx scripts/seed-demo-portfolio.ts
// KIVILO_DEMO_TARGET_EMAIL=jacwong1108@gmail.com pnpm exec tsx scripts/seed-demo-portfolio.ts --apply
// Optional: --evidence-dir=/absolute/path/to/the/five/generated/jpeg/files
const EMAIL = 'jacwong1108@gmail.com'
const AGENT_ID = 'cmv8znwv4000206l2l6fdrxny'
const PREFIX = 'demo_jacwong_20261021_'
const id = (suffix: string) => `${PREFIX}${suffix}`
const date = (value: string) => new Date(value)
const apply = process.argv.includes('--apply')
const evidenceArgument = process.argv.slice(2).find((argument) => argument.startsWith('--evidence-dir='))
const evidenceDirectory = resolve(evidenceArgument?.slice('--evidence-dir='.length) ?? 'build/demo-jacwong-20261021/evidence')
const unknownArguments = process.argv.slice(2).filter((argument) => argument !== '--apply' && !argument.startsWith('--evidence-dir='))
if (unknownArguments.length) throw new Error(`Unknown arguments: ${unknownArguments.join(', ')}`)
if (apply && process.env.KIVILO_DEMO_TARGET_EMAIL !== EMAIL) {
  throw new Error(`Applying requires KIVILO_DEMO_TARGET_EMAIL=${EMAIL}`)
}

type PhotoName = 'kitchen' | 'living-room' | 'bathroom' | 'kitchen-damaged' | 'bedroom'
type Image = { bytes: Buffer; width: number; height: number }
type RoomName = 'Kitchen' | 'Living room' | 'Bathroom' | 'Bedroom'
type ItemSpec = { key: string; name: string; category: ItemCategory; condition: ItemCondition; notes: string; identifier?: string; meterReading?: string }
type Scenario = {
  key: string
  address: string
  type: 'HDB' | 'PRIVATE_NON_LANDED' | 'LANDED'
  mode: 'practice' | 'signing' | 'history' | 'comparison' | 'assessment'
  thirdRoom: 'Bathroom' | 'Bedroom'
  start: string
  end: string
  checkInAt: string
  rent: string
  deposit: string
}
const scenarios: Scenario[] = [
  { key: 'maple', address: 'DEMO ONLY: 11 Maple Grove, Capture & mark photos', type: 'HDB', mode: 'practice', thirdRoom: 'Bathroom', start: '2026-10-21', end: '2027-10-20', checkInAt: '2026-10-21T01:00:00Z', rent: '3200', deposit: '6400' },
  { key: 'coral', address: 'DEMO ONLY: 22 Coral Court, Awaiting signature', type: 'PRIVATE_NON_LANDED', mode: 'signing', thirdRoom: 'Bathroom', start: '2026-10-20', end: '2027-10-19', checkInAt: '2026-10-20T01:00:00Z', rent: '4100', deposit: '8200' },
  { key: 'fern', address: 'DEMO ONLY: 33 Fern Residence, Signed report & updates', type: 'PRIVATE_NON_LANDED', mode: 'history', thirdRoom: 'Bedroom', start: '2026-06-01', end: '2027-05-31', checkInAt: '2026-06-01T01:00:00Z', rent: '4600', deposit: '9200' },
  { key: 'amber', address: 'DEMO ONLY: 44 Amber Heights, Check-out comparison', type: 'LANDED', mode: 'comparison', thirdRoom: 'Bedroom', start: '2025-11-01', end: '2027-06-30', checkInAt: '2025-11-01T01:00:00Z', rent: '5800', deposit: '11600' },
  { key: 'willow', address: 'DEMO ONLY: 55 Willow Lodge, Published assessment', type: 'HDB', mode: 'assessment', thirdRoom: 'Bedroom', start: '2025-10-21', end: '2026-10-20', checkInAt: '2025-10-21T01:00:00Z', rent: '3500', deposit: '7000' },
]
const roomKey = (name: RoomName) => name.toLowerCase().replaceAll(' ', '_')
const inspectionId = (scenario: Scenario, checkout = false) => id(`${scenario.key}_${checkout ? 'checkout' : 'checkin'}`)
const roomId = (scenario: Scenario, name: RoomName, checkout = false) => `${inspectionId(scenario, checkout)}_${roomKey(name)}`
const partyId = (scenario: Scenario, party: 'landlord' | 'tenant') => id(`${scenario.key}_${party}`)
const roomNames = (scenario: Scenario): RoomName[] => ['Kitchen', 'Living room', scenario.thirdRoom]
const atOffset = (at: Date, minutes: number) => new Date(at.getTime() + minutes * 60_000)

const inventory: Record<RoomName, ItemSpec[]> = {
  Kitchen: [
    { key: 'cabinets', name: 'Base cabinet doors', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: doors aligned; laminate edges intact.' },
    { key: 'worktop', name: 'Kitchen worktop', category: 'SURFACE', condition: 'GOOD', notes: 'Demo inventory: clean worktop with no chips.' },
    { key: 'sink', name: 'Sink and mixer tap', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: basin clean; tap turns freely.' },
    { key: 'fridge', name: 'Refrigerator', category: 'APPLIANCE', condition: 'GOOD', identifier: 'DEMO FRIDGE / SAMPLE-001', notes: 'Synthetic appliance identifier for demonstration only.' },
  ],
  'Living room': [
    { key: 'wall', name: 'Painted wall', category: 'SURFACE', condition: 'FAIR', notes: 'Demo inventory: a small pre-existing wall scuff is recorded and photographed.' },
    { key: 'sofa', name: 'Two-seat sofa', category: 'FURNITURE', condition: 'GOOD', notes: 'Demo inventory: upholstery clean and cushions present.' },
    { key: 'floor', name: 'Floor finish', category: 'SURFACE', condition: 'GOOD', notes: 'Demo inventory: floor is level, with no loose boards.' },
    { key: 'window', name: 'Window and curtains', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: window closes and curtains run freely.' },
  ],
  Bathroom: [
    { key: 'basin', name: 'Washbasin', category: 'FIXTURE', condition: 'FAIR', notes: 'Demo inventory: small existing ceramic chip on basin rim, marked on the photo.' },
    { key: 'mixer', name: 'Basin mixer tap', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: mixer turns freely and fittings are secure.' },
    { key: 'mirror', name: 'Bathroom mirror', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: mirror is secure with no cracks.' },
    { key: 'tiles', name: 'Wall tiles and grout', category: 'SURFACE', condition: 'GOOD', notes: 'Demo inventory: tiles and grout intact.' },
  ],
  Bedroom: [
    { key: 'bed', name: 'Bed frame and mattress', category: 'FURNITURE', condition: 'GOOD', notes: 'Demo inventory: bed frame secure; mattress cover clean.' },
    { key: 'wardrobe', name: 'Wardrobe', category: 'FURNITURE', condition: 'GOOD', notes: 'Demo inventory: doors aligned and handles present.' },
    { key: 'curtains', name: 'Bedroom curtains', category: 'FIXTURE', condition: 'GOOD', notes: 'Demo inventory: curtains clean with all hooks present.' },
    { key: 'floor', name: 'Bedroom floor', category: 'SURFACE', condition: 'GOOD', notes: 'Demo inventory: floor clean with no deep scratches.' },
  ],
}

type PhotoSpec = { id: string; roomId: string; source: PhotoName; note: string; marked: boolean; processedAt: Date | null; at: Date }
const photos: PhotoSpec[] = []
for (const scenario of scenarios) {
  for (const checkout of scenario.mode === 'comparison' || scenario.mode === 'assessment' ? [false, true] : [false]) {
    const at = date(checkout ? '2026-10-20T02:00:00Z' : scenario.checkInAt)
    for (const [order, name] of roomNames(scenario).entries()) {
      if (scenario.mode === 'practice' && name === 'Bathroom') continue
      const room = roomId(scenario, name, checkout)
      const source: PhotoName = name === 'Kitchen'
        ? checkout ? 'kitchen-damaged' : 'kitchen'
        : name === 'Living room' ? 'living-room' : name.toLowerCase() as 'bathroom' | 'bedroom'
      photos.push({
        id: `${room}_photo`, roomId: room, source,
        note: `DEMO ONLY: independent synthetic ${name.toLowerCase()} illustration, not a matched before/after photograph. ${source === 'kitchen-damaged' ? 'Peeling cabinet veneer marked.' : source === 'living-room' ? 'Existing wall scuff marked.' : source === 'bathroom' ? 'Existing basin rim chip marked.' : 'Illustrative room overview.'}`,
        marked: ['kitchen-damaged', 'living-room', 'bathroom'].includes(source),
        processedAt: scenario.mode === 'practice' && name === 'Kitchen' ? null : atOffset(at, 30),
        at: atOffset(at, order),
      })
      if (scenario.mode === 'practice' && name === 'Kitchen') {
        photos.push({ id: `${room}_detail`, roomId: room, source: 'kitchen-damaged', note: 'DEMO ONLY: independent synthetic illustration of peeling veneer, with editable ring and arrow. Try changing the marks or adding a note.', marked: true, processedAt: null, at: atOffset(at, 3) })
      }
    }
  }
}

const repairId = id('fern_cabinet_repair')
const visitId = id('fern_cabinet_visit')
const addendumId = id('fern_addendum')
const addendumEntryId = id('fern_addendum_entry')
const addendumPhotoId = id('fern_addendum_photo')
const versionId = id('willow_assessment_1')
const storageObjects = [
  ...photos.map((photo) => ({ path: `${photo.roomId}/${photo.id}.jpg`, source: photo.source })),
  { path: `maintenance/${repairId}/${id('fern_repair_before')}.jpg`, source: 'kitchen-damaged' as const },
  { path: `maintenance/${repairId}/${id('fern_repair_after')}.jpg`, source: 'kitchen' as const },
  { path: `addenda/${addendumId}/${addendumPhotoId}.jpg`, source: 'bedroom' as const },
]

function annotations(photo: PhotoSpec, image: Image) {
  if (!photo.marked) return Prisma.JsonNull
  const [cx, cy, rx, ry] = photo.source === 'kitchen-damaged'
    ? [0.586, 0.777, 0.095, 0.09]
    : photo.source === 'bathroom' ? [0.62, 0.486, 0.055, 0.05] : [0.405, 0.499, 0.082, 0.038]
  return storedAnnotationsSchema.parse({
    v: 1, by: AGENT_ID, at: photo.at.toISOString(), w: image.width, h: image.height,
    marks: photo.source === 'living-room'
      ? [{ shape: 'freehand', points: [{ x: cx - rx, y: cy + ry }, { x: cx, y: cy + ry + 0.01 }, { x: cx + rx, y: cy + ry }], note: 'Demo: existing wall scuff' }]
      : [
          { shape: 'ring', cx, cy, rx, ry, note: photo.source === 'bathroom' ? 'Demo: existing basin chip' : 'Demo: peeling cabinet veneer' },
          { shape: 'arrow', tx: cx - 0.2, ty: cy - 0.18, hx: cx - 0.015, hy: cy - 0.015, note: 'Demo: inspect this detail' },
        ],
  })
}

async function inspectExisting() {
  const [properties, tenancies, inspections, stakeholders, rooms, captures, items, signatures, addenda, versions, assets, repairs, visits, evidence, verifications, events, proposals, entries, updatePhotos, acknowledgements, responses] = await Promise.all([
    db.property.findMany({ where: { id: { startsWith: PREFIX } }, select: { id: true, line1: true } }),
    db.tenancy.findMany({ where: { id: { startsWith: PREFIX } }, select: { id: true, agentId: true, propertyId: true, landlordId: true, tenantId: true } }),
    db.inspection.findMany({ where: { id: { startsWith: PREFIX } }, select: { id: true, tenancyId: true, conductedById: true } }),
    db.stakeholder.findMany({ where: { id: { startsWith: PREFIX } }, select: { id: true, name: true, email: true, authUserId: true } }),
    db.room.count({ where: { id: { startsWith: PREFIX } } }),
    db.capture.count({ where: { id: { startsWith: PREFIX } } }),
    db.inspectionItem.count({ where: { id: { startsWith: PREFIX } } }),
    db.signature.count({ where: { id: { startsWith: PREFIX } } }),
    db.reportAddendum.count({ where: { id: { startsWith: PREFIX } } }),
    db.assessmentVersion.count({ where: { id: { startsWith: PREFIX } } }),
    db.propertyAsset.count({ where: { id: { startsWith: PREFIX } } }),
    db.maintenanceCase.count({ where: { id: { startsWith: PREFIX } } }),
    db.maintenanceVisit.count({ where: { id: { startsWith: PREFIX } } }),
    db.maintenanceEvidence.count({ where: { id: { startsWith: PREFIX } } }),
    db.maintenanceVerification.count({ where: { id: { startsWith: PREFIX } } }),
    db.maintenanceEvent.count({ where: { id: { startsWith: PREFIX } } }),
    db.responsibilityProposal.count({ where: { id: { startsWith: PREFIX } } }),
    db.reportAddendumEntry.count({ where: { id: { startsWith: PREFIX } } }),
    db.reportAddendumPhoto.count({ where: { id: { startsWith: PREFIX } } }),
    db.addendumAcknowledgement.count({ where: { id: { startsWith: PREFIX } } }),
    db.assessmentResponse.count({ where: { id: { startsWith: PREFIX } } }),
  ])
  const count = properties.length + tenancies.length + inspections.length + stakeholders.length + rooms + captures + items + signatures + addenda + versions + assets + repairs + visits + evidence + verifications + events + proposals + entries + updatePhotos + acknowledgements + responses
  if (count === 0) return false
  if (properties.length !== 5 || tenancies.length !== 5 || inspections.length !== 7 || stakeholders.length !== 10 ||
      rooms !== 21 || captures !== photos.length || items !== 84 || signatures !== 9 || addenda !== 1 || versions !== 1 ||
      assets !== 1 || repairs !== 1 || visits !== 1 || evidence !== 2 || verifications !== 1 || events !== 4 || proposals !== 1 ||
      entries !== 1 || updatePhotos !== 1 || acknowledgements !== 2 || responses !== 2) {
    throw new Error('The demo namespace is partially populated or has been edited. Refusing to overwrite or fill gaps.')
  }
  for (const scenario of scenarios) {
    const property = properties.find((row) => row.id === id(`${scenario.key}_property`))
    const tenancy = tenancies.find((row) => row.id === id(`${scenario.key}_tenancy`))
    if (!property || !tenancy || property.line1 !== scenario.address || tenancy.propertyId !== property.id || tenancy.agentId !== AGENT_ID ||
        tenancy.landlordId !== partyId(scenario, 'landlord') || tenancy.tenantId !== partyId(scenario, 'tenant')) {
      throw new Error('A demo property or tenancy ID belongs to different data')
    }
    for (const party of ['landlord', 'tenant'] as const) {
      const person = stakeholders.find((row) => row.id === partyId(scenario, party))
      if (!person || person.name !== `Demo ${scenario.key} ${party}` || person.email !== null || person.authUserId !== null) {
        throw new Error('A demo party ID belongs to a different identity')
      }
    }
    for (const checkout of scenario.mode === 'comparison' || scenario.mode === 'assessment' ? [false, true] : [false]) {
      const inspection = inspections.find((row) => row.id === inspectionId(scenario, checkout))
      if (!inspection || inspection.tenancyId !== tenancy.id || inspection.conductedById !== AGENT_ID) {
        throw new Error('A demo inspection ID belongs to different data')
      }
    }
  }
  return true
}

async function createInventory(tx: Prisma.TransactionClient, scenario: Scenario, images: Record<PhotoName, Image>, checkout: boolean) {
  const inspection = inspectionId(scenario, checkout)
  const at = date(checkout ? '2026-10-20T02:00:00Z' : scenario.checkInAt)
  const state = checkout ? await currentState(inspectionId(scenario), { acknowledgedOnly: true }, tx) : null
  const baselines = state ? await roomBaselines(state, tx) : null
  for (const [order, name] of roomNames(scenario).entries()) {
    const room = roomId(scenario, name, checkout)
    const status: RoomStatus = scenario.mode === 'practice'
      ? name === 'Kitchen' ? 'REVIEW' : name === 'Bathroom' ? 'PENDING' : 'REVIEWED'
      : 'REVIEWED'
    if (baselines) roomBaselineSchema.parse(baselines[order])
    await tx.room.create({ data: {
      id: room, inspectionId: inspection, name, order, status, createdAt: at,
      baseline: baselines ? baselines[order] : Prisma.JsonNull,
    } })
    const roomPhotos = photos.filter((photo) => photo.roomId === room)
    for (const photo of roomPhotos) {
      const image = images[photo.source]
      await tx.capture.create({ data: {
        id: photo.id, roomId: room, kind: 'PHOTO', storagePath: `${room}/${photo.id}.jpg`,
        mimeType: 'image/jpeg', sizeBytes: image.bytes.length, note: photo.note,
        annotations: annotations(photo, image), processedAt: photo.processedAt, createdAt: photo.at,
      } })
    }
    for (const [itemOrder, spec] of inventory[name].entries()) {
      const baselineItem = `${roomId(scenario, name)}_${spec.key}`
      const damaged = (checkout || scenario.mode === 'practice') && name === 'Kitchen' && spec.key === 'cabinets'
      const worn = checkout && name === 'Living room' && spec.key === 'wall'
      const original = state?.[order].lines.find((line) => line.key === `item:${baselineItem}`)
      if (checkout && !original) throw new Error(`Missing frozen source line for ${baselineItem}`)
      await tx.inspectionItem.create({ data: {
        id: `${room}_${spec.key}`, roomId: room, name: spec.name, category: spec.category,
        condition: damaged ? 'DAMAGED' : worn ? 'FAIR' : spec.condition,
        quantity: 1,
        notes: damaged ? checkout
          ? 'DEMO ONLY: invented check-out condition: peeling cabinet veneer. Photos are independent synthetic illustrations, not matched photographs of one property.'
          : 'DEMO ONLY: peeling lower cabinet veneer; edit this line and the marked detail photo.'
          : worn ? 'DEMO ONLY: light additional wall scuffing consistent with ordinary use; no deduction proposed.' : spec.notes,
        identifier: spec.identifier ?? null, meterReading: spec.meterReading ?? null,
        editedByHuman: true, confidence: null, baselineKey: original?.key ?? null,
        propertyAssetId: scenario.mode === 'history' && name === 'Kitchen' && spec.key === 'cabinets' ? id('fern_cabinet_asset') : null,
        createdAt: new Date(at.getTime() + itemOrder),
        evidence: { create: (spec.key === 'fridge' || spec.key === 'mirror' ? [] : roomPhotos).map((photo) => ({ captureId: photo.id })) },
      } })
    }
  }
}

async function addSignatures(tx: Prisma.TransactionClient, scenario: Scenario, checkout: boolean, imageData: string) {
  const inspection = inspectionId(scenario, checkout)
  const at = date(checkout ? '2026-10-20T03:00:00Z' : scenario.checkInAt)
  const hash = await reportFingerprint(tx, inspection)
  for (const [index, party] of (scenario.mode === 'signing' ? ['landlord'] as const : ['landlord', 'tenant'] as const).entries()) {
    await tx.signature.create({ data: {
      id: `${inspection}_${party}_signature`, inspectionId: inspection, stakeholderId: partyId(scenario, party),
      imageData, contentHash: hash, signedAt: atOffset(at, 45 + index * 5),
    } })
  }
}

async function addHistory(tx: Prisma.TransactionClient, scenario: Scenario, images: Record<PhotoName, Image>, agentName: string) {
  const reportedAt = date('2026-08-01T02:00:00Z')
  const completedAt = date('2026-08-03T02:00:00Z')
  const verifiedAt = date('2026-08-04T02:00:00Z')
  await tx.maintenanceCase.create({ data: {
    id: repairId, tenancyId: id(`${scenario.key}_tenancy`), propertyAssetId: id('fern_cabinet_asset'),
    reportedById: partyId(scenario, 'tenant'), category: 'OTHER', priority: 'ROUTINE',
    title: 'DEMO: Cabinet veneer repaired', description: 'Synthetic repair history: peeling veneer was reported, repaired and confirmed fixed.',
    status: 'RESOLVED', acknowledgedAt: atOffset(reportedAt, 60), resolvedAt: verifiedAt, createdAt: reportedAt,
    events: { create: [
      { id: id('fern_event_reported'), actorId: partyId(scenario, 'tenant'), kind: 'REPORTED', body: 'DEMO: veneer is peeling on the lower cabinet door.', createdAt: reportedAt },
      { id: id('fern_event_acknowledged'), actorId: AGENT_ID, kind: 'STATUS_CHANGED', body: 'DEMO: repair acknowledged and arranged.', metadata: { from: 'REPORTED', to: 'ACKNOWLEDGED' }, createdAt: atOffset(reportedAt, 60) },
      { id: id('fern_event_visited'), actorId: AGENT_ID, kind: 'VISIT_RECORDED', body: 'DEMO: cabinet door resurfaced; synthetic cost S$180.', metadata: { visitId }, createdAt: completedAt },
      { id: id('fern_event_verified'), actorId: partyId(scenario, 'tenant'), kind: 'VERIFICATION', body: 'DEMO: repair confirmed fixed.', metadata: { visitId, outcome: 'FIXED' }, createdAt: verifiedAt },
    ] },
    visits: { create: {
      id: visitId, scheduledAt: completedAt, completedAt, notes: 'DEMO ONLY: no contractor attended; illustrative repair record.', cost: '180', createdAt: reportedAt,
      verification: { create: { id: id('fern_verification'), verifiedById: partyId(scenario, 'tenant'), outcome: 'FIXED', note: 'DEMO: repaired door is smooth and closes correctly.', createdAt: verifiedAt } },
    } },
    responsibilityProposals: { create: {
      id: id('fern_cost_agreement'), proposedById: AGENT_ID, arrangedBy: 'LANDLORD', payer: 'LANDLORD', basis: 'FAIR_WEAR',
      reason: 'DEMO: ageing laminate is treated as fair wear; landlord arranges and pays.', status: 'ACCEPTED',
      respondedById: partyId(scenario, 'tenant'), respondedAt: atOffset(reportedAt, 120), responseNote: 'DEMO agreement only.', createdAt: atOffset(reportedAt, 90),
    } },
  } })
  for (const [purpose, source, when] of [
    ['BEFORE', 'kitchen-damaged', reportedAt], ['AFTER', 'kitchen', completedAt],
  ] as const) {
    const evidenceId = id(`fern_repair_${purpose.toLowerCase()}`)
    await tx.maintenanceEvidence.create({ data: {
      id: evidenceId, clientId: evidenceId, caseId: repairId, visitId: purpose === 'AFTER' ? visitId : null,
      uploadedById: AGENT_ID, purpose, storagePath: `maintenance/${repairId}/${evidenceId}.jpg`,
      mimeType: 'image/jpeg', sizeBytes: images[source].bytes.length,
      note: `DEMO ONLY: independent synthetic illustration of the ${purpose.toLowerCase()} repair stage, not matched photographs of one property.`, createdAt: when,
    } })
  }

  const publishedAt = date('2026-09-02T02:00:00Z')
  const effectiveDate = date('2026-09-01')
  const notes = 'DEMO ONLY: a bedside reading lamp was added after the check-in; illustrative furniture update.'
  const photo = {
    id: addendumPhotoId, storagePath: `addenda/${addendumId}/${addendumPhotoId}.jpg`, mimeType: 'image/jpeg',
    note: 'DEMO ONLY: synthetic bedroom overview for the furniture update.', label: 'After',
  }
  const snapshot = addendumSnapshotSchema.parse({
    schemaVersion: 1, number: 1, title: 'DEMO: Bedside reading lamp added', reason: 'Synthetic example of an agreed update after signing.',
    effectiveDate: effectiveDate.toISOString(), publishedAt: publishedAt.toISOString(), publishedBy: agentName,
    entries: [{
      id: addendumEntryId, change: 'ADDED', roomName: 'Bedroom', notes, target: null,
      line: { key: `entry:${addendumEntryId}`, name: 'Bedside reading lamp', category: 'FIXTURE', condition: 'NEW', quantity: 1, identifier: null, notes, propertyAssetId: null },
      maintenanceCase: null, photos: [photo],
    }],
  })
  const hash = addendumHash(snapshot)
  await tx.reportAddendum.create({ data: {
    id: addendumId, inspectionId: inspectionId(scenario), number: 1, title: snapshot.title, reason: snapshot.reason,
    effectiveDate, createdById: AGENT_ID, createdAt: effectiveDate, publishedAt, publishedById: AGENT_ID,
    snapshot, contentHash: hash, acknowledgedAt: atOffset(publishedAt, 20),
    entries: { create: {
      id: addendumEntryId, change: 'ADDED', roomName: 'Bedroom', name: 'Bedside reading lamp', category: 'FIXTURE', condition: 'NEW', notes, createdAt: effectiveDate,
      photos: { create: { ...photo, sizeBytes: images.bedroom.bytes.length, createdAt: effectiveDate } },
    } },
    acknowledgements: { create: (['landlord', 'tenant'] as const).map((party, index) => ({
      id: id(`fern_ack_${party}`), stakeholderId: partyId(scenario, party), acknowledgedAt: atOffset(publishedAt, 10 + index * 10), contentHash: hash, method: 'IN_PERSON',
    })) },
  } })
}

async function addFindings(tx: Prisma.TransactionClient, scenario: Scenario) {
  const inspection = inspectionId(scenario, true)
  const findings = [
    { suffix: 'damage', name: 'Kitchen', key: 'cabinets', changeType: 'DAMAGE' as const, verdict: 'TENANT_LIABLE' as const, rationale: 'DEMO ONLY: invented example: cabinet veneer intact at check-in and peeling at check-out, with a sample S$180 allowance. Photos are independent synthetic illustrations. No real liability or charge.', cost: '180' },
    { suffix: 'wear', name: 'Living room', key: 'wall', changeType: 'WEAR' as const, verdict: 'FAIR_WEAR' as const, rationale: 'DEMO ONLY: minor additional wall scuffs are consistent with ordinary use. No deduction.', cost: null },
  ]
  const snapshotFindings = []
  for (const [index, finding] of findings.entries()) {
    const itemId = `${roomId(scenario, finding.name as RoomName, true)}_${finding.key}`
    const findingId = id(`${scenario.key}_finding_${finding.suffix}`)
    await tx.finding.create({ data: {
      id: findingId, inspectionId: inspection, itemId,
      baselineItemId: `${roomId(scenario, finding.name as RoomName)}_${finding.key}`,
      changeType: finding.changeType, verdict: finding.verdict, rationale: finding.rationale,
      estimatedCost: finding.cost, confidence: null, editedByHuman: true, createdAt: date(`2026-10-20T04:0${index}:00Z`),
    } })
    snapshotFindings.push({ id: findingId, itemLabel: `${finding.name}, ${finding.key === 'cabinets' ? 'Base cabinet doors' : 'Painted wall'}`, changeType: finding.changeType, verdict: finding.verdict, rationale: finding.rationale, estimatedCost: finding.cost, confidence: null, editedByHuman: true, maintenanceEvidence: null })
  }
  if (scenario.mode !== 'assessment') return
  const snapshot = assessmentSnapshotSchema.parse({ schemaVersion: 1, summary: null, deposit: scenario.deposit, findings: snapshotFindings })
  const hash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
  const statement = depositStatement(snapshot)
  if (statement?.deductions !== 180 || statement.toReturn !== 6820) throw new Error('Unexpected demo deposit arithmetic')
  await tx.assessmentVersion.create({ data: {
    id: versionId, inspectionId: inspection, version: 1, snapshot, contentHash: hash, publishedById: AGENT_ID, publishedAt: date('2026-10-20T05:00:00Z'),
    responses: { create: [
      { id: id('willow_response_landlord'), stakeholderId: partyId(scenario, 'landlord'), answer: 'AGREED', reason: null, method: 'IN_PERSON', contentHash: hash, respondedAt: date('2026-10-20T06:00:00Z') },
      { id: id('willow_response_tenant'), stakeholderId: partyId(scenario, 'tenant'), answer: 'DISPUTED', reason: 'DEMO ONLY: tenant asks to review whether the cabinet veneer damage is wear. Illustrative dispute, not a real claim.', method: 'IN_PERSON', contentHash: hash, respondedAt: date('2026-10-20T06:10:00Z') },
    ] },
  } })
}

async function main() {
  const agent = await db.stakeholder.findUniqueOrThrow({ where: { id: AGENT_ID } })
  if (agent.email !== EMAIL || agent.teamId !== null || !agent.authUserId) throw new Error('The target account no longer matches the verified identity')
  if (await inspectExisting()) {
    console.log('All five demo properties already exist with the expected identities and fixture counts. No changes made.')
    return
  }
  const plan = await workspacePlan(agent)
  await assertCanAddProperty(agent)
  // One of the five has a completed check-out; the other four consume active slots.
  if (plan.active + 4 > plan.limit) throw new Error(`The demo needs 4 available active-property slots; account has ${plan.limit - plan.active}`)
  const imageEntries = await Promise.all((['kitchen', 'living-room', 'bathroom', 'kitchen-damaged', 'bedroom'] as const).map(async (name) => {
    const bytes = await readFile(resolve(evidenceDirectory, `${name}.jpg`))
    const metadata = await sharp(bytes).metadata()
    if (metadata.format !== 'jpeg' || !metadata.width || !metadata.height || metadata.orientation && metadata.orientation !== 1) {
      throw new Error(`${name}.jpg must be an upright JPEG with known dimensions`)
    }
    return [name, { bytes, width: metadata.width, height: metadata.height }] as const
  }))
  const images = Object.fromEntries(imageEntries) as Record<PhotoName, Image>
  for (const photo of photos) annotations(photo, images[photo.source])
  console.log(JSON.stringify({
    mode: apply ? 'apply' : 'dry-run', target: EMAIL, properties: 5, inspections: 7, rooms: 21, inventoryLines: 84,
    captures: photos.length, storageObjects: storageObjects.length, signatures: 9, addenda: 1, resolvedRepairs: 1,
    findings: 2, publishedAssessments: 1, statementResponses: 2,
    currentActiveProperties: plan.active, additionalActiveProperties: 4, propertyLimit: plan.limit,
    addresses: scenarios.map((scenario) => scenario.address),
  }, null, 2))
  if (!apply) return

  for (const object of storageObjects) {
    const image = images[object.source]
    if (await captureExists(object.path)) {
      // A previous attempt may have uploaded bytes before its DB transaction failed.
      // Reuse only exact synthetic bytes; never overwrite an existing photograph.
      const bytes = Buffer.from(await downloadCapture(object.path))
      if (!bytes.equals(image.bytes)) throw new Error(`An existing storage object differs: ${object.path}`)
    } else {
      await uploadBytes(object.path, new Uint8Array(image.bytes), 'image/jpeg')
    }
  }
  const signature = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="560" height="140"><rect width="560" height="140" fill="white"/><text x="24" y="65" font-family="sans-serif" font-size="35" fill="#394150">DEMO SIGNATURE</text><text x="24" y="105" font-family="sans-serif" font-size="19" fill="#6b7280">Synthetic party: no real agreement</text></svg>')).png().toBuffer()
  const imageData = `data:image/png;base64,${signature.toString('base64')}`
  const latestPlan = await workspacePlan(agent)
  if (latestPlan.active + 4 > latestPlan.limit) throw new Error('Available property capacity changed; no database rows were created')
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Stakeholder" WHERE "id" = ${AGENT_ID} FOR UPDATE`
    const currentAgent = await tx.stakeholder.findUniqueOrThrow({ where: { id: AGENT_ID } })
    if (currentAgent.email !== EMAIL || currentAgent.authUserId !== agent.authUserId || currentAgent.teamId !== null) {
      throw new Error('The target account identity changed; no database rows were created')
    }
    for (const scenario of scenarios) {
      for (const party of ['landlord', 'tenant'] as const) {
        await tx.stakeholder.create({ data: { id: partyId(scenario, party), name: `Demo ${scenario.key} ${party}`, email: null, authUserId: null } })
      }
      await tx.property.create({ data: { id: id(`${scenario.key}_property`), line1: scenario.address, unit: '#01-01', postalCode: '000000', type: scenario.type, createdAt: date(scenario.start) } })
      await tx.tenancy.create({ data: {
        id: id(`${scenario.key}_tenancy`), propertyId: id(`${scenario.key}_property`), landlordId: partyId(scenario, 'landlord'), tenantId: partyId(scenario, 'tenant'), agentId: AGENT_ID,
        startDate: date(scenario.start), endDate: date(scenario.end), monthlyRent: scenario.rent, deposit: scenario.deposit,
        minorRepairCap: '150', defectWindowDays: 0, renewalDecision: 'DISMISSED', createdAt: date(scenario.start),
      } })
      if (scenario.mode === 'history') {
        await tx.propertyAsset.create({ data: { id: id('fern_cabinet_asset'), propertyId: id(`${scenario.key}_property`), name: 'Demo kitchen base cabinets', category: 'FIXTURE', roomLabel: 'Kitchen', identifier: 'DEMO CABINET-001', createdAt: date(scenario.start) } })
      }
      await tx.inspection.create({ data: {
        id: inspectionId(scenario), tenancyId: id(`${scenario.key}_tenancy`), kind: 'CHECK_IN',
        status: scenario.mode === 'practice' ? 'CAPTURING' : scenario.mode === 'signing' ? 'AWAITING_SIGNATURE' : 'COMPLETED',
        fullyFurnished: true, conductedById: AGENT_ID, conductedAt: date(scenario.checkInAt), createdAt: date(scenario.checkInAt),
      } })
      await createInventory(tx, scenario, images, false)
      if (scenario.mode !== 'practice') await addSignatures(tx, scenario, false, imageData)
      if (scenario.mode === 'history') await addHistory(tx, scenario, images, agent.name)
      if (scenario.mode === 'comparison' || scenario.mode === 'assessment') {
        await tx.inspection.create({ data: {
          id: inspectionId(scenario, true), tenancyId: id(`${scenario.key}_tenancy`), kind: 'CHECK_OUT',
          status: scenario.mode === 'comparison' ? 'CAPTURING' : 'COMPLETED',
          baselineId: inspectionId(scenario), fullyFurnished: true, conductedById: AGENT_ID,
          conductedAt: date('2026-10-20T02:00:00Z'), createdAt: date('2026-10-20T02:00:00Z'),
        } })
        await createInventory(tx, scenario, images, true)
        if (scenario.mode === 'assessment') {
          await addSignatures(tx, scenario, true, imageData)
          await addFindings(tx, scenario)
        }
      }
    }
    const [mail, notifications] = await Promise.all([
      tx.reportEmail.count({ where: { inspectionId: { startsWith: PREFIX } } }),
      tx.notification.count({ where: { OR: [{ recipientId: { startsWith: PREFIX } }, { href: { contains: PREFIX } }] } }),
    ])
    if (mail || notifications) throw new Error('Demo creation must not queue communications')
  }, { timeout: 120_000, isolationLevel: 'Serializable' })
  if (!await inspectExisting()) throw new Error('The committed demo portfolio could not be verified')
  console.log('Created and verified all five synthetic demo properties. No notifications, email, share links, account changes, or subscription changes were created.')
  console.log(JSON.stringify({
    properties: scenarios.map((scenario) => ({
      propertyId: id(`${scenario.key}_property`), tenancyId: id(`${scenario.key}_tenancy`), address: scenario.address,
      checkInId: inspectionId(scenario),
      checkOutId: scenario.mode === 'comparison' || scenario.mode === 'assessment' ? inspectionId(scenario, true) : null,
    })),
    addendumId, maintenanceCaseId: repairId, assessmentVersionId: versionId,
    storagePaths: storageObjects.map((object) => object.path),
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}).finally(() => db.$disconnect())
