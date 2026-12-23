import sharp, { type OverlayOptions } from 'sharp'
import {
  formatListingPrice,
  formatListingSpecs,
  formatPublicListingAddress,
  formatStatutoryAttributionLine,
  hasStagedPhoto,
  resolvePhotoBuffer,
  resolvePublicListingTitle,
  VIRTUAL_STAGING_DISCLOSURE,
  type ListingFlyerData,
  type ListingFlyerMode,
} from '@/lib/listing-flyer-pdf'

export type ListingCardFormat = 'bento' | 'story'

export type RenderCardOptions = {
  format: ListingCardFormat
  mode?: ListingFlyerMode
  fetchFn?: typeof fetch
  maxImageBytes?: number
  imageTimeoutMs?: number
}

const FONT_STACK = 'DejaVu Sans, Liberation Sans, Helvetica, Arial, sans-serif'
const OBSIDIAN_BG = '#111114'
const SURFACE_DARK = '#1B1B1F'
const HAIRLINE_DARK = '#2B2B31'
const ACCENT_PINK = '#DB2777'
const WHITE = '#FFFFFF'
const SILVER = '#E5E7EB'
const MUTED = '#A1A1AA'
const STAGED_AMBER = '#FBBF24'

/// Strictly escapes all XML/SVG special characters and strips control characters to prevent SVG injection.
export function escapeSvgText(raw: string): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\u2014|\u2013|\u00b7/g, ', ')
    .replace(/-{2,}/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function truncateText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxChars) return clean
  const cut = clean.lastIndexOf(' ', maxChars - 3)
  const end = cut > Math.floor(maxChars * 0.5) ? cut : maxChars - 3
  return `${clean.slice(0, end).trimEnd()}...`
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxCharsPerLine) {
      current = candidate
    } else {
      if (current) {
        lines.push(current)
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = truncateText(`${lines[maxLines - 1]} ${word}`, maxCharsPerLine)
          return lines
        }
      }
      current = word.length > maxCharsPerLine ? truncateText(word, maxCharsPerLine) : word
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current)
  }
  return lines
}

function wrapWordsUnbounded(text: string, maxCharsPerLine: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    if (word.length > maxCharsPerLine) {
      if (current) {
        lines.push(current)
        current = ''
      }
      for (let i = 0; i < word.length; i += maxCharsPerLine) {
        const chunk = word.slice(i, i + maxCharsPerLine)
        if (chunk.length === maxCharsPerLine && i + maxCharsPerLine < word.length) {
          lines.push(chunk)
        } else {
          current = chunk
        }
      }
      continue
    }

    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxCharsPerLine) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

/// Wraps statutory particulars across as many lines as needed with zero truncation so every
/// legally required identifier (name, reg, mobile, agency name, firm reg, MY office phone,
/// and firm address) always appears in full on Bento and Story cards.
export function wrapStatutoryLines(text: string, maxCharsPerLine: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (!clean.includes(' | ')) {
    return wrapWordsUnbounded(clean, maxCharsPerLine)
  }

  const segments = clean.split(/\s*\|\s*/).filter(Boolean)
  const lines: string[] = []
  let current = ''

  for (const seg of segments) {
    const candidate = current ? `${current} | ${seg}` : seg
    if (candidate.length <= maxCharsPerLine) {
      current = candidate
      continue
    }

    if (current) {
      lines.push(current)
      current = ''
    }

    if (seg.length <= maxCharsPerLine) {
      current = seg
    } else {
      const wrapped = wrapWordsUnbounded(seg, maxCharsPerLine)
      lines.push(...wrapped.slice(0, -1))
      current = wrapped[wrapped.length - 1] ?? ''
    }
  }

  if (current) {
    lines.push(current)
  }
  return lines
}

type ComputedCardLayout = {
  footerTop: number
  footerHeight: number
  pillY: number
  pillHeight: number
  priceY: number
  specsY: number
  addressLines: string[]
  addressStartY: number
  addressLineHeight: number
  stagedY: number
  dividerY: number
  statutoryLines: string[]
  statutoryStartY: number
  statutoryLineHeight: number
  statutoryFontSize: number
}

function computeCardLayout(input: {
  height: number
  requestedFooterTop: number
  format: ListingCardFormat
  publicAddress: string
  statutoryLine: string
  anyDisplayedStaged: boolean
}): ComputedCardLayout {
  const isStory = input.format === 'story'
  const addressLines = wrapLines(input.publicAddress, isStory ? 44 : 48, 2)
  const statutoryFontSize = isStory ? 18 : 17
  const statutoryLineHeight = isStory ? 24 : 22
  const maxStatutoryChars = isStory ? 72 : 76
  const statutoryLines = wrapStatutoryLines(
    input.statutoryLine || 'Salesperson and agency particulars required before public posting',
    maxStatutoryChars,
  )

  const pillTopOffset = isStory ? 40 : 26
  const pillHeight = isStory ? 44 : 42
  const priceRelY = pillTopOffset + pillHeight + (isStory ? 70 : 56)
  const specsRelY = priceRelY + (isStory ? 46 : 38)
  const addressStartRelY = specsRelY + (isStory ? 42 : 34)
  const addressLineHeight = isStory ? 32 : 27
  const afterAddressRelY = addressStartRelY + Math.max(1, addressLines.length) * addressLineHeight
  const stagedRelY = afterAddressRelY + (isStory ? 14 : 6)
  const contentBottomRelY = input.anyDisplayedStaged ? stagedRelY + (isStory ? 18 : 16) : afterAddressRelY
  const minDividerGap = isStory ? 20 : 14
  const statutoryBelowDivider = isStory ? 28 : 25
  const bottomSafe = isStory ? 104 : 24

  const requiredFooterHeight = Math.ceil(
    contentBottomRelY +
      minDividerGap +
      statutoryBelowDivider +
      Math.max(0, statutoryLines.length - 1) * statutoryLineHeight +
      bottomSafe,
  )
  const requestedFooterHeight = input.height - input.requestedFooterTop
  const maxFooterHeight = input.height - 240
  const footerHeight = Math.min(maxFooterHeight, Math.max(requestedFooterHeight, requiredFooterHeight))
  const footerTop = input.height - footerHeight

  const pillY = footerTop + pillTopOffset
  const priceY = footerTop + priceRelY
  const specsY = footerTop + specsRelY
  const addressStartY = footerTop + addressStartRelY
  const stagedY = footerTop + stagedRelY
  const statutoryStartY = input.height - bottomSafe - Math.max(0, statutoryLines.length - 1) * statutoryLineHeight
  const dividerY = Math.max(
    footerTop + contentBottomRelY + minDividerGap,
    statutoryStartY - statutoryBelowDivider,
  )

  return {
    footerTop,
    footerHeight,
    pillY,
    pillHeight,
    priceY,
    specsY,
    addressLines,
    addressStartY,
    addressLineHeight,
    stagedY,
    dividerY,
    statutoryLines,
    statutoryStartY,
    statutoryLineHeight,
    statutoryFontSize,
  }
}

export type CardOverlayInput = {
  width: number
  height: number
  footerTop: number
  format: ListingCardFormat
  mode: ListingFlyerMode
  listingType: 'RENT' | 'SALE'
  propertyTypeLabel?: string | null
  priceText: string
  specsLine: string
  publicAddress: string
  title: string
  statutoryLine: string
  anyDisplayedStaged: boolean
  hasPhotos: boolean
}

/// Builds the strictly XML-escaped SVG overlay for the obsidian footer bar and pills.
export function buildListingCardOverlaySvg(input: CardOverlayInput): string {
  const { width, height, format, mode, anyDisplayedStaged, hasPhotos } = input
  const isStory = format === 'story'
  const isNeutral = mode === 'neutral'
  const padX = 56
  const pillText = input.listingType === 'SALE' ? 'FOR SALE' : 'FOR RENT'
  const pillWidth = 172

  const layout = computeCardLayout({
    height,
    requestedFooterTop: input.footerTop,
    format,
    publicAddress: input.publicAddress,
    statutoryLine: input.statutoryLine,
    anyDisplayedStaged,
  })
  const {
    footerTop,
    footerHeight,
    pillY,
    pillHeight,
    priceY,
    specsY,
    addressLines,
    addressStartY,
    addressLineHeight,
    stagedY,
    dividerY,
    statutoryLines,
    statutoryStartY,
    statutoryLineHeight,
    statutoryFontSize,
  } = layout

  const propertyTypeClean = input.propertyTypeLabel?.trim() || ''
  const combinedSpecs = propertyTypeClean && !input.specsLine.toLowerCase().includes(propertyTypeClean.toLowerCase())
    ? [propertyTypeClean, input.specsLine].filter(Boolean).join('  |  ')
    : (input.specsLine || propertyTypeClean || input.title)

  const emptyHeroPlaceholder = !hasPhotos
    ? `
      <rect x="48" y="48" width="${width - 96}" height="${footerTop - 96}" rx="18" fill="${SURFACE_DARK}" stroke="${HAIRLINE_DARK}" stroke-width="2"/>
      <text x="${Math.round(width / 2)}" y="${Math.round(footerTop / 2)}" font-family="${FONT_STACK}" font-size="30" font-weight="600" fill="${MUTED}" text-anchor="middle">${escapeSvgText(truncateText(input.title, 42))}</text>
      <text x="${Math.round(width / 2)}" y="${Math.round(footerTop / 2) + 42}" font-family="${FONT_STACK}" font-size="22" fill="${MUTED}" text-anchor="middle">Photos available on enquiry</text>
    `
    : ''

  const stagedPill = anyDisplayedStaged
    ? `
      <rect x="${padX + pillWidth + 16}" y="${pillY}" width="246" height="${pillHeight}" rx="22" fill="#27272A" stroke="${STAGED_AMBER}" stroke-width="1.5"/>
      <text x="${padX + pillWidth + 16 + 123}" y="${pillY + (isStory ? 29 : 28)}" font-family="${FONT_STACK}" font-size="18" font-weight="700" fill="${STAGED_AMBER}" text-anchor="middle" letter-spacing="1">VIRTUALLY STAGED</text>
    `
    : ''

  const brandMark = !isNeutral
    ? `<text x="${width - padX}" y="${pillY + (isStory ? 29 : 28)}" font-family="${FONT_STACK}" font-size="22" font-weight="700" fill="${ACCENT_PINK}" text-anchor="end">Kivilo</text>`
    : ''

  const stagedNoteSvg = anyDisplayedStaged
    ? `<text x="${padX}" y="${stagedY}" font-family="${FONT_STACK}" font-size="${isStory ? 20 : 18}" font-weight="600" fill="${STAGED_AMBER}">${escapeSvgText(VIRTUAL_STAGING_DISCLOSURE)}</text>`
    : ''

  const addressSvg = addressLines
    .map(
      (line, idx) =>
        `<text x="${padX}" y="${addressStartY + idx * addressLineHeight}" font-family="${FONT_STACK}" font-size="${isStory ? 25 : 22}" font-weight="500" fill="${SILVER}">${escapeSvgText(line)}</text>`,
    )
    .join('\n')

  const statutorySvg = statutoryLines
    .map(
      (line, idx) =>
        `<text x="${padX}" y="${statutoryStartY + idx * statutoryLineHeight}" font-family="${FONT_STACK}" font-size="${statutoryFontSize}" font-weight="500" fill="${MUTED}">${escapeSvgText(line)}</text>`,
    )
    .join('\n')

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  ${emptyHeroPlaceholder}
  <rect x="0" y="${footerTop}" width="${width}" height="${footerHeight}" fill="${OBSIDIAN_BG}"/>
  <line x1="0" y1="${footerTop}" x2="${width}" y2="${footerTop}" stroke="${HAIRLINE_DARK}" stroke-width="2"/>
  <rect x="${padX}" y="${pillY}" width="${pillWidth}" height="${pillHeight}" rx="22" fill="${ACCENT_PINK}"/>
  <text x="${padX + Math.round(pillWidth / 2)}" y="${pillY + (isStory ? 29 : 28)}" font-family="${FONT_STACK}" font-size="20" font-weight="700" fill="${WHITE}" text-anchor="middle" letter-spacing="1.2">${escapeSvgText(pillText)}</text>
  ${stagedPill}
  ${brandMark}
  <text x="${padX}" y="${priceY}" font-family="${FONT_STACK}" font-size="${isStory ? 62 : 54}" font-weight="700" fill="${WHITE}">${escapeSvgText(truncateText(input.priceText, 24))}</text>
  <text x="${padX}" y="${specsY}" font-family="${FONT_STACK}" font-size="${isStory ? 26 : 24}" font-weight="600" fill="${WHITE}">${escapeSvgText(truncateText(combinedSpecs, 62))}</text>
  ${addressSvg}
  ${stagedNoteSvg}
  <line x1="${padX}" y1="${dividerY}" x2="${width - padX}" y2="${dividerY}" stroke="${HAIRLINE_DARK}" stroke-width="1.5"/>
  ${statutorySvg}
</svg>`
}

async function cropCover(bytes: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(bytes)
    .rotate()
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 92 })
    .toBuffer()
}

/// Renders a crisp 1080x1350 (4:5 Bento) or 1080x1920 (9:16 Story) JPEG card using sharp.
export async function renderListingCardJpeg(
  data: ListingFlyerData,
  options: RenderCardOptions,
): Promise<Buffer> {
  const format = options.format
  const mode: ListingFlyerMode = options.mode === 'neutral' ? 'neutral' : 'branded'
  const width = 1080
  const height = format === 'story' ? 1920 : 1350
  const baseFooterTop = format === 'story' ? 1310 : 920

  // Resolve up to 3 photos (1 hero + up to 2 supporting bento tiles).
  const candidatePhotos = data.photos.slice(0, 3)
  const loadedPhotos: Array<{ buffer: Buffer; isVirtuallyStaged: boolean }> = []

  const buffers = await Promise.all(
    candidatePhotos.map((photo) =>
      resolvePhotoBuffer(photo, {
        fetchFn: options.fetchFn,
        maxBytes: options.maxImageBytes,
        timeoutMs: options.imageTimeoutMs,
      }),
    ),
  )

  for (let i = 0; i < candidatePhotos.length; i++) {
    const buf = buffers[i]
    if (!buf) continue
    loadedPhotos.push({
      buffer: buf,
      isVirtuallyStaged: candidatePhotos[i].isVirtuallyStaged || candidatePhotos[i].variant === 'STAGED',
    })
  }

  const publicAddress = formatPublicListingAddress(data)
  const statutoryLine = formatStatutoryAttributionLine(data)
  const anyDisplayedStaged = hasStagedPhoto(loadedPhotos)
  const layout = computeCardLayout({
    height,
    requestedFooterTop: baseFooterTop,
    format,
    publicAddress,
    statutoryLine,
    anyDisplayedStaged,
  })
  const footerTop = layout.footerTop

  const composites: OverlayOptions[] = []
  const gutter = 10

  if (loadedPhotos.length >= 3) {
    const heroHeight = Math.round(footerTop * (format === 'story' ? 0.68 : 0.67))
    const subHeight = footerTop - heroHeight - gutter
    const subWidth = Math.floor((width - gutter) / 2)

    const [heroTile, leftTile, rightTile] = await Promise.all([
      cropCover(loadedPhotos[0].buffer, width, heroHeight),
      cropCover(loadedPhotos[1].buffer, subWidth, subHeight),
      cropCover(loadedPhotos[2].buffer, width - subWidth - gutter, subHeight),
    ])

    composites.push(
      { input: heroTile, top: 0, left: 0 },
      { input: leftTile, top: heroHeight + gutter, left: 0 },
      { input: rightTile, top: heroHeight + gutter, left: subWidth + gutter },
    )
  } else if (loadedPhotos.length === 2) {
    const heroHeight = Math.round(footerTop * 0.64)
    const secondHeight = footerTop - heroHeight - gutter
    const [heroTile, secondTile] = await Promise.all([
      cropCover(loadedPhotos[0].buffer, width, heroHeight),
      cropCover(loadedPhotos[1].buffer, width, secondHeight),
    ])
    composites.push(
      { input: heroTile, top: 0, left: 0 },
      { input: secondTile, top: heroHeight + gutter, left: 0 },
    )
  } else if (loadedPhotos.length === 1) {
    const heroTile = await cropCover(loadedPhotos[0].buffer, width, footerTop)
    composites.push({ input: heroTile, top: 0, left: 0 })
  }

  const overlaySvg = buildListingCardOverlaySvg({
    width,
    height,
    footerTop,
    format,
    mode,
    listingType: data.listingType,
    propertyTypeLabel: data.propertyTypeLabel ?? null,
    priceText: formatListingPrice(data),
    specsLine: formatListingSpecs(data).join('  |  '),
    publicAddress,
    title: resolvePublicListingTitle(data),
    statutoryLine,
    anyDisplayedStaged,
    hasPhotos: loadedPhotos.length > 0,
  })

  composites.push({ input: Buffer.from(overlaySvg), top: 0, left: 0 })

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: OBSIDIAN_BG,
    },
  })
    .composite(composites)
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer()
}
