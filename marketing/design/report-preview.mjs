/**
 * Rebuild the public report and its previews with the production PDF component.
 * Run from the repository root:
 *   node marketing/design/report-preview.mjs
 * Requires Poppler's pdftoppm for the previews.
 *
 * All identities, dates, property details and signatures below are fictional.
 * The room photographs are unedited Singapore residential photographs.
 * No database query, storage request, customer data or production-issued report
 * is used here. This file never calls the production issue/store/verification pipeline.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cloneElement } from 'react'
import { renderToBuffer } from '@react-pdf/renderer'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const output = join(root, 'marketing/public/reports')
const stagingDir = join(root, 'marketing/public/staging')

// The app loads these TSX modules through Next/Vite. Compile the same source to ESM
// for a standalone run, preserving @react-pdf's ESM-only dependency imports.
const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('tsx'))('esbuild')
const rendererPath = join(root, `marketing/design/report-renderer-${process.pid}.mjs`)
await build({
  stdin: {
    contents: [
      `export { ReportDocument } from './src/lib/report-pdf/document.tsx'`,
      `export { notedEntries } from './src/lib/report-pdf/model.ts'`,
      `export { pdfPageTexts } from './src/lib/report-pdf/pdf-text.ts'`,
      `export { shortFingerprint } from './src/lib/report-fingerprint.ts'`,
    ].join('; '),
    resolveDir: root,
  },
  outfile: rendererPath,
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  tsconfig: join(root, 'tsconfig.json'),
  plugins: [{
    name: 'no-customer-data',
    setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/(db|auth|storage)$/ }, (args) => ({ path: args.path, namespace: 'public-report' }))
      builder.onLoad({ filter: /.*/, namespace: 'public-report' }, (args) => ({
        contents: `
          const blocked = new Proxy(() => { throw new Error('The public report must never access ${args.path}') }, {
            get() { throw new Error('The public report must never access ${args.path}') },
          })
          export const db = blocked
          export const reportScope = blocked
          export const createDownloadUrls = blocked
          export const createUploadUrl = blocked
          export const removeObjects = blocked
        `,
      }))
    },
  }],
})
let renderer
try {
  renderer = await import(pathToFileURL(rendererPath).href)
} finally {
  await rm(rendererPath)
}
const { ReportDocument, notedEntries, pdfPageTexts, shortFingerprint } = renderer

const inspectedAt = '2026-10-24T02:00:00.000Z'

const [livingRaw, bedroomRaw, kitchenRaw, yardRaw] = await Promise.all([
  readFile(join(stagingDir, 'living-before.jpg')),
  readFile(join(stagingDir, 'bedroom-before.jpg')),
  readFile(join(stagingDir, 'kitchen-before.jpg')),
  readFile(join(stagingDir, 'yard-before.jpg')),
])

// Encode crisp, compact JPEGs (kept well under 2 MB total) from real unedited SG unit photos.
const encodeRoomPhoto = (input) =>
  sharp(input).resize(960, 720).jpeg({ quality: 84, mozjpeg: true }).toBuffer()

const encodeDetailCrop = (input, region) =>
  sharp(input).extract(region).resize(640, 480).jpeg({ quality: 86, mozjpeg: true }).toBuffer()

const [
  livingWide,
  livingConsoleDetail,
  bedroomWide,
  bedroomAirconDetail,
  kitchenWide,
  kitchenHobDetail,
  yardWide,
  yardWasherDetail,
] = await Promise.all([
  encodeRoomPhoto(livingRaw),
  encodeDetailCrop(livingRaw, { left: 40, top: 430, width: 340, height: 255 }),
  encodeRoomPhoto(bedroomRaw),
  encodeDetailCrop(bedroomRaw, { left: 560, top: 0, width: 400, height: 300 }),
  encodeRoomPhoto(kitchenRaw),
  encodeDetailCrop(kitchenRaw, { left: 560, top: 380, width: 400, height: 300 }),
  encodeRoomPhoto(yardRaw),
  encodeDetailCrop(yardRaw, { left: 90, top: 325, width: 400, height: 300 }),
])

const livingPhotos = [
  {
    ref: '1.1',
    anchor: 'photo-1-1',
    storagePath: 'public-report/living-room.jpg',
    note: null,
    annotations: null,
    shows: ['Balcony sliding doors', 'Navy fabric sofa', 'TV console'],
  },
  {
    ref: '1.2',
    anchor: 'photo-1-2',
    storagePath: 'public-report/living-console-detail.jpg',
    note: 'Light scuff on lower cabinet door.',
    shows: ['TV console'],
    annotations: {
      v: 1,
      by: 'public-report-inspector',
      at: inspectedAt,
      w: 640,
      h: 480,
      marks: [{
        shape: 'ring',
        cx: 0.49,
        cy: 0.57,
        rx: 0.12,
        ry: 0.15,
        note: 'Existing scuff recorded at move-in.',
      }],
    },
  },
]

const bedroomPhotos = [
  {
    ref: '2.1',
    anchor: 'photo-2-1',
    storagePath: 'public-report/master-bedroom.jpg',
    note: null,
    annotations: null,
    shows: ['Split aircon unit', 'Built-in wardrobe', 'Queen divan bed & bedside table'],
  },
  {
    ref: '2.2',
    anchor: 'photo-2-2',
    storagePath: 'public-report/master-aircon-detail.jpg',
    note: null,
    annotations: null,
    shows: ['Split aircon unit'],
  },
]

const kitchenPhotos = [
  {
    ref: '3.1',
    anchor: 'photo-3-1',
    storagePath: 'public-report/kitchen.jpg',
    note: null,
    annotations: null,
    shows: ['Kitchen cabinets', 'Quartz countertop & sink', 'Gas hob & cooker hood'],
  },
  {
    ref: '3.2',
    anchor: 'photo-3-2',
    storagePath: 'public-report/kitchen-hob-detail.jpg',
    note: 'Hairline surface scratch beside right burner dial.',
    shows: ['Gas hob & cooker hood'],
    annotations: {
      v: 1,
      by: 'public-report-inspector',
      at: inspectedAt,
      w: 640,
      h: 480,
      marks: [{
        shape: 'ring',
        cx: 0.82,
        cy: 0.56,
        rx: 0.10,
        ry: 0.13,
        note: 'Light glass scratch noted at check-in.',
      }],
    },
  },
]

const yardPhotos = [
  {
    ref: '4.1',
    anchor: 'photo-4-1',
    storagePath: 'public-report/service-yard.jpg',
    note: null,
    annotations: null,
    shows: ['Washing machine', 'Retractable drying rack', 'Louvre windows & floor trap'],
  },
  {
    ref: '4.2',
    anchor: 'photo-4-2',
    storagePath: 'public-report/yard-washer-detail.jpg',
    note: null,
    annotations: null,
    shows: ['Washing machine'],
  },
]

const withDefaults = (items) =>
  items.map((item) => ({ identifier: null, meterReading: null, photoRefs: [], ...item }))

const refOf = (photo) => ({ ref: photo.ref, anchor: photo.anchor })

const rooms = [
  {
    number: 1,
    name: 'Living room',
    anchor: 'room-1',
    photos: livingPhotos,
    items: withDefaults([
      {
        name: 'Main door & digital lock',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Yale YDM4109+',
        notes: 'Master PIN reset at handover. 2 RFID cards, 2 physical keys, 2 condo access cards and 1 mailbox key handed over.',
      },
      {
        name: 'Split aircon unit',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Mitsubishi Starmex MSXY-FN18VE',
        notes: 'Tested at 20 C; blows cold air with no drips. 1 remote control handed over.',
      },
      {
        name: 'Walls & false ceiling',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Fresh white paint with no cracks or stains. Cove lighting and recessed LEDs working.',
      },
      {
        name: 'Flooring & skirting',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Polished porcelain tiles clean, grout intact, timber skirting secure along both walls.',
      },
      {
        name: 'Balcony sliding doors',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Four-panel aluminium frame and glass intact. Tracks glide smoothly and handle latches firmly.',
        photoRefs: [refOf(livingPhotos[0])],
      },
      {
        name: 'Navy fabric sofa',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Three-seat dark navy fabric sofa sturdy with intact seat cushions and armrests.',
        photoRefs: [refOf(livingPhotos[0])],
      },
      {
        name: 'TV console',
        quantity: 1,
        condition: 'FAIR',
        notes: 'Light oak console. Light scuff on lower cabinet door. Both doors open and close smoothly.',
        photoRefs: livingPhotos.map(refOf),
      },
    ]),
  },
  {
    number: 2,
    name: 'Master bedroom',
    anchor: 'room-2',
    photos: bedroomPhotos,
    items: withDefaults([
      {
        name: 'Split aircon unit',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Mitsubishi Starmex MSXY-FN10VE',
        notes: 'Cools properly, trunking sealed cleanly. 1 remote control handed over.',
        photoRefs: bedroomPhotos.map(refOf),
      },
      {
        name: 'Built-in wardrobe',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Two-panel sliding doors run smoothly. Hanging rods, shelving and internal drawers clean.',
        photoRefs: [refOf(bedroomPhotos[0])],
      },
      {
        name: 'Queen divan bed & bedside table',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Divan bed base, mattress, and dark timber bedside table sturdy and clean.',
        photoRefs: [refOf(bedroomPhotos[0])],
      },
      {
        name: 'Sliding windows',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Three-panel grey aluminium tracks and locks working smoothly. No curtains fitted.',
        photoRefs: [refOf(bedroomPhotos[0])],
      },
      {
        name: 'Flooring & timber skirting',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Tiles clean and level with no chips. Timber skirting intact around perimeter.',
        photoRefs: [refOf(bedroomPhotos[0])],
      },
      {
        name: 'Walls & ceiling',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Paintwork clean throughout with no damp marks, peeling or picture hooks.',
      },
    ]),
  },
  {
    number: 3,
    name: 'Kitchen',
    anchor: 'room-3',
    photos: kitchenPhotos,
    items: withDefaults([
      {
        name: 'Gas hob & cooker hood',
        quantity: 1,
        condition: 'FAIR',
        identifier: 'Rinnai RB-2CG / RH-S929',
        notes: 'Both burners ignite cleanly; hood fan and light working. Hairline surface scratch beside right burner dial.',
        photoRefs: kitchenPhotos.map(refOf),
      },
      {
        name: 'Kitchen cabinets',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Matte white upper cabinets and wood-grain lower drawers clean. Soft-close hinges and runners working.',
        photoRefs: kitchenPhotos.map(refOf),
      },
      {
        name: 'Quartz countertop & sink',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Worktop clean with no chips. Stainless sink, pull-out mixer tap and under-sink trap leak-free.',
        photoRefs: [refOf(kitchenPhotos[0])],
      },
      {
        name: 'Timber-look flooring',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Floor tiles level and clean at kitchen entrance with no water swelling or loose joints.',
        photoRefs: [refOf(kitchenPhotos[0])],
      },
      {
        name: 'Window & recessed lighting',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Sliding window latches cleanly. Recessed ceiling downlights working.',
        photoRefs: [refOf(kitchenPhotos[0])],
      },
      {
        name: 'Refrigerator',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Mitsubishi MR-FC31EP',
        notes: 'Interior shelves clean, door gaskets intact, fridge and freezer cooling properly.',
      },
    ]),
  },
  {
    number: 4,
    name: 'Service yard & utilities',
    anchor: 'room-4',
    photos: yardPhotos,
    items: withDefaults([
      {
        name: 'Washing machine',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Bosch WGA244U0SG 9kg',
        notes: 'Front-load drum clean, rubber seal dry, inlet tap and drain hose tested leak-free.',
        photoRefs: yardPhotos.map(refOf),
      },
      {
        name: 'Retractable drying rack',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Wall-mounted stainless steel accordion rack extends and folds smoothly.',
        photoRefs: [refOf(yardPhotos[0])],
      },
      {
        name: 'Louvre windows & floor trap',
        quantity: 1,
        condition: 'GOOD',
        notes: 'Glass louvre blades intact and open evenly. Non-slip floor tiles clean and drain clear.',
        photoRefs: [refOf(yardPhotos[0])],
      },
      {
        name: 'SP Group electricity meter',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Meter E-8492014',
        meterReading: '14,826 kWh',
        notes: 'Verified from corridor electrical riser at handover.',
      },
      {
        name: 'SP Group water meter',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Meter W-3910482',
        meterReading: '00612.4 m3',
        notes: 'Verified from service riser cabinet. Main stopcock accessible and working.',
      },
      {
        name: 'SP Group town gas meter',
        quantity: 1,
        condition: 'GOOD',
        identifier: 'Meter G-205817',
        meterReading: '00184.2 m3',
        notes: 'Supply active and isolation valve working.',
      },
    ]),
  },
]

// The same invented ink drawings used in the landing page, never a real signature.
const signaturePaths = [
  [
    'M13 49C25 32 32 13 39 14C46 16 37 43 34 51M20 38C31 33 44 31 53 33M43 44C56 29 64 12 58 13C51 15 45 41 50 46C54 50 64 40 67 35C68 31 62 32 60 38C57 47 66 49 75 40M74 34L84 45M87 32L74 47M96 46C114 30 125 9 117 10C108 12 99 39 102 47C105 54 120 44 127 39M128 33C124 39 123 45 128 45C133 45 138 36 140 32L135 45C143 31 150 30 146 41L144 45C152 31 160 29 156 40C152 51 165 44 173 38C185 29 197 30 206 27',
    'M130 24L131 23M25 60C75 52 138 56 195 48',
  ],
  [
    'M18 23C37 15 61 14 76 17M58 17C49 34 43 58 28 59C18 60 13 51 23 45C29 42 36 45 38 48M51 44L62 31L58 44L72 30L66 44L80 29C75 41 76 48 89 35M94 24L123 18M111 14L98 43C95 52 107 42 114 34C119 28 123 33 119 39C113 48 108 43 115 36C122 29 126 30 123 40C121 46 128 42 135 32L130 44C142 28 149 28 145 39C141 49 153 41 161 34L158 42C169 30 177 32 173 38C171 43 181 40 190 34L205 30',
    'M73 57L195 49L180 55',
  ],
]
const signatures = await Promise.all(signaturePaths.map((paths) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="288" viewBox="0 0 220 72"><g fill="none" stroke="#172033" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`,
)).png().toBuffer()))

const report = {
  inspectionId: 'public-report-ET102426',
  reference: 'ET102426',
  kind: 'CHECK_IN',
  address: 'Apartment 08-12, Linden Court, Singapore',
  unit: '08-12',
  line1: 'Linden Court',
  conductedAt: inspectedAt,
  inspector: 'Rachel Tan',
  landlord: 'Alex Lim',
  tenant: 'Jim Tan',
  tenancyStart: '2026-10-24T00:00:00.000Z',
  tenancyEnd: '2027-10-23T00:00:00.000Z',
  deposit: '4200',
  preparer: { name: 'Rachel Tan', email: 'rachel.tan@example.com' },
  branding: {
    agencyName: 'Harbourline Realty Pte Ltd',
    agencyLicence: 'L3000000X (Sample)',
    ceaRegistration: 'R000000X (Sample)',
    phone: null,
    logoPath: null,
    updatedAt: inspectedAt,
  },
  rooms,
  noted: rooms
    .map((room) => ({ room, entries: notedEntries(room) }))
    .filter(({ entries }) => entries.length > 0),
  assessment: null,
  addenda: [],
  signatures: [],
}

// One deterministic fictional fingerprint for both signatures. This public document
// is recognized as a sample report on /verify and never claims to be a real tenancy.
const contentHash = createHash('sha256').update(JSON.stringify(report)).digest('hex')
report.signatures = [
  { name: report.landlord, role: 'Landlord', signedAt: '2026-10-24T03:05:00.000Z' },
  { name: report.tenant, role: 'Tenant', signedAt: '2026-10-24T03:08:00.000Z' },
].map((signature, index) => ({
  ...signature,
  contentHash,
  imageData: 'data:image/png;base64,' + signatures[index].toString('base64'),
}))

const assets = {
  photos: new Map([
    [livingPhotos[0].storagePath, { data: livingWide, width: 960, height: 720, format: 'jpg' }],
    [livingPhotos[1].storagePath, { data: livingConsoleDetail, width: 640, height: 480, format: 'jpg' }],
    [bedroomPhotos[0].storagePath, { data: bedroomWide, width: 960, height: 720, format: 'jpg' }],
    [bedroomPhotos[1].storagePath, { data: bedroomAirconDetail, width: 640, height: 480, format: 'jpg' }],
    [kitchenPhotos[0].storagePath, { data: kitchenWide, width: 960, height: 720, format: 'jpg' }],
    [kitchenPhotos[1].storagePath, { data: kitchenHobDetail, width: 640, height: 480, format: 'jpg' }],
    [yardPhotos[0].storagePath, { data: yardWide, width: 960, height: 720, format: 'jpg' }],
    [yardPhotos[1].storagePath, { data: yardWasherDetail, width: 640, height: 480, format: 'jpg' }],
  ]),
  logo: null,
  evidence: new Map(),
  signatures: signatures.map((data) => ({ data, width: 880, height: 288, format: 'png' })),
}

const document = cloneElement(ReportDocument({ model: report, assets }), {
  subject: 'Fictional property report demonstrating Kivilo. All identities, property details and signatures are invented; no customer information is included.',
  creationDate: new Date(inspectedAt),
  modificationDate: new Date(inspectedAt),
})

const pdf = await renderToBuffer(document)
const pageTexts = await pdfPageTexts(pdf)
assert.equal(pageTexts.length, 7, `Expected 7 pages (cover, noted condition, 4 rooms, agreement), got ${pageTexts.length}`)
assert.match(pageTexts[0], /Harbourline Realty Pte Ltd.*Agency licence L3000000X \(Sample\).*Rachel Tan.*CEA registration R000000X \(Sample\).*Condition report.*Apartment 08-12, Linden Court, Singapore/)
assert.match(pageTexts[1], /Noted condition.*TV console.*Gas hob & cooker hood/)
assert.match(pageTexts[2], /Living room.*Main door & digital lock.*TV console.*Light scuff on lower cabinet door/)
assert.match(pageTexts[3], /Master bedroom.*Split aircon unit.*Built-in wardrobe/)
assert.match(pageTexts[4], /Kitchen.*Gas hob & cooker hood.*Timber-look flooring/)
assert.match(pageTexts[5], /Service yard & utilities.*SP Group electricity meter.*14,826 kWh/)
assert.match(pageTexts[6], /Alex Lim.*Jim Tan/)
assert.ok(pageTexts.every((text, index) => text.includes(`Page ${index + 1} of 7`)))
assert.ok(!pageTexts.join(' ').includes('Photo unavailable'))
assert.ok(pdf.length < 2 * 1024 * 1024, `Expected PDF under 2 MB, got ${pdf.length} bytes`)

await mkdir(output, { recursive: true })
const pdfPath = join(output, 'property-condition-report.pdf')
await writeFile(pdfPath, pdf)

const temporary = await mkdtemp(join(tmpdir(), 'kivilo-report-preview-'))
try {
  for (const [page, name] of [[1, 'report-cover'], [3, 'report-inventory']]) {
    const prefix = join(temporary, name)
    execFileSync('pdftoppm', ['-f', String(page), '-l', String(page), '-singlefile', '-scale-to', '1684', '-png', pdfPath, prefix])
    await sharp(prefix + '.png').webp({ quality: 92 }).toFile(join(output, name + '.webp'))
  }
} finally {
  await rm(temporary, { recursive: true, force: true })
}

const pdfSha256 = createHash('sha256').update(pdf).digest('hex')
console.log(`Wrote ${pdfPath} (${pdf.length} bytes, ${pageTexts.length} pages) and two page previews.`)
console.log(`PDF SHA-256: ${pdfSha256}`)
console.log(`Content fingerprint: ${shortFingerprint(contentHash)}`)
