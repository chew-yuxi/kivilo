import { describe, expect, test } from 'vitest'
import { extractFloorPlanPdf, extractPinsFromTextSpans } from '@/lib/floor-plan-pdf'
import { normalizeRoomKey } from '@/lib/floor-plan-schema'

/// Builds a valid single- or multi-page PDF containing positioned Helvetica text
/// labels so we can exercise `extractFloorPlanPdf` end-to-end without external fixtures.
function buildMinimalFloorPlanPagesPdf(
  pages: { width?: number; height?: number; labels: { text: string; x: number; y: number }[] }[],
): Uint8Array {
  const objects: string[] = []
  const pageCount = pages.length
  // 1: Catalog, 2: Pages, 3: Helvetica font, then pairs of [Page, Content] starting at object 4
  const pageRefs: string[] = []
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj')
  objects.push('') // placeholder for 2
  objects.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj')

  for (let i = 0; i < pageCount; i++) {
    const pageObjId = 4 + i * 2
    const contentObjId = pageObjId + 1
    pageRefs.push(`${pageObjId} 0 R`)
    const page = pages[i]
    const width = page.width ?? 600
    const height = page.height ?? 400
    const stream = page.labels
      .map(({ text, x, y }) => `BT /F1 12 Tf ${x} ${y} Td (${text}) Tj ET`)
      .join('\n')
    objects.push(
      `${pageObjId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >> endobj`,
    )
    objects.push(
      `${contentObjId} 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    )
  }
  objects[1] = `2 0 obj << /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pageCount} >> endobj`

  let body = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'))
    body += `${obj}\n`
  }
  const xrefStart = Buffer.byteLength(body, 'utf8')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return new Uint8Array(Buffer.from(body, 'utf8'))
}

function buildMinimalFloorPlanPdf(labels: { text: string; x: number; y: number }[]): Uint8Array {
  return buildMinimalFloorPlanPagesPdf([{ labels }])
}

describe('normalizeRoomKey', () => {
  test('normalizes Singapore, Malaysia, and brochure room aliases to stable keys', () => {
    expect(normalizeRoomKey('LIVING')).toBe('living room')
    expect(normalizeRoomKey('Living / Dining')).toBe('living room')
    expect(normalizeRoomKey('LIV/DIN')).toBe('living room')
    expect(normalizeRoomKey('MBR')).toBe('master bedroom')
    expect(normalizeRoomKey('M.B.R.')).toBe('master bedroom')
    expect(normalizeRoomKey('Main bedroom')).toBe('master bedroom')
    expect(normalizeRoomKey('Master Bedroom')).toBe('master bedroom')
    expect(normalizeRoomKey('BR2')).toBe('bedroom 2')
    expect(normalizeRoomKey('M. Bath')).toBe('master bathroom')
    expect(normalizeRoomKey('MBATH')).toBe('master bathroom')
    expect(normalizeRoomKey('MB')).toBe('master bathroom')
    expect(normalizeRoomKey('B1')).toBe('master bathroom')
    expect(normalizeRoomKey('Common Bath')).toBe('common bathroom')
    expect(normalizeRoomKey('B2')).toBe('common bathroom')
    expect(normalizeRoomKey('BATH 3')).toBe('bathroom 3')
    expect(normalizeRoomKey('B3')).toBe('bathroom 3')
    expect(normalizeRoomKey('Wet Kitchen')).toBe('kitchen')
    expect(normalizeRoomKey('KIT.')).toBe('kitchen')
    expect(normalizeRoomKey('my kit')).toBe('my kit')
    expect(normalizeRoomKey('Household Shelter')).toBe('utility / yard')
    expect(normalizeRoomKey('H.S.')).toBe('utility / yard')
    expect(normalizeRoomKey('UTIL.')).toBe('utility / yard')
    expect(normalizeRoomKey('BAL.')).toBe('balcony')
    expect(normalizeRoomKey('BALCONY')).toBe('balcony')
    expect(normalizeRoomKey('Custom Loft')).toBe('custom loft')
  })
})

describe('extractPinsFromTextSpans', () => {
  test('merges stacked two-line labels, converts PDF coordinates to top-left 0..1, and skips disclaimers', () => {
    const pins = extractPinsFromTextSpans(
      [
        // Stacked "MASTER" over "BEDROOM" near top-right (PDF y = 320 / 400 -> top-left y ≈ 0.2)
        { str: 'MASTER', x: 420, y: 324, width: 54, height: 10 },
        { str: 'BEDROOM', x: 418, y: 310, width: 60, height: 10 },
        // Single-line "LIVING" near center-left (PDF y = 200 / 400 -> top-left y ≈ 0.5)
        { str: 'LIVING', x: 120, y: 200, width: 42, height: 10 },
        // Same-row "DRY" + "KITCHEN" near bottom-left (PDF y = 80 / 400 -> top-left y ≈ 0.8)
        { str: 'DRY', x: 90, y: 80, width: 24, height: 10 },
        { str: 'KITCHEN', x: 120, y: 80, width: 50, height: 10 },
        // Brochure metadata that must be ignored
        { str: 'TYPE A1 980 SQFT FLOOR PLAN', x: 40, y: 380, width: 180, height: 10 },
        { str: 'DISCLAIMER: SCALE APPROXIMATE', x: 40, y: 20, width: 180, height: 8 },
      ],
      600,
      400,
    )

    expect(pins.map((p) => p.label)).toEqual([
      'Master bedroom',
      'Living room',
      'Kitchen',
    ])
    expect(pins[0].roomKey).toBe('master bedroom')
    expect(pins[0].x).toBeGreaterThan(0.7)
    expect(pins[0].y).toBeLessThan(0.25)

    expect(pins[1].x).toBeCloseTo(0.235, 1)
    expect(pins[1].y).toBeCloseTo(0.49, 1)

    expect(pins[2].roomKey).toBe('kitchen')
    expect(pins[2].y).toBeGreaterThan(0.75)
  })

  test('recognizes Singapore brochure abbreviations and strips trailing dimensions while rejecting prose and unit headers', () => {
    const pins = extractPinsFromTextSpans(
      [
        { str: 'LIV/DIN (3.2m x 4.0m)', x: 100, y: 320, width: 80, height: 10 },
        { str: 'MBATH', x: 250, y: 320, width: 40, height: 10 },
        { str: 'MB', x: 350, y: 320, width: 20, height: 10 },
        { str: 'B2', x: 450, y: 320, width: 20, height: 10 },
        { str: 'BATH 3', x: 100, y: 220, width: 40, height: 10 },
        { str: 'KIT', x: 250, y: 220, width: 24, height: 10 },
        { str: 'BAL (12 sqm)', x: 350, y: 220, width: 60, height: 10 },
        { str: 'UTIL', x: 450, y: 220, width: 24, height: 10 },
        { str: 'HS', x: 100, y: 120, width: 20, height: 10 },
        { str: 'Main bedroom', x: 250, y: 120, width: 60, height: 10 },
        // Prose, amenity names, and unit-type headers that must be ignored
        { str: 'WHERE URBAN LIVING MEETS NATURE', x: 50, y: 380, width: 200, height: 12 },
        { str: 'Embrace exclusive living in the', x: 50, y: 360, width: 200, height: 12 },
        { str: 'Dining Lounges', x: 50, y: 340, width: 90, height: 10 },
        { str: 'Main Entrance', x: 50, y: 300, width: 90, height: 10 },
        { str: 'Waterfall Terrace', x: 50, y: 280, width: 90, height: 10 },
        { str: '1-Bedroom', x: 50, y: 260, width: 60, height: 10 },
        { str: '2 Bedrooms', x: 50, y: 240, width: 60, height: 10 },
        { str: '3 Bedroom + Study', x: 50, y: 200, width: 90, height: 10 },
      ],
      600,
      400,
    )

    expect(pins.map((p) => p.roomKey)).toEqual([
      'living room',
      'master bathroom',
      'master bathroom',
      'common bathroom',
      'bathroom 3',
      'kitchen',
      'balcony',
      'utility / yard',
      'utility / yard',
      'master bedroom',
    ])
  })

  test('deduplicates adjacent duplicate labels while keeping distinct rooms', () => {
    const pins = extractPinsFromTextSpans(
      [
        { str: 'BATH 1', x: 100, y: 200, width: 40, height: 10 },
        { str: 'MASTER BATH', x: 105, y: 195, width: 60, height: 10 },
        { str: 'BATH 2', x: 450, y: 200, width: 40, height: 10 },
      ],
      600,
      400,
    )
    expect(pins.map((p) => p.roomKey)).toEqual(['master bathroom', 'common bathroom'])
  })
})

describe('extractFloorPlanPdf', () => {
  test('extracts room pins and dimensions from a real PDF byte buffer', async () => {
    const pdfBytes = buildMinimalFloorPlanPdf([
      { text: 'LIVING', x: 120, y: 260 },
      { text: 'MASTER BEDROOM', x: 420, y: 280 },
      { text: 'KITCHEN', x: 150, y: 90 },
      { text: 'BATH 1', x: 460, y: 110 },
    ])

    const result = await extractFloorPlanPdf(pdfBytes)
    expect(result.width).toBe(600)
    expect(result.height).toBe(400)
    expect(result.pins.map((p) => p.roomKey)).toEqual([
      'master bedroom',
      'living room',
      'master bathroom',
      'kitchen',
    ])
    for (const pin of result.pins) {
      expect(pin.x).toBeGreaterThanOrEqual(0.04)
      expect(pin.x).toBeLessThanOrEqual(0.96)
      expect(pin.y).toBeGreaterThanOrEqual(0.04)
      expect(pin.y).toBeLessThanOrEqual(0.96)
    }
  })

  test('selects the richest floor plan page across multi-page brochures rather than stopping at page 1', async () => {
    const pdfBytes = buildMinimalFloorPlanPagesPdf([
      {
        width: 800,
        height: 600,
        labels: [{ text: 'BALCONY', x: 100, y: 200 }],
      },
      {
        width: 1000,
        height: 700,
        labels: [
          { text: 'LIVING', x: 200, y: 500 },
          { text: 'MASTER BEDROOM', x: 700, y: 500 },
          { text: 'KITCHEN', x: 200, y: 200 },
          { text: 'BATH 2', x: 700, y: 200 },
        ],
      },
    ])

    const result = await extractFloorPlanPdf(pdfBytes)
    expect(result.width).toBe(1000)
    expect(result.height).toBe(700)
    expect(result.pins.map((p) => p.roomKey)).toEqual([
      'living room',
      'master bedroom',
      'kitchen',
      'common bathroom',
    ])
  })

  test('returns empty pins gracefully on unreadable bytes', async () => {
    const result = await extractFloorPlanPdf(new Uint8Array([1, 2, 3, 4]))
    expect(result).toEqual({ width: null, height: null, pins: [] })
  })

  test('ignores NaN or Infinity coordinates and handles empty spans safely', () => {
    const pins = extractPinsFromTextSpans(
      [
        { str: 'LIVING ROOM', x: Number.NaN, y: 100, width: 60, height: 12 },
        { str: 'KITCHEN', x: 100, y: Number.POSITIVE_INFINITY, width: 50, height: 12 },
        { str: 'MASTER BEDROOM', x: 200, y: 200, width: 80, height: 12 },
      ],
      800,
      600,
    )
    expect(pins.map((pin) => pin.roomKey)).toEqual(['master bedroom'])
    expect(pins[0].x).toBeGreaterThanOrEqual(0.04)
    expect(pins[0].y).toBeGreaterThanOrEqual(0.04)
  })
})
