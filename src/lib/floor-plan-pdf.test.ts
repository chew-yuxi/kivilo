import { describe, expect, test } from 'vitest'
import { extractFloorPlanPdf, extractPinsFromTextSpans } from '@/lib/floor-plan-pdf'
import { normalizeRoomKey } from '@/lib/floor-plan-schema'

/// Builds a tiny valid single-page PDF containing positioned Helvetica text labels
/// so we can exercise `extractFloorPlanPdf` end-to-end without external fixtures.
function buildMinimalFloorPlanPdf(labels: { text: string; x: number; y: number }[]): Uint8Array {
  const streamLines = labels.map(
    ({ text, x, y }) => `BT /F1 12 Tf ${x} ${y} Td (${text}) Tj ET`,
  )
  const stream = streamLines.join('\n')
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
  ]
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

describe('normalizeRoomKey', () => {
  test('normalizes Singapore, Malaysia, and brochure room aliases to stable keys', () => {
    expect(normalizeRoomKey('LIVING')).toBe('living room')
    expect(normalizeRoomKey('Living / Dining')).toBe('living room')
    expect(normalizeRoomKey('MBR')).toBe('master bedroom')
    expect(normalizeRoomKey('Master Bedroom')).toBe('master bedroom')
    expect(normalizeRoomKey('BR2')).toBe('bedroom 2')
    expect(normalizeRoomKey('M. Bath')).toBe('master bathroom')
    expect(normalizeRoomKey('Common Bath')).toBe('common bathroom')
    expect(normalizeRoomKey('Wet Kitchen')).toBe('kitchen')
    expect(normalizeRoomKey('Household Shelter')).toBe('utility / yard')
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

  test('returns empty pins gracefully on unreadable bytes', async () => {
    const result = await extractFloorPlanPdf(new Uint8Array([1, 2, 3, 4]))
    expect(result).toEqual({ width: null, height: null, pins: [] })
  })
})
