import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/lib/db'
import * as brandingLib from '@/lib/branding'
import * as floorPlansLib from '@/lib/floor-plans'
import * as storageLib from '@/lib/storage'
import {
  buildStatutoryAttributionFields,
  cleanFlyerDescription,
  downloadStorageBufferSafe,
  formatAgentRegistrationLabel,
  formatListingPrice,
  formatListingSpecs,
  formatPropertyTypeLabel,
  formatPublicListingAddress,
  formatStatutoryAttributionLine,
  ListingFlyerDocument,
  loadListingFlyerData,
  maskPrivateUnitNumbers,
  renderListingFlyerPdf,
  resolvePhotoBuffer,
  resolvePublicListingTitle,
  sanitizePublicLabel,
  VIRTUAL_STAGING_DISCLOSURE,
  type ListingFlyerData,
} from '@/lib/listing-flyer-pdf'

afterEach(() => {
  vi.restoreAllMocks()
})

async function makeSampleJpeg(r: number, g: number, b: number, width = 320, height = 240): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 80 })
    .toBuffer()
}

function sampleFlyerData(overrides: Partial<ListingFlyerData> = {}): ListingFlyerData {
  return {
    propertyId: 'prop_1',
    listingId: 'list_1',
    slug: 'marina-bay-residences-abc123',
    title: 'Bright 3-Bedroom Marina Bay View Residence',
    country: 'SG',
    listingType: 'RENT',
    askingPrice: 6800,
    line1: '2 Marina Boulevard',
    unit: '#28-05',
    postalCode: '018987',
    floorLevel: 'HIGH_FLOOR',
    hideUnitNumber: true,
    bedrooms: 3,
    bathrooms: 2,
    areaSqft: 1238,
    furnishing: 'FULLY_FURNISHED',
    availableFrom: '2027-01-15',
    description: 'Corner high-floor stack with unblocked bay views, modern open kitchen, and sheltered access to Marina Bay MRT.',
    agentName: 'Rachel Tan',
    agentCea: 'R012345A',
    whatsappNumber: '+65 9123 4567',
    agencyName: 'Harbour Realty Pte Ltd',
    agencyLicence: 'L3009999Z',
    agencyPhone: '+65 6123 4567',
    publicUrl: 'https://my.kivilo.app/l/marina-bay-residences-abc123',
    cobrokeUrl: 'https://my.kivilo.app/l/cb/opaque-token-123456',
    photos: [],
    floorPlan: null,
    ...overrides,
  }
}

describe('listing-flyer-pdf helpers', () => {
  it('masks unit number by default and formats SG/MY addresses cleanly', () => {
    const sgMasked = formatPublicListingAddress({
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
    })
    expect(sgMasked).toBe('2 Marina Boulevard, High Floor, Singapore 018987')
    expect(sgMasked).not.toContain('#28-05')

    const sgUnmasked = formatPublicListingAddress({
      line1: '2 Marina Boulevard',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: false,
    })
    expect(sgUnmasked).toBe('#28-05, 2 Marina Boulevard, Singapore 018987')

    const myMasked = formatPublicListingAddress({
      line1: 'Jalan Ampang',
      unit: 'A-12-3',
      postalCode: '50450',
      country: 'MY',
      floorLevel: 'MID_FLOOR',
      hideUnitNumber: true,
    })
    expect(myMasked).toBe('Jalan Ampang, Mid Floor, 50450 Malaysia')
    expect(myMasked).not.toContain('A-12-3')
  })

  it('formats SG and MY pricing, specs, and mandatory 5-field / 6-field statutory blocks without forbidden punctuation', () => {
    expect(formatListingPrice({ country: 'SG', listingType: 'RENT', askingPrice: 6800 })).toBe('S$6,800/mo')
    expect(formatListingPrice({ country: 'SG', listingType: 'SALE', askingPrice: 2450000 })).toBe('S$2,450,000')
    expect(formatListingPrice({ country: 'MY', listingType: 'RENT', askingPrice: 3500 })).toBe('RM 3,500/mo')
    expect(formatListingPrice({ country: 'SG', listingType: 'RENT', askingPrice: null })).toBe('Price on request')

    expect(
      formatListingSpecs({ bedrooms: 0, bathrooms: 1, areaSqft: 480, furnishing: 'PARTIALLY_FURNISHED' }),
    ).toEqual(['Studio', '1 Bath', '480 sqft', 'Partially furnished'])

    const sgFields = buildStatutoryAttributionFields(sampleFlyerData())
    expect(sgFields).toHaveLength(5)
    expect(sgFields.map((f) => f.label)).toEqual([
      'Salesperson',
      'CEA Reg No.',
      'Contact',
      'Estate Agent',
      'Licence No.',
    ])

    const myFields = buildStatutoryAttributionFields(
      sampleFlyerData({ country: 'MY', agentCea: 'REN 44556', agencyLicence: 'E(1)1234', agencyPhone: '+60 3 2111 8888' }),
    )
    expect(myFields).toHaveLength(6)
    expect(myFields.map((f) => f.label)).toEqual([
      'Negotiator',
      'REN / REA / PEA No.',
      'Contact',
      'Agency Firm',
      'Firm Reg No.',
      'Firm Phone',
    ])

    const line = formatStatutoryAttributionLine(sampleFlyerData())
    expect(line).toContain('Rachel Tan')
    expect(line).toContain('CEA R012345A')
    expect(line).toContain('Lic L3009999Z')
    expect(line).not.toMatch(/[\u2014\u2013\u00b7]|-{2}/)

    const cleaned = cleanFlyerDescription('Spacious unit \u2014 bright \u00b7 airy \u002d\u002d move-in ready')
    expect(cleaned).not.toMatch(/[\u2014\u2013\u00b7]|-{2}/)
    expect(VIRTUAL_STAGING_DISCLOSURE).toBe('Virtually staged. Furniture shown is illustrative.')
  })

  it('strips embedded SG and 3-segment MY unit numbers from line1, title, and description when hideUnitNumber is true', () => {
    expect(
      formatPublicListingAddress({
        line1: '18 Garden Lane #12-34',
        unit: '#12-34',
        postalCode: '123456',
        country: 'SG',
        floorLevel: 'MID_FLOOR',
        hideUnitNumber: true,
      }),
    ).toBe('18 Garden Lane, Mid Floor, Singapore 123456')

    expect(
      formatPublicListingAddress({
        line1: '2 Marina Boulevard, Unit #28-05',
        unit: '#28-05',
        postalCode: '018987',
        country: 'SG',
        floorLevel: 'HIGH_FLOOR',
        hideUnitNumber: true,
      }),
    ).toBe('2 Marina Boulevard, High Floor, Singapore 018987')

    expect(
      formatPublicListingAddress({
        line1: '10 Jalan Ampang B-28-05',
        unit: 'B-28-05',
        postalCode: '50450',
        country: 'MY',
        floorLevel: 'HIGH_FLOOR',
        hideUnitNumber: true,
      }),
    ).toBe('10 Jalan Ampang, High Floor, 50450 Malaysia')

    expect(
      formatPublicListingAddress({
        line1: '10 Jalan Ampang #A-12-3',
        unit: 'A-12-3',
        postalCode: '50450',
        country: 'MY',
        hideUnitNumber: true,
      }),
    ).toBe('10 Jalan Ampang, 50450 Malaysia')

    // Never falls back to unmasked title if masking empties it.
    const emptiedTitle = resolvePublicListingTitle({
      title: 'Unit #28-05',
      line1: '2 Marina Boulevard #28-05',
      unit: '#28-05',
      postalCode: '018987',
      country: 'SG',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      propertyTypeLabel: 'Condominium',
    })
    expect(emptiedTitle).toBe('2 Marina Boulevard, High Floor, Singapore 018987')
    expect(emptiedTitle).not.toContain('28-05')

    const maskedDesc = cleanFlyerDescription(
      'Viewing at Unit #28-05 (or 28-05) and sister stack #A-12-3 / B-28-05. Available 2027-01-15 for 2-3 years, 3-Bedroom.',
      420,
      { hideUnitNumber: true, unit: '#28-05' },
    )
    expect(maskedDesc).not.toContain('28-05')
    expect(maskedDesc).not.toContain('A-12-3')
    expect(maskedDesc).toContain('2027-01-15')
    expect(maskedDesc).toContain('3-Bedroom')

    // Preserves explicit unit when hideUnitNumber is false.
    expect(maskPrivateUnitNumbers('Rare stack 28-05 near MRT', '#28-05')).toBe('Rare stack near MRT')
    expect(
      cleanFlyerDescription('Unit #28-05 available now', 420, { hideUnitNumber: false, unit: '#28-05' }),
    ).toBe('Unit #28-05 available now')
  })

  it('prevents MY REN/REA/PEA prefix duplication, maps propertyTypeLabel, includes agencyAddress, and retains statutory phones in neutral mode', () => {
    expect(formatAgentRegistrationLabel('MY', 'REN12345')).toBe('REN12345')
    expect(formatAgentRegistrationLabel('MY', 'REN 44556')).toBe('REN 44556')
    expect(formatAgentRegistrationLabel('MY', 'PEA12345')).toBe('PEA12345')
    expect(formatAgentRegistrationLabel('MY', 'rea 9876')).toBe('rea 9876')
    expect(formatAgentRegistrationLabel('MY', '41234')).toBe('REN 41234')
    expect(formatAgentRegistrationLabel('SG', 'R012345A')).toBe('CEA R012345A')

    const myLine = formatStatutoryAttributionLine(
      sampleFlyerData({
        country: 'MY',
        agentCea: 'PEA12345',
        agencyLicence: 'E(1)1234',
        agencyPhone: '+60 3 2111 8888',
        agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
      }),
    )
    expect(myLine).toContain('PEA12345')
    expect(myLine).not.toContain('REN PEA12345')
    expect(myLine).toContain('Firm E(1)1234')
    expect(myLine).toContain('Office +60 3 2111 8888')
    expect(myLine).toContain('Level 12, Menara KL, 50450 Kuala Lumpur')

    expect(formatPropertyTypeLabel('HDB')).toBe('HDB Flat')
    expect(formatPropertyTypeLabel('PRIVATE_NON_LANDED')).toBe('Condominium')
    expect(formatPropertyTypeLabel('LANDED')).toBe('Landed Home')
    expect(formatPropertyTypeLabel('COMMERCIAL')).toBe('Commercial')

    // Neutral mode still includes mandatory salesperson contact phone and MY firm office phone
    // inside the quiet statutory attribution footer (CEA s2.1 / MEAS s6.2.2), while omitting
    // Kivilo branding and direct promotional CTA banners.
    const neutralEl = ListingFlyerDocument({
      data: sampleFlyerData({
        country: 'MY',
        title: 'Bright #28-05 Residence',
        propertyTypeLabel: 'Condominium',
        agentCea: 'REN12345',
        whatsappNumber: '+60 12 345 6789',
        agencyLicence: 'E(1)1234',
        agencyPhone: '+60 3 2111 8888',
        agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
      }),
      mode: 'neutral',
      heroPhoto: null,
      supportingPhotos: [],
      floorPlanDataUri: null,
      qrDataUri: null,
      qrTargetUrl: null,
      anyDisplayedStaged: false,
    })
    const serialized = JSON.stringify(neutralEl)
    expect(serialized).not.toContain('#28-05')
    expect(serialized).not.toContain('Kivilo')
    expect(serialized).not.toContain('Direct viewing enquiries')
    expect(serialized).toContain('+60 12 345 6789')
    expect(serialized).toContain('+60 3 2111 8888')
    expect(serialized).toContain('Condominium')
    expect(serialized).toContain('Level 12, Menara KL, 50450 Kuala Lumpur')
    expect(serialized).toContain('REN12345')
  })

  it('masks private unit numbers in photo captions and floor plan labels on PDF flyers', () => {
    expect(
      sanitizePublicLabel('Living Room #12-34', 'Room', { hideUnitNumber: true, unit: '#12-34' }),
    ).toBe('Living Room')
    expect(
      sanitizePublicLabel('Unit #12-34', 'Room', { hideUnitNumber: true, unit: '#12-34' }),
    ).toBe('Room')
    expect(
      sanitizePublicLabel('Layout Plan A-12-3 (Block A)', 'Floor plan', { hideUnitNumber: true, unit: 'A-12-3' }),
    ).toBe('Layout Plan (Block A)')

    const el = ListingFlyerDocument({
      data: sampleFlyerData({
        unit: '#12-34',
        line1: '18 Garden Lane #12-34',
        hideUnitNumber: true,
        floorPlan: {
          label: '3-Bedroom Layout Unit #12-34',
          mimeType: 'image/jpeg',
        },
      }),
      mode: 'branded',
      heroPhoto: null,
      supportingPhotos: [
        {
          id: 'p2',
          roomLabel: 'Master Bedroom #12-34',
          isVirtuallyStaged: false,
          dataUri: 'data:image/jpeg;base64,/9j/4AAQ',
        },
        {
          id: 'p3',
          roomLabel: '#12-34',
          isVirtuallyStaged: false,
          dataUri: 'data:image/jpeg;base64,/9j/4AAQ',
        },
      ],
      floorPlanDataUri: 'data:image/jpeg;base64,/9j/4AAQ',
      qrDataUri: null,
      qrTargetUrl: null,
      anyDisplayedStaged: false,
    })

    const serialized = JSON.stringify(el)
    expect(serialized).not.toContain('#12-34')
    expect(serialized).not.toContain('12-34')
    expect(serialized).toContain('Master Bedroom')
    expect(serialized).toContain('3-Bedroom Layout')
  })

  it('hydrates agencyAddress from listing.agencyAddress and masks photo and floor plan labels in loadListingFlyerData', async () => {
    vi.spyOn(db.property, 'findFirst').mockResolvedValueOnce({
      id: 'prop_my_1',
      country: 'MY',
      type: 'PRIVATE_NON_LANDED',
      line1: '10 Jalan Ampang A-12-3',
      unit: 'A-12-3',
      postalCode: '50450',
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: 1400,
      agency: null,
      tenancies: [],
      marketingAssets: [
        {
          id: 'asset_1',
          sourceAssetId: null,
          roomLabel: 'Living Room A-12-3',
          variant: 'ORIGINAL',
          storagePath: 'marketing/prop_my_1/living.jpg',
          createdAt: new Date('2026-12-20T00:00:00Z'),
        },
      ],
      listing: {
        id: 'list_my_1',
        slug: 'ampang-heights-my1',
        title: 'Ampang Residence A-12-3',
        listingType: 'SALE',
        askingPrice: 1250000,
        floorLevel: 'HIGH_FLOOR',
        hideUnitNumber: true,
        bedrooms: 3,
        bathrooms: 2,
        areaSqft: 1400,
        furnishing: 'PARTIALLY_FURNISHED',
        availableFrom: null,
        description: 'Spacious corner layout at Unit A-12-3.',
        agentName: 'Aina Yusof',
        agentCea: 'REN 44556',
        whatsappNumber: '+60 12 345 6789',
        agencyName: 'Kuala Lumpur Realty Sdn Bhd',
        agencyLicence: 'E(1)1234',
        agencyPhone: '+60 3 2111 8888',
        agencyAddress: 'Level 18, Menara KL, Jalan Sultan Ismail, 50250 Kuala Lumpur',
        featuredAssetIds: ['asset_1'],
        portalPhotoAssetIds: ['asset_1'],
      },
    } as never)

    vi.spyOn(brandingLib, 'getBranding').mockResolvedValueOnce(null as never)
    vi.spyOn(db.stakeholder, 'findUnique').mockResolvedValueOnce({ name: 'Aina Yusof', phone: '+60 12 345 6789' } as never)
    vi.spyOn(floorPlansLib, 'listPropertyFloorPlans').mockResolvedValueOnce({
      floorPlans: [
        {
          id: 'fp_1',
          label: 'Type B Floor Plan A-12-3',
          mimeType: 'image/png',
          url: 'https://cdn.example.com/fp.png',
          posterUrl: null,
        },
      ],
      canEdit: true,
    } as never)
    vi.spyOn(storageLib, 'createDownloadUrls').mockResolvedValueOnce(
      new Map([['marketing/prop_my_1/living.jpg', 'https://cdn.example.com/living.jpg']]),
    )

    const loaded = await loadListingFlyerData('prop_my_1', 'agent_my_1')
    expect(loaded.agencyAddress).toBe('Level 18, Menara KL, Jalan Sultan Ismail, 50250 Kuala Lumpur')
    expect(loaded.photos[0]?.roomLabel).toBe('Living Room')
    expect(loaded.photos[0]?.roomLabel).not.toContain('A-12-3')
    expect(loaded.originalPhotos?.[0]?.roomLabel).toBe('Living Room')
    expect(loaded.floorPlan?.label).toBe('Type B Floor Plan')
    expect(loaded.floorPlan?.label).not.toContain('A-12-3')
  })
})

describe('downloadStorageBufferSafe bounds', () => {
  it('rejects primary storage objects whose ContentLength exceeds maxBytes without buffering', async () => {
    const destroy = vi.fn()
    const fakeS3 = {
      send: vi.fn(async () => ({
        ContentLength: 15 * 1024 * 1024,
        ContentType: 'image/jpeg',
        Body: { destroy },
      })),
    }

    const res = await downloadStorageBufferSafe('marketing/prop_1/huge.jpg', {
      maxBytes: 8 * 1024 * 1024,
      timeoutMs: 2_000,
      s3: fakeS3 as never,
      bucket: 'captures',
    })
    expect(res).toEqual({ ok: false, reason: 'oversized' })
    expect(destroy).toHaveBeenCalled()
  })

  it('aborts chunked storage streams that exceed maxBytes when ContentLength is missing', async () => {
    const cancel = vi.fn(async () => undefined)
    let readCount = 0
    const fakeS3 = {
      send: vi.fn(async () => ({
        ContentType: 'image/jpeg',
        Body: {
          transformToWebStream: () => ({
            getReader: () => ({
              read: async () => {
                readCount += 1
                if (readCount <= 5) {
                  return { done: false, value: new Uint8Array(600) }
                }
                return { done: true, value: undefined }
              },
              cancel,
            }),
          }),
        },
      })),
    }

    const res = await downloadStorageBufferSafe('marketing/prop_1/stream-big.jpg', {
      maxBytes: 1024,
      timeoutMs: 2_000,
      s3: fakeS3 as never,
      bucket: 'captures',
    })
    expect(res).toEqual({ ok: false, reason: 'oversized' })
    expect(cancel).toHaveBeenCalled()
    expect(readCount).toBe(2)
  })

  it('aborts hanging storage downloads when timeoutMs expires and never falls through on oversized assets', async () => {
    const hangingS3 = {
      send: vi.fn(async (_cmd: unknown, opts?: { abortSignal?: AbortSignal }) => {
        await new Promise((_resolve, reject) => {
          opts?.abortSignal?.addEventListener('abort', () => reject(new Error('Aborted')))
        })
        return {}
      }),
    }

    const timedOut = await downloadStorageBufferSafe('marketing/prop_1/slow.jpg', {
      maxBytes: 1024,
      timeoutMs: 30,
      s3: hangingS3 as never,
      bucket: 'captures',
    })
    expect(timedOut).toEqual({ ok: false, reason: 'timeout' })

    // When storage reports oversized, resolvePhotoBuffer returns null without calling URL fallback.
    const oversizedS3 = {
      send: vi.fn(async () => ({
        ContentLength: 15 * 1024 * 1024,
        ContentType: 'image/jpeg',
        Body: { destroy: vi.fn() },
      })),
    }
    const fallbackFetch = vi.fn()
    const resolved = await resolvePhotoBuffer(
      {
        storagePath: 'marketing/prop_1/15mb.jpg',
        url: 'https://cdn.example.com/15mb.jpg',
      },
      {
        s3: oversizedS3 as never,
        bucket: 'captures',
        fetchFn: fallbackFetch as never,
        maxBytes: 8 * 1024 * 1024,
      },
    )
    expect(resolved).toBeNull()
    expect(fallbackFetch).not.toHaveBeenCalled()
  })
})

describe('renderListingFlyerPdf', () => {
  it('renders a valid A4 PDF buffer with hero, supporting thumbnails, floor plan, QR code, and staging disclosure', async () => {
    const [heroBuf, thumb1, thumb2, thumb3, planBuf] = await Promise.all([
      makeSampleJpeg(40, 90, 140),
      makeSampleJpeg(120, 110, 90),
      makeSampleJpeg(80, 130, 100),
      makeSampleJpeg(150, 90, 110),
      makeSampleJpeg(240, 240, 240, 400, 300),
    ])

    const data = sampleFlyerData({
      photos: [
        { id: 'p1', roomLabel: 'Living room', variant: 'STAGED', isVirtuallyStaged: true, buffer: heroBuf },
        { id: 'p2', roomLabel: 'Master bedroom', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: thumb1 },
        { id: 'p3', roomLabel: 'Kitchen', variant: 'ENHANCED', isVirtuallyStaged: false, buffer: thumb2 },
        { id: 'p4', roomLabel: 'Balcony', variant: 'ORIGINAL', isVirtuallyStaged: false, buffer: thumb3 },
      ],
      floorPlan: {
        label: 'Typical 3-Bedroom Layout',
        mimeType: 'image/jpeg',
        buffer: planBuf,
      },
    })

    const brandedPdf = await renderListingFlyerPdf(data, { mode: 'branded' })
    expect(Buffer.isBuffer(brandedPdf)).toBe(true)
    expect(brandedPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(brandedPdf.byteLength).toBeGreaterThan(8_000)

    const neutralPdf = await renderListingFlyerPdf(data, { mode: 'neutral' })
    expect(neutralPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(neutralPdf.byteLength).toBeGreaterThan(8_000)
  })

  it('gracefully falls back when remote photo URLs fail or exceed byte caps', async () => {
    const validJpeg = await makeSampleJpeg(60, 100, 140)
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('broken')) {
        return new Response('Internal Server Error', { status: 500 })
      }
      if (url.includes('too-big')) {
        return new Response(new Uint8Array(2048), {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '2048' },
        })
      }
      return new Response(new Uint8Array(validJpeg), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      })
    }

    const data = sampleFlyerData({
      photos: [
        { id: 'p1', roomLabel: 'Living room', variant: 'ORIGINAL', isVirtuallyStaged: false, url: 'https://cdn.example.com/broken.jpg' },
        { id: 'p2', roomLabel: 'Kitchen', variant: 'ORIGINAL', isVirtuallyStaged: false, url: 'https://cdn.example.com/too-big.jpg' },
        { id: 'p3', roomLabel: 'Bedroom', variant: 'ORIGINAL', isVirtuallyStaged: false, url: 'https://cdn.example.com/good.jpg' },
      ],
    })

    const pdf = await renderListingFlyerPdf(data, {
      mode: 'branded',
      fetchFn: mockFetch,
      maxImageBytes: 512 * 1024,
      imageTimeoutMs: 2000,
    })

    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(pdf.byteLength).toBeGreaterThan(3_000)
  })
})
