import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import {
  buildListingCardOverlaySvg,
  escapeSvgText,
  renderListingCardJpeg,
} from '@/lib/listing-bento-card'
import {
  formatStatutoryAttributionLine,
  VIRTUAL_STAGING_DISCLOSURE,
  type ListingFlyerData,
} from '@/lib/listing-flyer-pdf'

async function makeRoomPhoto(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: { width: 640, height: 480, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 85 })
    .toBuffer()
}

function makeFlyerData(overrides: Partial<ListingFlyerData> = {}): ListingFlyerData {
  return {
    propertyId: 'prop_bento',
    listingId: 'list_bento',
    slug: 'orchard-residences-1234',
    title: 'Designer 2-Bedroom Orchard Residence',
    country: 'SG',
    listingType: 'RENT',
    askingPrice: 5400,
    line1: '238 Orchard Boulevard',
    unit: '#19-02',
    postalCode: '237973',
    floorLevel: 'HIGH_FLOOR',
    hideUnitNumber: true,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 980,
    furnishing: 'FULLY_FURNISHED',
    availableFrom: '2027-02-01',
    description: 'Move-in ready apartment near Orchard MRT.',
    agentName: 'Daniel Lim',
    agentCea: 'R054321B',
    whatsappNumber: '+65 9876 5432',
    agencyName: 'Skyline Estates Pte Ltd',
    agencyLicence: 'L3008888A',
    agencyPhone: '+65 6222 1111',
    publicUrl: 'https://my.kivilo.app/l/orchard-residences-1234',
    cobrokeUrl: 'https://my.kivilo.app/l/cb/token-xyz',
    photos: [],
    floorPlan: null,
    ...overrides,
  }
}

describe('listing-bento-card SVG security and copy rules', () => {
  it('strictly escapes XML characters and removes forbidden punctuation', () => {
    const escaped = escapeSvgText(`<script>alert("xss" & '1')</script> \u2014 \u2013 \u00b7 \u002d\u002d`)
    expect(escaped).not.toContain('<script>')
    expect(escaped).toContain('&lt;script&gt;')
    expect(escaped).toContain('&amp;')
    expect(escaped).toContain('&quot;xss&quot;')
    expect(escaped).toContain('&apos;1&apos;')
    expect(escaped).not.toMatch(/[\u2014\u2013\u00b7]|-{2}/)
  })

  it('includes dark obsidian footer, pink pill, staged disclosure, statutory line, and omits Kivilo on neutral mode', () => {
    const brandedSvg = buildListingCardOverlaySvg({
      width: 1080,
      height: 1350,
      footerTop: 920,
      format: 'bento',
      mode: 'branded',
      listingType: 'RENT',
      priceText: 'S$5,400/mo',
      specsLine: '2 Bed  |  2 Bath  |  980 sqft  |  Fully furnished',
      publicAddress: '238 Orchard Boulevard, High Floor, Singapore 237973',
      title: 'Designer 2-Bedroom Orchard Residence',
      statutoryLine: 'Daniel Lim | CEA R054321B | +65 9876 5432 | Skyline Estates Pte Ltd | Lic L3008888A',
      anyDisplayedStaged: true,
      hasPhotos: true,
    })

    expect(brandedSvg).toContain('#111114')
    expect(brandedSvg).toContain('#DB2777')
    expect(brandedSvg).toContain('FOR RENT')
    expect(brandedSvg).toContain(VIRTUAL_STAGING_DISCLOSURE)
    expect(brandedSvg).toContain('CEA R054321B')
    expect(brandedSvg).toContain('Kivilo')
    expect(brandedSvg).not.toMatch(/[\u2014\u2013\u00b7]|-{2}/)

    const neutralSvg = buildListingCardOverlaySvg({
      width: 1080,
      height: 1920,
      footerTop: 1310,
      format: 'story',
      mode: 'neutral',
      listingType: 'SALE',
      propertyTypeLabel: 'Condominium',
      priceText: 'RM 1,280,000',
      specsLine: '3 Bed  |  2 Bath  |  1,350 sqft',
      publicAddress: 'Jalan Ampang, High Floor, 50450 Malaysia',
      title: 'Ampang Residence',
      statutoryLine: formatStatutoryAttributionLine(
        makeFlyerData({
          country: 'MY',
          agentName: 'Aina Yusof',
          agentCea: 'PEA12345',
          whatsappNumber: '+60 12 345 6789',
          agencyName: 'Klang Valley Premier International Real Estate Agency Sdn Bhd',
          agencyLicence: 'E(1)0099',
          agencyPhone: '+60 3 2111 0000',
        }),
      ),
      anyDisplayedStaged: false,
      hasPhotos: true,
    })

    expect(neutralSvg).toContain('FOR SALE')
    expect(neutralSvg).toContain('Condominium')
    expect(neutralSvg).toContain('PEA12345')
    expect(neutralSvg).not.toContain('REN PEA12345')
    // Neutral co-broke mode keeps registered salesperson mobile and MY firm office phone
    // inside the quiet statutory attribution footer while omitting Kivilo promo branding.
    expect(neutralSvg).toContain('+60 12 345 6789')
    expect(neutralSvg).toContain('Firm E(1)0099')
    expect(neutralSvg).toContain('Office +60 3 2111 0000')
    expect(neutralSvg).not.toContain('Kivilo')
    expect(neutralSvg).not.toContain(VIRTUAL_STAGING_DISCLOSURE)
  })

  it('never truncates statutory particulars even for a 49-char salesperson name and 62-char Malaysian agency name on Bento and Story', async () => {
    const agentName49 = 'Muhammad Amirul Hakim Bin Abdullah Al-Mansoor Ali'
    const agencyName62 = 'Kuala Lumpur Premier International Real Estate Agency Sdn. Bhd'
    expect(agentName49).toHaveLength(49)
    expect(agencyName62).toHaveLength(62)

    const longMyData = makeFlyerData({
      country: 'MY',
      listingType: 'SALE',
      propertyTypeLabel: 'Landed Home',
      askingPrice: 2450000,
      line1: 'Jalan Bukit Damansara',
      postalCode: '50490',
      agentName: agentName49,
      agentCea: 'REN12345',
      whatsappNumber: '+60 12 345 6789',
      agencyName: agencyName62,
      agencyLicence: 'VE(1)0199',
      agencyPhone: '+60 3 2111 8888',
      agencyAddress: 'Level 18, Menara KL, Jalan Sultan Ismail, 50250 Kuala Lumpur',
    })

    const longMyLine = formatStatutoryAttributionLine(longMyData)
    expect(longMyLine).not.toContain('REN REN12345')

    for (const format of ['bento', 'story'] as const) {
      const height = format === 'story' ? 1920 : 1350
      const baseFooterTop = format === 'story' ? 1310 : 920
      const svg = buildListingCardOverlaySvg({
        width: 1080,
        height,
        footerTop: baseFooterTop,
        format,
        mode: 'branded',
        listingType: 'SALE',
        propertyTypeLabel: 'Landed Home',
        priceText: 'RM 2,450,000',
        specsLine: '4 Bed  |  4 Bath  |  3,200 sqft',
        publicAddress: 'Jalan Bukit Damansara, High Floor, 50490 Malaysia',
        title: 'Damansara Heights Bungalow',
        statutoryLine: longMyLine,
        anyDisplayedStaged: true,
        hasPhotos: true,
      })

      expect(svg).toContain('Landed Home')
      expect(svg).toContain(agentName49)
      expect(svg).toContain('REN12345')
      expect(svg).toContain('+60 12 345 6789')
      expect(svg).toContain(agencyName62)
      expect(svg).toContain('Firm VE(1)0199')
      expect(svg).toContain('Office +60 3 2111 8888')
      expect(svg).toContain('Level 18, Menara KL, Jalan Sultan Ismail, 50250 Kuala Lumpur')
      expect(svg).not.toContain('...')
      expect(svg).not.toMatch(/[\u2014\u2013\u00b7]|-{2}/)

      // Verify obsidian footer fits all statutory lines cleanly with zero overlap and zero bottom clipping.
      const footerMatch = svg.match(/<rect x="0" y="(\d+)" width="1080" height="(\d+)" fill="#111114"\/>/)
      expect(footerMatch).not.toBeNull()
      const renderedFooterTop = Number(footerMatch![1])
      expect(renderedFooterTop).toBeLessThanOrEqual(baseFooterTop)

      const stagedMatch = svg.match(/<text x="56" y="(\d+)"[^>]*>Virtually staged\./)
      const dividerMatch = svg.match(/<line x1="56" y1="(\d+)" x2="1024" y2="\d+" stroke="#2B2B31"/)
      expect(stagedMatch).not.toBeNull()
      expect(dividerMatch).not.toBeNull()
      expect(Number(dividerMatch![1])).toBeGreaterThan(Number(stagedMatch![1]))

      // Confirm dynamic obsidian footer expansion triggers when statutory text requires extra rows.
      const expandedSvg = buildListingCardOverlaySvg({
        width: 1080,
        height,
        footerTop: baseFooterTop,
        format,
        mode: 'branded',
        listingType: 'SALE',
        propertyTypeLabel: 'Landed Home',
        priceText: 'RM 2,450,000',
        specsLine: '4 Bed  |  4 Bath  |  3,200 sqft',
        publicAddress: 'Jalan Bukit Damansara, High Floor, 50490 Malaysia',
        title: 'Damansara Heights Bungalow',
        statutoryLine: `${longMyLine} | Suite 18-02, East Wing, Menara Sentral Vista, Jalan Stesen Sentral 5, Brickfields, 50470 Kuala Lumpur, Wilayah Persekutuan Malaysia`,
        anyDisplayedStaged: true,
        hasPhotos: true,
      })
      const expandedFooterMatch = expandedSvg.match(
        /<rect x="0" y="(\d+)" width="1080" height="(\d+)" fill="#111114"\/>/,
      )
      expect(expandedFooterMatch).not.toBeNull()
      expect(Number(expandedFooterMatch![1])).toBeLessThan(baseFooterTop)
      expect(expandedSvg).toContain('Wilayah Persekutuan Malaysia')
      expect(expandedSvg).not.toContain('...')

      // Confirm full JPEG renders cleanly at exact 1080x1350 / 1080x1920 dimensions.
      const jpeg = await renderListingCardJpeg(longMyData, { format, mode: 'neutral' })
      const meta = await sharp(jpeg).metadata()
      expect(meta.width).toBe(1080)
      expect(meta.height).toBe(height)
    }
  })
})

describe('renderListingCardJpeg', () => {
  it('renders a valid non-blank 1080x1350 Bento JPEG with 3 photos and XML-unsafe text safely escaped', async () => {
    const [p1, p2, p3] = await Promise.all([
      makeRoomPhoto(55, 110, 165),
      makeRoomPhoto(160, 120, 80),
      makeRoomPhoto(90, 145, 110),
    ])

    const data = makeFlyerData({
      title: 'Pool & Park View <Exclusive> "Suite"',
      line1: '10 <Marina> & Bay',
      photos: [
        { id: '1', roomLabel: 'Living', variant: 'STAGED', isVirtuallyStaged: true, buffer: p1 },
        { id: '2', roomLabel: 'Master', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: p2 },
        { id: '3', roomLabel: 'Kitchen', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: p3 },
      ],
    })

    const jpeg = await renderListingCardJpeg(data, { format: 'bento', mode: 'branded' })
    expect(jpeg[0]).toBe(0xff)
    expect(jpeg[1]).toBe(0xd8)
    expect(jpeg[2]).toBe(0xff)

    const meta = await sharp(jpeg).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1080)
    expect(meta.height).toBe(1350)

    const stats = await sharp(jpeg).stats()
    expect(stats.channels[0].stdev).toBeGreaterThan(15)
  })

  it('renders a valid non-blank 1080x1920 Story JPEG in neutral mode even with zero photos', async () => {
    const data = makeFlyerData({
      listingType: 'SALE',
      askingPrice: 2150000,
      photos: [],
    })

    const jpeg = await renderListingCardJpeg(data, { format: 'story', mode: 'neutral' })
    expect(jpeg[0]).toBe(0xff)
    expect(jpeg[1]).toBe(0xd8)

    const meta = await sharp(jpeg).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1080)
    expect(meta.height).toBe(1920)

    const stats = await sharp(jpeg).stats()
    expect(stats.channels.some((c) => c.stdev > 5)).toBe(true)
  })
})
