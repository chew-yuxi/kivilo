import { join } from 'node:path'
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import { normalizeRoomKey } from '@/lib/floor-plan-schema'

export type ExtractedFloorPlanPin = {
  label: string
  roomKey: string
  x: number
  y: number
}

export type FloorPlanPdfExtraction = {
  width: number | null
  height: number | null
  pins: ExtractedFloorPlanPin[]
}

export type PdfTextSpan = {
  str: string
  x: number
  y: number
  width: number
  height: number
}

const MAX_PAGES = 20
const MAX_PINS = 30

// Deterministic dictionary of brochure / HDB / condominium / landed floor plan labels.
// Every pattern is whole-label anchored so marketing copy (e.g. "Dining Lounges",
// "Where urban living meets nature") never falsely registers as a room pin.
// Order matters: more specific labels (e.g. MASTER BEDROOM) match before generic ones.
const ROOM_LABEL_PATTERNS: [RegExp, string][] = [
  [/^master\s+bed(?:room)?$/i, 'Master bedroom'],
  [/^m\.?\s*b\.?\s*r\.?$/i, 'Master bedroom'],
  [/^main\s+bed(?:room)?$/i, 'Master bedroom'],
  [/^master\s+(?:bath(?:room)?|en\s*suite|ensuite|wc)$/i, 'Master bathroom'],
  [/^(?:m\.?\s*bath(?:room)?|mbath|m\.?\s*b\.?)$/i, 'Master bathroom'],
  [/^common\s+(?:bath(?:room)?|toilet|wc)$/i, 'Common bathroom'],
  [/^c\.?\s*bath(?:room)?$/i, 'Common bathroom'],
  [/^junior\s+master(?:\s+bed(?:room)?)?$/i, 'Bedroom 2'],
  [/^(?:bed(?:room)?|br)\s*2$/i, 'Bedroom 2'],
  [/^(?:bed(?:room)?|br)\s*3$/i, 'Bedroom 3'],
  [/^(?:bed(?:room)?|br)\s*4$/i, 'Bedroom 4'],
  [/^(?:bed(?:room)?|br)\s*5$/i, 'Bedroom 5'],
  [/^(?:bed(?:room)?|br)\s*1$/i, 'Bedroom 1'],
  [/^bed(?:room)?$/i, 'Bedroom 1'],
  [/^(?:living|liv\.?)\s*(?:\/|&|and)\s*(?:dining|din\.?)$/i, 'Living room'],
  [/^living(?:\s+(?:room|area|hall))?$/i, 'Living room'],
  [/^dining(?:\s+(?:room|area))?$/i, 'Dining room'],
  [/^(?:wet|dry)\s+kitchen$/i, 'Kitchen'],
  [/^(?:kitchen(?:ette)?|kit\.?)$/i, 'Kitchen'],
  [/^(?:bath(?:room)?\s*1|b\s*1)$/i, 'Master bathroom'],
  [/^(?:bath(?:room)?\s*2|b\s*2)$/i, 'Common bathroom'],
  [/^(?:bath(?:room)?\s*3|b\s*3)$/i, 'Bathroom 3'],
  [/^(?:bath(?:room)?\s*4|b\s*4)$/i, 'Bathroom 4'],
  [/^(?:bath(?:room)?|powder\s+room|wc|toilet)$/i, 'Bathroom'],
  [/^study(?:\s+room)?$/i, 'Study'],
  [/^(?:bal(?:c(?:ony)?)?\.?|(?:roof\s+)?terrace|private\s+enclosed\s+space|p\.?\s*e\.?\s*s\.?)$/i, 'Balcony'],
  [/^(?:(?:household|bomb)\s+shelter|h\.?\s*s\.?|service\s+yard|utility(?:\s*\/\s*yard)?|util\.?|yard|store(?:\s*room)?|storeroom)$/i, 'Utility / yard'],
  [/^(?:foyer|entrance(?:\s+hall)?|(?:car\s+)?porch)$/i, 'Entrance'],
  [/^family\s+(?:room|area)$/i, 'Family room'],
]

const BROCHURE_METADATA_PATTERN =
  /\b(?:sq\s*ft|sqft|sqm|sq\s*m|scale|type\s+[a-z0-9]|floor\s+plan|disclaimer|legend|gross\s+floor|strata|artist|impression|penthouse|duplex|storey|level\s+\d+|block\s+\d+|pool|garden|lounge|deck|pavilion)\b/i

const UNIT_TYPE_HEADER_PATTERN =
  /^\d+\s*[-]?\s*bed(?:room)?s?(?:\s*\+\s*(?:study|guest|family))?$/i

function matchRoomLabel(text: string): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned || cleaned.length > 32 || cleaned.split(' ').length > 4) return null
  if (UNIT_TYPE_HEADER_PATTERN.test(cleaned)) return null

  const base = cleaned
    .replace(/\s*\([^)]{1,24}\)\s*$/i, '')
    .replace(/\s+\d+(?:\.\d+)?\s*(?:m|mm|cm|ft)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:m|mm|cm|ft)?$/i, '')
    .replace(/[:.,]+$/, '')
    .trim()
  if (!base) return null
  // Ignore marketing titles, facility names, disclaimers, legends or area summaries.
  if (BROCHURE_METADATA_PATTERN.test(base)) return null
  for (const [pattern, label] of ROOM_LABEL_PATTERNS) {
    if (pattern.test(base)) return label
  }
  return null
}

function clampCoord(value: number): number {
  if (!Number.isFinite(value)) return 0.5
  return Math.round(Math.min(0.96, Math.max(0.04, value)) * 10_000) / 10_000
}

type Cluster = {
  text: string
  minX: number
  maxX: number
  minY: number
  maxY: number
  height: number
}

/// Pure, deterministic extractor over PDF text spans (in PDF user-space coordinates,
/// where origin (0, 0) is bottom-left). Merges multi-word and two-line stacked labels
/// such as "MASTER" over "BEDROOM", converts coordinates to top-left normalized 0..1,
/// and deduplicates adjacent labels.
export function extractPinsFromTextSpans(
  spans: PdfTextSpan[],
  pageWidth: number,
  pageHeight: number,
): ExtractedFloorPlanPin[] {
  if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight) || pageWidth <= 0 || pageHeight <= 0 || spans.length === 0) {
    return []
  }
  const cleaned = spans
    .filter((span) => Number.isFinite(span.x) && Number.isFinite(span.y) && Number.isFinite(span.width) && Number.isFinite(span.height))
    .map((span) => ({
      ...span,
      str: span.str.replace(/\s+/g, ' ').trim(),
      width: Math.max(span.width, span.str.length * Math.max(span.height, 6) * 0.45),
      height: Math.max(span.height, 6),
    }))
    .filter((span) => span.str.length > 0 && span.str.length <= 48)

  // Step 1: sort top-to-bottom (descending PDF y), then left-to-right.
  cleaned.sort((a, b) => b.y - a.y || a.x - b.x)

  // Step 2: merge spans on the same baseline that sit close horizontally.
  const lines: Cluster[] = []
  for (const span of cleaned) {
    const line = lines.find((candidate) => {
      const sameRow = Math.abs(candidate.minY - span.y) <= Math.max(candidate.height, span.height) * 0.65
      const gap = span.x - candidate.maxX
      return sameRow && gap >= -span.height * 0.5 && gap <= Math.max(candidate.height, span.height) * 1.8
    })
    if (line) {
      line.text = `${line.text} ${span.str}`.trim()
      line.minX = Math.min(line.minX, span.x)
      line.maxX = Math.max(line.maxX, span.x + span.width)
      line.minY = Math.min(line.minY, span.y)
      line.maxY = Math.max(line.maxY, span.y + span.height)
      line.height = Math.max(line.height, span.height)
    } else {
      lines.push({
        text: span.str,
        minX: span.x,
        maxX: span.x + span.width,
        minY: span.y,
        maxY: span.y + span.height,
        height: span.height,
      })
    }
  }

  // Step 3: merge vertically stacked two-line labels (e.g. "MASTER" directly above "BEDROOM").
  const merged: Cluster[] = []
  const consumed = new Set<number>()
  for (let i = 0; i < lines.length; i++) {
    if (consumed.has(i)) continue
    const top = lines[i]
    const topCenterX = (top.minX + top.maxX) / 2
    let combined = top
    for (let j = i + 1; j < lines.length; j++) {
      if (consumed.has(j)) continue
      const below = lines[j]
      const verticalGap = top.minY - below.maxY
      const belowCenterX = (below.minX + below.maxX) / 2
      const horizontalAligned = Math.abs(topCenterX - belowCenterX) <= Math.max(top.maxX - top.minX, below.maxX - below.minX, top.height * 3) * 0.75
      if (verticalGap >= -top.height * 0.4 && verticalGap <= top.height * 1.5 && horizontalAligned) {
        const joinedText = `${top.text} ${below.text}`
        if (matchRoomLabel(joinedText)) {
          consumed.add(j)
          combined = {
            text: joinedText,
            minX: Math.min(top.minX, below.minX),
            maxX: Math.max(top.maxX, below.maxX),
            minY: Math.min(top.minY, below.minY),
            maxY: Math.max(top.maxY, below.maxY),
            height: Math.max(top.height, below.height),
          }
          break
        }
      }
    }
    merged.push(combined)
  }

  // Step 4: match against the deterministic room dictionary and deduplicate nearby pins.
  const pins: ExtractedFloorPlanPin[] = []
  for (const cluster of merged) {
    const label = matchRoomLabel(cluster.text)
    if (!label) continue
    const centerX = (cluster.minX + cluster.maxX) / 2
    const centerY = (cluster.minY + cluster.maxY) / 2
    const x = clampCoord(centerX / pageWidth)
    const y = clampCoord(1 - centerY / pageHeight)
    const roomKey = normalizeRoomKey(label)
    const duplicate = pins.some(
      (existing) =>
        existing.roomKey === roomKey &&
        Math.hypot(existing.x - x, existing.y - y) < 0.12,
    )
    if (duplicate) continue
    pins.push({ label, roomKey, x, y })
    if (pins.length >= MAX_PINS) break
  }

  return pins
}

/// Deterministic PDF text-layer extractor for developer / HDB brochure floor plans.
/// Runs strictly on the server with zero generative AI or external calls.
export async function extractFloorPlanPdf(bytes: Uint8Array): Promise<FloorPlanPdfExtraction> {
  const task = getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: join(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts/'),
    cMapUrl: join(process.cwd(), 'node_modules/pdfjs-dist/cmaps/'),
    cMapPacked: true,
    useWorkerFetch: false,
    useWasm: false,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: 0,
  })
  const timer = setTimeout(() => { void task.destroy() }, 10_000)
  try {
    const pdf = await task.promise
    const pagesToInspect = Math.min(pdf.numPages, MAX_PAGES)
    let fallbackWidth: number | null = null
    let fallbackHeight: number | null = null
    let bestPage: { width: number; height: number; pins: ExtractedFloorPlanPin[]; distinct: number } | null = null
    for (let pageNumber = 1; pageNumber <= pagesToInspect; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1 })
      if (!Number.isFinite(viewport.width) || !Number.isFinite(viewport.height) || viewport.width <= 0 || viewport.height <= 0) {
        page.cleanup()
        continue
      }
      const width = Math.round(viewport.width)
      const height = Math.round(viewport.height)
      if (fallbackWidth === null) {
        fallbackWidth = width
        fallbackHeight = height
      }
      const reader = page.streamTextContent().getReader() as ReadableStreamDefaultReader<TextContent>
      const spans: PdfTextSpan[] = []
      try {
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          for (const item of chunk.value.items) {
            if (!('str' in item) || !item.str.trim()) continue
            const transform = item.transform as number[]
            const transformed = Util.transform(viewport.transform, transform)
            const x = transformed[4]
            const topY = transformed[5]
            const heightPx = Math.hypot(transformed[2] ?? 0, transformed[3] ?? 0) || item.height || 10
            const itemWidth = item.width ?? 0
            if (
              !Number.isFinite(x) ||
              !Number.isFinite(topY) ||
              !Number.isFinite(heightPx) ||
              !Number.isFinite(itemWidth)
            ) {
              continue
            }
            const y = viewport.height - topY
            spans.push({
              str: item.str,
              x,
              y,
              width: Math.max(0, itemWidth),
              height: Math.max(1, heightPx),
            })
          }
        }
      } finally {
        reader.releaseLock()
      }
      page.cleanup()
      const pins = extractPinsFromTextSpans(spans, viewport.width, viewport.height)
      if (pins.length === 0) continue
      const distinct = new Set(pins.map((pin) => pin.roomKey)).size
      if (distinct >= 4) {
        return { width, height, pins }
      }
      if (
        !bestPage ||
        distinct > bestPage.distinct ||
        (distinct === bestPage.distinct && pins.length > bestPage.pins.length)
      ) {
        bestPage = { width, height, pins, distinct }
      }
    }
    if (bestPage) {
      return { width: bestPage.width, height: bestPage.height, pins: bestPage.pins }
    }
    return { width: fallbackWidth, height: fallbackHeight, pins: [] }
  } catch {
    return { width: null, height: null, pins: [] }
  } finally {
    clearTimeout(timer)
    await task.destroy()
  }
}
