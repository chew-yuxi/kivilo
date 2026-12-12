import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildVirtualStagingPrompt,
  enhancePhotoBuffer,
  expectedMarketingPath,
  isRoomLabelMismatch,
  isUnlimitedStagingEmail,
  MARKETING_STAGING_STYLES,
  marketingMagicMatches,
  marketingPosterPath,
  normalizeDetectedRoomLabel,
  parseArchitectureCheck,
  parseRoomClassification,
  pickGeminiAspectRatio,
  resolveMarketingBranding,
} from '@/lib/marketing-media'
import { annotationInputSchema } from '@/lib/annotations'

async function makeSolidJpeg(width: number, height: number, rgb: { r: number; g: number; b: number }) {
  const buf = await sharp({
    create: { width, height, channels: 3, background: rgb },
  })
    .jpeg({ quality: 90 })
    .toBuffer()
  return new Uint8Array(buf)
}

describe('marketing-media helpers', () => {
  it('validates JPEG, PNG and WebP magic bytes and rejects spoofed content', async () => {
    const jpeg = await makeSolidJpeg(32, 32, { r: 80, g: 80, b: 80 })
    const png = new Uint8Array(
      await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } } })
        .png()
        .toBuffer(),
    )
    const webp = new Uint8Array(
      await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } } })
        .webp()
        .toBuffer(),
    )

    expect(marketingMagicMatches(jpeg, 'image/jpeg')).toBe(true)
    expect(marketingMagicMatches(jpeg, 'image/png')).toBe(false)
    expect(marketingMagicMatches(png, 'image/png')).toBe(true)
    expect(marketingMagicMatches(png, 'image/jpeg')).toBe(false)
    expect(marketingMagicMatches(webp, 'image/webp')).toBe(true)
    expect(marketingMagicMatches(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'image/jpeg')).toBe(false)
  })

  it('builds deterministic property-scoped storage paths', () => {
    expect(expectedMarketingPath('prop1', 'asset123456789', 'image/jpeg')).toBe('marketing/prop1/asset123456789.jpg')
    expect(expectedMarketingPath('prop1', 'asset123456789', 'image/png')).toBe('marketing/prop1/asset123456789.png')
    expect(marketingPosterPath('prop1', 'asset123456789')).toBe('marketing/prop1/asset123456789.poster.webp')
  })

  it('enhances underexposed room lighting deterministically with sharp', async () => {
    const darkRoom = await makeSolidJpeg(400, 300, { r: 60, g: 58, b: 55 })
    const beforeStats = await sharp(darkRoom).stats()
    const beforeMean = beforeStats.channels[0].mean

    const result = await enhancePhotoBuffer(darkRoom)
    expect(result.mimeType).toBe('image/jpeg')
    expect(result.width).toBe(400)
    expect(result.height).toBe(300)
    expect(marketingMagicMatches(result.bytes, 'image/jpeg')).toBe(true)

    const afterStats = await sharp(result.bytes).stats()
    expect(afterStats.channels[0].mean).toBeGreaterThan(beforeMean)
  })

  it('generates structure-preserving prompts for every staging style', () => {
    for (const style of MARKETING_STAGING_STYLES) {
      const prompt = buildVirtualStagingPrompt(style, 'Living room')
      expect(prompt).toContain('Living room')
      expect(prompt).toContain('CRITICAL GEOMETRY, DIMENSION & SCALE LOCK')
      expect(prompt).toContain('ROOM FUNCTION FIDELITY')
      expect(prompt).toContain('WINDOWS, GLASS DOORS, CURTAINS & DAYLIGHT OPENINGS LOCK (ZERO EXCEPTIONS)')
      expect(prompt).toContain('sheer/day curtains')
      expect(prompt).toContain('SOLID WALL LOCK (NEVER INVENT WINDOWS)')
      expect(prompt).toContain('NEVER place artwork, mirrors, TVs, paneling, or shelving over a window')
      expect(prompt).toContain('TRUE REAL-WORLD SCALE & CLEARANCE (NO MISREPRESENTATION)')
      expect(prompt).toContain('NEVER shrink or miniaturize furniture')
      expect(prompt).toContain('NEVER add a foot-of-bed bench')
      expect(prompt).toContain('LESS IS MORE, STYLE EXISTING FURNITURE FIRST')
      expect(prompt).toContain('air-conditioning units')
      expect(prompt).toContain('Do not add watermarks')
    }
    for (const style of ['MODERN_CONDO', 'JAPANDI', 'LUXURY_GCB', 'MINIMALIST'] as const) {
      expect(buildVirtualStagingPrompt(style, 'Bedroom')).toMatch(/true-to-scale|true real-world scale/i)
    }
    const luxuryPrompt = buildVirtualStagingPrompt('LUXURY_GCB', 'Auto')
    expect(luxuryPrompt).not.toContain('(agent label:')
    expect(luxuryPrompt).not.toContain('tasteful framed art')

    const retryPrompt = buildVirtualStagingPrompt(
      'LUXURY_GCB',
      'Living room',
      'The sheer-curtained window behind the sofa was replaced with a solid wall.',
    )
    expect(retryPrompt).toContain('CORRECTION REQUIRED (PREVIOUS RENDER REJECTED)')
    expect(retryPrompt).toContain('The sheer-curtained window behind the sofa was replaced with a solid wall.')
  })

  it('parses architectural verification JSON and fails open only on unreadable responses', () => {
    expect(
      parseArchitectureCheck(
        JSON.stringify({
          windowsPreserved: true,
          openingsPreserved: true,
          violation: null,
        }),
      ),
    ).toEqual({
      windowsPreserved: true,
      openingsPreserved: true,
      violation: null,
    })

    expect(
      parseArchitectureCheck(
        '```json\n{"windowsPreserved": false, "openingsPreserved": true, "violation": "The window was walled over."}\n```',
      ),
    ).toEqual({
      windowsPreserved: false,
      openingsPreserved: true,
      violation: 'The window was walled over.',
    })

    const openingFail = parseArchitectureCheck(
      JSON.stringify({
        windowsPreserved: true,
        openingsPreserved: false,
        violation: '   ',
      }),
    )
    expect(openingFail.windowsPreserved).toBe(true)
    expect(openingFail.openingsPreserved).toBe(false)
    expect(openingFail.violation).toBeTruthy()

    const addedFlagFail = parseArchitectureCheck(
      JSON.stringify({
        originalWindowCount: 1,
        stagedWindowCount: 2,
        windowsPreserved: true,
        noAddedWindows: false,
        openingsPreserved: true,
        violation: 'A new grilled window was invented on the right solid wall.',
      }),
    )
    expect(addedFlagFail).toEqual({
      windowsPreserved: false,
      openingsPreserved: true,
      violation: 'A new grilled window was invented on the right solid wall.',
    })

    const countMismatchFail = parseArchitectureCheck(
      JSON.stringify({
        originalWindowCount: 1,
        stagedWindowCount: 2,
        windowsPreserved: true,
        noAddedWindows: true,
        openingsPreserved: true,
        violation: null,
      }),
    )
    expect(countMismatchFail.windowsPreserved).toBe(false)
    expect(countMismatchFail.violation).toContain('original had 1, staged has 2')

    expect(parseArchitectureCheck('not json')).toEqual({
      windowsPreserved: true,
      openingsPreserved: true,
      violation: null,
    })
    expect(parseArchitectureCheck(null)).toEqual({
      windowsPreserved: true,
      openingsPreserved: true,
      violation: null,
    })
  })

  it('normalizes detected room labels cleanly and falls back to Room when ambiguous', () => {
    expect(normalizeDetectedRoomLabel('Master bedroom.')).toBe('Master bedroom')
    expect(normalizeDetectedRoomLabel('Bedroom')).toBe('Bedroom')
    expect(normalizeDetectedRoomLabel('  "Living room!" ')).toBe('Living room')
    expect(normalizeDetectedRoomLabel('unknown hallway')).toBe('Room')
    expect(normalizeDetectedRoomLabel('')).toBe('Room')
    expect(normalizeDetectedRoomLabel(null)).toBe('Room')
  })

  it('parses structured room classification JSON and falls back honestly on low confidence', () => {
    expect(
      parseRoomClassification(
        JSON.stringify({
          label: 'Master bedroom',
          confidence: 'high',
          alternatives: ['Master bedroom', 'Bedroom'],
        }),
      ),
    ).toEqual({
      label: 'Master bedroom',
      suggestedLabel: 'Master bedroom',
      confidence: 'high',
      alternatives: ['Master bedroom', 'Bedroom', 'Living room'],
    })

    expect(
      parseRoomClassification(
        '```json\n{"label":"Living room","confidence":"low","alternatives":["Bedroom","Study"]}\n```',
      ),
    ).toEqual({
      label: 'Room',
      suggestedLabel: 'Living room',
      confidence: 'low',
      alternatives: ['Living room', 'Bedroom', 'Study'],
    })

    expect(parseRoomClassification('Master bedroom.')).toEqual({
      label: 'Master bedroom',
      suggestedLabel: 'Master bedroom',
      confidence: 'high',
      alternatives: ['Master bedroom', 'Bedroom', 'Living room'],
    })

    expect(parseRoomClassification('completely unclear')).toEqual({
      label: 'Room',
      suggestedLabel: 'Room',
      confidence: 'low',
      alternatives: ['Bedroom', 'Living room', 'Study'],
    })
  })

  it('flags mismatched room families only on high confidence and ignores Room or custom names', () => {
    const highMaster = parseRoomClassification(
      JSON.stringify({ label: 'Master bedroom', confidence: 'high', alternatives: [] }),
    )
    const lowBedroom = parseRoomClassification(
      JSON.stringify({ label: 'Bedroom', confidence: 'low', alternatives: ['Bedroom', 'Study'] }),
    )

    expect(isRoomLabelMismatch('Living room', highMaster)).toBe(true)
    expect(isRoomLabelMismatch('Bedroom', highMaster)).toBe(false)
    expect(isRoomLabelMismatch('Room', highMaster)).toBe(false)
    expect(isRoomLabelMismatch('Auto', highMaster)).toBe(false)
    expect(isRoomLabelMismatch('Junior master', highMaster)).toBe(false)
    expect(isRoomLabelMismatch('Living room', lowBedroom)).toBe(false)
  })

  it('matches custom room label tokens and substrings against detected room families', () => {
    const highLiving = parseRoomClassification(
      JSON.stringify({ label: 'Living room', confidence: 'high', alternatives: [] }),
    )
    const highBedroom = parseRoomClassification(
      JSON.stringify({ label: 'Bedroom', confidence: 'high', alternatives: [] }),
    )
    const highBathroom = parseRoomClassification(
      JSON.stringify({ label: 'Bathroom', confidence: 'high', alternatives: [] }),
    )

    expect(isRoomLabelMismatch('Master suite', highBedroom)).toBe(false)
    expect(isRoomLabelMismatch('Master suite', highLiving)).toBe(true)
    expect(isRoomLabelMismatch('Bed 2', highLiving)).toBe(true)
    expect(isRoomLabelMismatch('Main hall', highLiving)).toBe(false)
    expect(isRoomLabelMismatch('Lounge area', highBedroom)).toBe(true)
    expect(isRoomLabelMismatch('Service yard', highLiving)).toBe(true)
    expect(isRoomLabelMismatch('Powder room', highBathroom)).toBe(false)
    expect(isRoomLabelMismatch('Powder room', highBedroom)).toBe(true)
    expect(isRoomLabelMismatch('En-suite', highBathroom)).toBe(false)
    expect(isRoomLabelMismatch('Home office', highLiving)).toBe(true)
  })

  it('combines agency branding with responsible agent registration and contact', () => {
    const logoUrls = new Map([
      ['agency-branding/a1/logo', 'https://cdn.test/team-logo.png'],
      ['branding/u1/logo', 'https://cdn.test/personal-logo.png'],
    ])
    const agentBranding = {
      agencyName: 'Personal Realty',
      agencyLicence: 'L-PERSONAL',
      ceaRegistration: 'R012345A',
      phone: '+65 9111 2222',
      logoPath: 'branding/u1/logo',
    }

    expect(
      resolveMarketingBranding({
        agency: {
          name: 'Harbour Team',
          branding: { agencyLicence: 'L-TEAM', phone: '+65 6000 0000', logoPath: 'agency-branding/a1/logo' },
        },
        agentBranding,
        logoUrls,
      }),
    ).toEqual({
      agencyName: 'Harbour Team',
      agencyLicence: 'L-TEAM',
      ceaRegistration: 'R012345A',
      phone: '+65 9111 2222',
      logoUrl: 'https://cdn.test/team-logo.png',
    })

    expect(
      resolveMarketingBranding({
        agency: {
          name: 'Harbour Team',
          branding: { agencyLicence: 'L-TEAM', phone: '+65 6000 0000', logoPath: 'agency-branding/a1/logo' },
        },
        agentBranding: null,
        logoUrls,
      }),
    ).toEqual({
      agencyName: 'Harbour Team',
      agencyLicence: 'L-TEAM',
      ceaRegistration: null,
      phone: '+65 6000 0000',
      logoUrl: 'https://cdn.test/team-logo.png',
    })

    expect(
      resolveMarketingBranding({
        agency: null,
        agentBranding,
        logoUrls,
      }),
    ).toEqual({
      agencyName: 'Personal Realty',
      agencyLicence: 'L-PERSONAL',
      ceaRegistration: 'R012345A',
      phone: '+65 9111 2222',
      logoUrl: 'https://cdn.test/personal-logo.png',
    })
  })

  it('picks closest supported Gemini aspect ratio to prevent cropping or room shrinkage', () => {
    expect(pickGeminiAspectRatio(1500, 2000)).toBe('3:4')
    expect(pickGeminiAspectRatio(2000, 1500)).toBe('4:3')
    expect(pickGeminiAspectRatio(1920, 1080)).toBe('16:9')
    expect(pickGeminiAspectRatio(1080, 1080)).toBe('1:1')
  })

  it('matches STAGING_UNLIMITED_EMAILS and ADMIN_EMAILS case-insensitively', () => {
    vi.stubEnv('STAGING_UNLIMITED_EMAILS', ' PartnerA@example.com , partnerb@example.com ')
    vi.stubEnv('ADMIN_EMAILS', 'boss@example.com')
    expect(isUnlimitedStagingEmail('partnera@example.com')).toBe(true)
    expect(isUnlimitedStagingEmail('PARTNERB@example.com')).toBe(true)
    expect(isUnlimitedStagingEmail('boss@example.com')).toBe(true)
    expect(isUnlimitedStagingEmail('agent@example.com')).toBe(false)
    expect(isUnlimitedStagingEmail(null)).toBe(false)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('accepts backwards-compatible caliper measurement marks in annotations schema', () => {
    const parsed = annotationInputSchema.parse({
      w: 1200,
      h: 900,
      marks: [
        {
          shape: 'freehand',
          points: [
            { x: 0.2, y: 0.4 },
            { x: 0.5, y: 0.42 },
          ],
          measureLabel: '4.2 cm',
          note: '4.2 cm',
        },
      ],
    })
    expect(parsed.marks[0]).toMatchObject({
      shape: 'freehand',
      measureLabel: '4.2 cm',
      note: '4.2 cm',
    })
  })
})
