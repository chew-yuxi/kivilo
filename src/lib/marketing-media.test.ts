import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import {
  buildVirtualStagingPrompt,
  enhancePhotoBuffer,
  expectedMarketingPath,
  MARKETING_STAGING_STYLES,
  marketingMagicMatches,
  marketingPosterPath,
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
      expect(prompt).toContain('STRICT ARCHITECTURAL PRESERVATION RULES')
      expect(prompt).toContain('air-conditioning units')
      expect(prompt).toContain('Do not add watermarks')
    }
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
