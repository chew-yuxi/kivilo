import { describe, expect, it } from 'vitest'
import { createCobrokeToken, decodeCobrokeToken } from '@/lib/cobroke-token'
import {
  LISTING_CHANNELS,
  MALAYSIA_LISTING_CHANNELS,
  buildListingShareMetadata,
  buildListingSlug,
  createCobrokeGrantSchema,
  formatPortalCopy,
  listingChannelLabel,
  listingChannelsForCountry,
  revokeCobrokeGrantSchema,
  sanitizeListingSource,
  stopListingMarketingSchema,
  submitListingEnquirySchema,
  updateListingPlacementSchema,
  upsertListingSchema,
} from '@/lib/listings'
import { singaporeMonthStart } from '@/lib/marketing-media'
import { createPropertyInput } from '@/lib/properties'

describe('listings and property-first helpers', () => {
  it('sanitizes channel source tags safely', () => {
    expect(sanitizeListingSource('PropertyGuru')).toBe('propertyguru')
    expect(sanitizeListingSource(' 99.co ')).toBe('99co')
    expect(sanitizeListingSource('propnex_vip!!')).toBe('propnex_vip')
    expect(sanitizeListingSource('')).toBe('direct')
    expect(sanitizeListingSource(null)).toBe('direct')
  })

  it('builds URL-safe unique listing slugs without leaking unit numbers', () => {
    const a = buildListingSlug('8 Scotts Road #16-06')
    const b = buildListingSlug('8 Scotts Road #16-06')
    expect(a).toMatch(/^8-scotts-road-[a-f0-9]{6}$/)
    expect(a).not.toContain('16-06')
    expect(a).not.toBe(b)

    const c = buildListingSlug('#28-05, 2 Marina Boulevard, Singapore 018987')
    expect(c).toMatch(/^2-marina-boulevard-singapore-018987-[a-f0-9]{6}$/)
    expect(c).not.toContain('28-05')
  })

  it('formats share copy, portal-safe copy (zero URLs and masked unit), and unbranded co-broke copy', () => {
    const shareText = formatPortalCopy({
      title: 'Scotts Square 2-Bed High Floor',
      address: '8 Scotts Road #16-06, 228238',
      country: 'SG',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 950,
      furnishing: 'FULLY_FURNISHED',
      description: 'Bright corner stack near Orchard MRT.',
      trackedUrl: 'https://my.kivilo.app/l/8-scotts-abc123?src=whatsapp',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      whatsappNumber: '+65 9123 4567',
      agencyName: 'Harbour Homes',
      agencyLicence: 'L3008022J',
      floorLevel: 'HIGH_FLOOR',
    })
    expect(shareText).toContain('SGD 6,800/month')
    expect(shareText).toContain('2 Bed, 2 Bath, 950 sqft, Fully furnished')
    expect(shareText).not.toContain('#16-06')
    expect(shareText).toContain('High Floor')
    expect(shareText).not.toContain('\u00b7')
    expect(shareText).toContain('Photos and viewing enquiry:')
    expect(shareText).not.toContain('floor plan')
    expect(shareText).toContain('https://my.kivilo.app/l/8-scotts-abc123?src=whatsapp')
    expect(shareText).toContain('Jacq Tan | CEA R012345A | +65 9123 4567 | Harbour Homes | Licence L3008022J')

    const portalSafeText = formatPortalCopy({
      title: 'Scotts Square #16-06 2-Bed High Floor',
      address: '8 Scotts Road #16-06, 228238',
      country: 'SG',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 950,
      furnishing: 'FULLY_FURNISHED',
      description: 'Bright corner stack near Orchard MRT. Call 9123 4567 or visit https://kivilo.app/l/x.',
      trackedUrl: 'https://my.kivilo.app/l/8-scotts-abc123?src=propertyguru',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      portalSafe: true,
    })
    expect(portalSafeText).toContain('Bright corner stack near Orchard MRT.')
    expect(portalSafeText).not.toContain('#16-06')
    expect(portalSafeText).not.toContain('9123 4567')
    expect(portalSafeText).not.toContain('http')
    expect(portalSafeText).not.toContain('kivilo.app')
    expect(portalSafeText).not.toContain('Jacq Tan')
    expect(portalSafeText).not.toContain('R012345A')

    const cobrokeText = formatPortalCopy({
      title: 'Scotts Square 2-Bed High Floor',
      address: '8 Scotts Road #16-06, 228238',
      country: 'SG',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 950,
      furnishing: 'FULLY_FURNISHED',
      description: 'Bright corner stack near Orchard MRT.',
      trackedUrl: 'https://my.kivilo.app/l/cb/opaque-token',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'Harbour Homes',
      hasFloorPlan: true,
      unbranded: true,
    })
    expect(cobrokeText).toContain('Photos and floor plan (neutral co-broke gallery):')
    expect(cobrokeText).toContain('https://my.kivilo.app/l/cb/opaque-token')
    expect(cobrokeText).not.toContain('#16-06')
    expect(cobrokeText).toContain('Jacq Tan')
    expect(cobrokeText).toContain('R012345A')
    expect(cobrokeText).toContain('Harbour Homes')

    const myText = formatPortalCopy({
      title: 'Bangsar South B-28-05 2-Bed',
      address: 'Jalan Kerinchi, 59200 Malaysia',
      unit: '#B-28-05',
      country: 'MY',
      listingType: 'RENT',
      askingPrice: 3200,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'PARTIALLY_FURNISHED',
      description: 'Corner home at Unit B-28-05 near LRT.',
      trackedUrl: 'https://my.kivilo.app/l/bangsar-123?src=whatsapp',
      agentName: 'Aina',
      agentCea: 'PEA12345',
      whatsappNumber: '+60 12 345 6789',
      agencyName: 'Kivilo MY',
      agencyLicence: 'E(1)1234',
      agencyPhone: '+60 3 2123 4567',
    })
    expect(myText).toContain('MYR 3,200/month')
    expect(myText).not.toContain('B-28-05')
    expect(myText).toContain('Aina | PEA12345 | +60 12 345 6789 | Kivilo MY | E(1)1234 | Office +60 3 2123 4567')
    expect(myText).not.toContain('REN PEA12345')

    const unitOnlyTitle = formatPortalCopy({
      title: '#28-05',
      address: '2 Marina Boulevard, Singapore 018987',
      unit: '#28-05',
      country: 'SG',
      listingType: 'RENT',
      askingPrice: 6000,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 950,
      furnishing: null,
      description: 'Visit unit 28-05 today.',
    })
    expect(unitOnlyTitle).not.toContain('28-05')
    expect(unitOnlyTitle).toContain('2 Marina Boulevard, Singapore 018987')
  })

  it('creates stable opaque authenticated co-broke tokens and rejects tampering', () => {
    const tokenA = createCobrokeToken('listing_abc123')
    const tokenB = createCobrokeToken('listing_abc123')
    expect(tokenA).toBe(tokenB)
    expect(tokenA).not.toContain('listing_abc123')
    expect(decodeCobrokeToken(tokenA)).toBe('listing_abc123')
    const tampered = `${tokenA.slice(0, -2)}AA`
    expect(decodeCobrokeToken(tampered === tokenA ? `${tokenA.slice(0, -2)}BB` : tampered)).toBeNull()
    expect(decodeCobrokeToken('not-valid')).toBeNull()
  })

  it('computes calendar month start in Singapore time (UTC+8)', () => {
    // 2026-12-01 00:30 SGT is 2026-11-30 16:30 UTC -> still December in SGT.
    const start = singaporeMonthStart(new Date('2026-11-30T16:30:00.000Z'))
    expect(start.toISOString()).toBe('2026-11-30T16:00:00.000Z')
  })

  it('validates createPropertyInput, upsertListingSchema and enquiries', () => {
    expect(
      createPropertyInput.parse({
        line1: '8 Scotts Road',
        unit: '#16-06',
        postalCode: '228238',
        propertyType: 'PRIVATE_NON_LANDED',
        bedrooms: 2,
      }).line1,
    ).toBe('8 Scotts Road')

    expect(
      upsertListingSchema.parse({
        title: '8 Scotts Road',
        listingType: 'RENT',
        askingPrice: 6800,
        published: true,
        reopenClosed: true,
        agencyLicence: 'L3008022J',
        agencyPhone: '+60 3 2123 4567',
        agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
        floorLevel: 'HIGH_FLOOR',
        hideUnitNumber: true,
        confirmExternalAuthority: true,
        portalPhotoAssetIds: ['asset-1'],
        allowStagedOnPortals: false,
        preferredBlastChannels: ['propertyguru', '99co'],
      }),
    ).toMatchObject({
      published: true,
      reopenClosed: true,
      agencyLicence: 'L3008022J',
      agencyAddress: 'Level 12, Menara KL, 50450 Kuala Lumpur',
      floorLevel: 'HIGH_FLOOR',
      hideUnitNumber: true,
      confirmExternalAuthority: true,
      allowStagedOnPortals: false,
    })

    expect(
      updateListingPlacementSchema.parse({
        channelKey: 'propertyguru',
        status: 'LIVE',
        externalUrl: 'https://www.propertyguru.com.sg/listing/12345',
      }).status,
    ).toBe('LIVE')
    expect(
      updateListingPlacementSchema.parse({
        channelKey: 'propertyguru',
        status: 'PREPARED',
        externalUrl: null,
      }).externalUrl,
    ).toBeNull()
    expect(() =>
      updateListingPlacementSchema.parse({
        channelKey: 'propertyguru',
        status: 'LIVE',
        externalUrl: 'javascript:alert(1)',
      }),
    ).toThrow()

    expect(stopListingMarketingSchema.parse({ reason: 'RENTED' })).toEqual({
      reason: 'RENTED',
      autoWithdrawSocial: true,
    })

    expect(
      createCobrokeGrantSchema.parse({
        cobrokeName: 'Ben Lee',
        cobrokeCea: 'R065432B',
        cobrokePhone: '+65 9876 5432',
        cobrokeAgencyName: 'PropNext Realty',
        cobrokeAgencyLicence: 'L3008022J',
      }),
    ).toMatchObject({
      cobrokeName: 'Ben Lee',
      cobrokeAgencyPhone: null,
    })

    expect(
      createCobrokeGrantSchema.parse({
        cobrokeName: 'Aina Rahman',
        cobrokeCea: 'REN12345',
        cobrokePhone: '+60 12 345 6789',
        cobrokeAgencyName: 'Kivilo Realty Sdn Bhd',
        cobrokeAgencyLicence: 'E(1)1234',
        cobrokeAgencyPhone: '+60 3 2123 4567',
      }).cobrokeAgencyPhone,
    ).toBe('+60 3 2123 4567')

    expect(() =>
      createCobrokeGrantSchema.parse({
        cobrokeName: 'Aina Rahman',
        cobrokeCea: 'REN12345',
        cobrokePhone: '+60 12 345 6789',
        cobrokeAgencyName: 'Kivilo Realty Sdn Bhd',
        cobrokeAgencyLicence: 'E(1)1234',
        cobrokeAgencyPhone: '12',
      }),
    ).toThrow()

    expect(revokeCobrokeGrantSchema.parse({ grantId: 'grant-1' }).grantId).toBe('grant-1')

    expect(
      submitListingEnquirySchema.parse({
        name: 'Alex',
        contact: '+65 9123 4567',
        source: 'propnex',
      }).name,
    ).toBe('Alex')

    expect(() =>
      upsertListingSchema.parse({
        title: '8 Scotts Road',
        listingType: 'RENT',
        askingPrice: 6800,
        availableFrom: '2026-02-31',
      }),
    ).toThrow()

    const sgCopy = formatPortalCopy({
      country: 'SG',
      title: '8 Scotts Road #16-06',
      address: '8 Scotts Road #16-06, 228238',
      listingType: 'RENT',
      askingPrice: 6800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'FULLY_FURNISHED',
      description: null,
      trackedUrl: 'https://my.kivilo.app/l/scotts',
      agentName: 'Rachel',
      agentCea: 'R012345A',
      agencyName: 'Kivilo SG',
    })
    expect(sgCopy).not.toContain('\u00b7')
    expect(sgCopy).not.toContain('\u2014')
    expect(sgCopy).not.toContain('\u2013')
  })

  it('selects country-specific share & portal channels without PropNex and resolves labels', () => {
    const sg = listingChannelsForCountry('SG')
    expect(sg).toBe(LISTING_CHANNELS)
    expect(sg.map((c) => c.key)).toEqual([
      'whatsapp',
      'cobroke',
      'instagram',
      'facebook',
      'direct',
      'propertyguru',
      '99co',
      'edgeprop',
    ])
    expect(sg.some((c) => c.key === 'propnex')).toBe(false)
    expect(sg.filter((c) => c.kind === 'portal').map((c) => c.key)).toEqual([
      'propertyguru',
      '99co',
      'edgeprop',
    ])

    const my = listingChannelsForCountry('MY')
    expect(my).toBe(MALAYSIA_LISTING_CHANNELS)
    expect(my.map((c) => c.key)).toEqual([
      'whatsapp',
      'cobroke',
      'instagram',
      'facebook',
      'direct',
      'propertyguru_my',
      'iproperty',
      'edgeprop_my',
      'mudah',
    ])
    expect(my.some((c) => c.key === '99co' || c.key === 'propnex')).toBe(false)

    expect(listingChannelLabel('cobroke')).toBe('Co-broke')
    expect(listingChannelLabel('propertyguru')).toBe('PropertyGuru')
    expect(listingChannelLabel('99co')).toBe('99.co')
    expect(listingChannelLabel('propertyguru_my')).toBe('PropertyGuru MY')
    expect(listingChannelLabel('iproperty')).toBe('iProperty')
    expect(listingChannelLabel('edgeprop_my')).toBe('EdgeProp MY')
    expect(listingChannelLabel('mudah')).toBe('Mudah.my')
    expect(listingChannelLabel('whatsapp')).toBe('WhatsApp')
    expect(listingChannelLabel('propnex')).toBe('PropNex')
    expect(listingChannelLabel('custom_portal')).toBe('custom_portal')
  })

  it('builds rich WhatsApp and social preview metadata for branded SG and MY listings', () => {
    const sgRent = buildListingShareMetadata(
      {
        slug: '8-scotts-road-a1b2c3',
        title: 'Scotts Square 2BR High Floor',
        address: '8 Scotts Road #16-06, 228238',
        country: 'SG',
        listingType: 'RENT',
        askingPrice: 5400,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 950,
        furnishing: 'FULLY_FURNISHED',
        description: 'Bright corner stack near Orchard MRT.',
        whatsappNumber: '+6591234567',
        agentName: 'Jacq Tan',
        agentCea: 'R012345A',
        agencyName: 'Harbour Homes',
        photos: [
          {
            roomLabel: 'Living room',
            url: 'https://cdn.example.com/living-staged.jpg',
            posterUrl: null,
          },
        ],
      },
      { origin: 'https://my.kivilo.app' },
    )

    expect(sgRent.title).toBe('S$5,400/mo | Scotts Square 2BR High Floor | Kivilo')
    expect(sgRent.description).toContain('2 Bed, 2 Bath, 950 sqft, Fully furnished')
    expect(sgRent.description).toContain('8 Scotts Road, 228238')
    expect(sgRent.description).not.toContain('#16-06')
    expect(sgRent.description).toContain('Bright corner stack near Orchard MRT.')
    expect(sgRent.alternates).toEqual({
      canonical: 'https://my.kivilo.app/l/8-scotts-road-a1b2c3',
    })
    expect(sgRent.robots).toBeUndefined()
    expect(sgRent.openGraph).toMatchObject({
      title: 'S$5,400/mo | Scotts Square 2BR High Floor',
      description: sgRent.description,
      type: 'website',
      siteName: 'Kivilo',
      url: 'https://my.kivilo.app/l/8-scotts-road-a1b2c3',
      images: [
        {
          url: 'https://cdn.example.com/living-staged.jpg',
          alt: 'Living room',
        },
      ],
    })
    expect(sgRent.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'S$5,400/mo | Scotts Square 2BR High Floor',
      description: sgRent.description,
      images: ['https://cdn.example.com/living-staged.jpg'],
    })

    const myRent = buildListingShareMetadata({
      slug: 'bangsar-south-2br-99aa11',
      title: 'Bangsar South 2BR Park View',
      address: 'Jalan Kerinchi, 59200 Kuala Lumpur',
      country: 'MY',
      listingType: 'RENT',
      askingPrice: 4800,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'PARTIALLY_FURNISHED',
      description: null,
      photos: [],
      floorPlans: [
        {
          label: 'Unit floor plan',
          mimeType: 'image/png',
          url: 'https://cdn.example.com/floorplan.png',
          posterUrl: null,
        },
      ],
    })
    expect(myRent.openGraph?.title).toBe('RM 4,800/mo | Bangsar South 2BR Park View')
    expect(myRent.openGraph?.images).toEqual([
      { url: 'https://cdn.example.com/floorplan.png', alt: 'Unit floor plan' },
    ])

    const sgSale = buildListingShareMetadata({
      slug: 'marina-one-sale-11bb22',
      title: 'Marina One 3BR Sea View',
      address: '21 Marina Way, 018978',
      country: 'SG',
      listingType: 'SALE',
      askingPrice: 3250000,
      bedrooms: 3,
      bathrooms: 3,
      areaSqft: 1528,
      furnishing: 'UNFURNISHED',
      description: 'Private lift lobby.',
      photos: [{ roomLabel: 'Balcony', url: 'https://cdn.example.com/balcony.jpg' }],
    })
    expect(sgSale.openGraph?.title).toBe('S$3,250,000 | Marina One 3BR Sea View')
    expect(sgSale.openGraph?.title).not.toContain('/mo')

    const serializedBranded = JSON.stringify([sgRent, myRent, sgSale])
    expect(serializedBranded).not.toContain('\u2014')
    expect(serializedBranded).not.toContain('\u2013')
    expect(serializedBranded).not.toContain('\u00b7')
  })

  it('keeps unbranded co-broke metadata strictly free of slug, agent, agency, CEA/REN, and phone leaks', () => {
    const cobrokeMeta = buildListingShareMetadata(
      {
        slug: 'secret-listing-slug-999',
        title: 'Marina One #28-04 2BR High Floor',
        address: '21 Marina Way #28-04, 018978',
        unit: '#28-04',
        country: 'SG',
        listingType: 'RENT',
        askingPrice: 5400,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 1033,
        furnishing: 'FULLY_FURNISHED',
        description: 'Unblocked bay view at 28-04, move-in ready.',
        whatsappNumber: '+6598765432',
        agentName: 'Jacq Tan',
        agentCea: 'R012345A',
        agencyName: 'Harbour Homes Realty',
        photos: [
          {
            roomLabel: 'Living room #28-04',
            url: 'https://cdn.example.com/marina-living.jpg',
            posterUrl: null,
          },
        ],
      },
      { unbranded: true, origin: 'https://my.kivilo.app' },
    )

    expect(cobrokeMeta.robots).toEqual({ index: false, follow: false })
    expect(cobrokeMeta.alternates).toBeUndefined()
    expect(cobrokeMeta.title).toBe('S$5,400/mo | Marina One 2BR High Floor')
    expect(cobrokeMeta.openGraph).toEqual({
      title: 'S$5,400/mo | Marina One 2BR High Floor',
      description: '2 Bed, 2 Bath, 1,033 sqft, Fully furnished. 21 Marina Way, 018978. Unblocked bay view at, move-in ready.',
      type: 'website',
      images: [
        {
          url: 'https://cdn.example.com/marina-living.jpg',
          alt: 'Living room',
        },
      ],
    })
    expect(cobrokeMeta.twitter).toEqual({
      card: 'summary_large_image',
      title: 'S$5,400/mo | Marina One 2BR High Floor',
      description: '2 Bed, 2 Bath, 1,033 sqft, Fully furnished. 21 Marina Way, 018978. Unblocked bay view at, move-in ready.',
      images: ['https://cdn.example.com/marina-living.jpg'],
    })

    const serialized = JSON.stringify(cobrokeMeta)
    expect(serialized).not.toContain('28-04')
    expect(serialized).not.toContain('secret-listing-slug-999')
    expect(serialized).not.toContain('Jacq Tan')
    expect(serialized).not.toContain('R012345A')
    expect(serialized).not.toContain('Harbour Homes')
    expect(serialized).not.toContain('98765432')
    expect(serialized).not.toContain('Kivilo')
    expect(serialized).not.toContain('/l/')
    expect(serialized).not.toContain('\u2014')
    expect(serialized).not.toContain('\u2013')
    expect(serialized).not.toContain('\u00b7')

    expect(buildListingShareMetadata(null, { unbranded: true })).toEqual({
      title: 'Listing not found',
      robots: { index: false, follow: false },
    })
    expect(buildListingShareMetadata(null)).toEqual({
      title: 'Listing not found',
    })

    expect(
      buildListingShareMetadata({
        slug: 'closed-unit-111',
        title: 'Marina One 2BR High Floor',
        address: '21 Marina Way, High Floor, Singapore 018978',
        country: 'SG',
        listingType: 'RENT',
        askingPrice: null,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 1033,
        furnishing: null,
        description: null,
        closedReason: 'RENTED',
        photos: [],
      }),
    ).toEqual({
      title: 'No longer available | Marina One 2BR High Floor',
      description: 'This property is no longer available.',
      robots: { index: false, follow: false },
    })
  })
})
