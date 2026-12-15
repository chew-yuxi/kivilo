import { describe, expect, it } from 'vitest'
import {
  LISTING_CHANNELS,
  MALAYSIA_LISTING_CHANNELS,
  buildListingSlug,
  formatPortalCopy,
  listingChannelLabel,
  listingChannelsForCountry,
  sanitizeListingSource,
  submitListingEnquirySchema,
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

  it('builds URL-safe unique listing slugs', () => {
    const a = buildListingSlug('8 Scotts Road #16-06')
    const b = buildListingSlug('8 Scotts Road #16-06')
    expect(a).toMatch(/^8-scotts-road-16-06-[a-f0-9]{6}$/)
    expect(a).not.toBe(b)
  })

  it('formats ready-to-paste portal copy with tracked URL and CEA details', () => {
    const text = formatPortalCopy({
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
      trackedUrl: 'https://my.kivilo.app/l/8-scotts-abc123?src=propertyguru',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'PropNex',
    })
    expect(text).toContain('SGD 6,800/month')
    expect(text).toContain('2 Bed, 2 Bath, 950 sqft, Fully furnished')
    expect(text).not.toContain('\u00b7')
    expect(text).toContain('Photos and viewing enquiry:')
    expect(text).not.toContain('floor plan')
    expect(text).toContain('https://my.kivilo.app/l/8-scotts-abc123?src=propertyguru')
    expect(text).toContain('Jacq Tan | CEA R012345A | PropNex')

    const withFloorPlan = formatPortalCopy({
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
      trackedUrl: 'https://my.kivilo.app/l/8-scotts-abc123?src=propertyguru',
      agentName: 'Jacq Tan',
      agentCea: 'R012345A',
      agencyName: 'PropNex',
      hasFloorPlan: true,
    })
    expect(withFloorPlan).toContain('Photos, floor plan and viewing enquiry:')

    const myText = formatPortalCopy({
      title: 'Bangsar South 2-Bed',
      address: 'Jalan Kerinchi, 59200 Malaysia',
      country: 'MY',
      listingType: 'RENT',
      askingPrice: 3200,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      furnishing: 'PARTIALLY_FURNISHED',
      description: null,
      trackedUrl: 'https://my.kivilo.app/l/bangsar-123?src=whatsapp',
      agentName: 'Aina',
      agentCea: 'REN12345',
      agencyName: 'Kivilo MY',
    })
    expect(myText).toContain('MYR 3,200/month')
    expect(myText).toContain('Aina | REN REN12345 | Kivilo MY')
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
      }).published,
    ).toBe(true)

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

  it('selects country-specific Listing Blast portals and resolves channel labels', () => {
    const sg = listingChannelsForCountry('SG')
    expect(sg).toBe(LISTING_CHANNELS)
    expect(sg.map((c) => c.key)).toEqual([
      'propertyguru',
      '99co',
      'propnex',
      'edgeprop',
      'whatsapp',
      'instagram',
      'facebook',
      'direct',
    ])

    const my = listingChannelsForCountry('MY')
    expect(my).toBe(MALAYSIA_LISTING_CHANNELS)
    expect(my.map((c) => c.key)).toEqual([
      'propertyguru_my',
      'iproperty',
      'edgeprop_my',
      'mudah',
      'whatsapp',
      'instagram',
      'facebook',
      'direct',
    ])
    expect(my.some((c) => c.key === '99co' || c.key === 'propnex')).toBe(false)

    expect(listingChannelLabel('propertyguru')).toBe('PropertyGuru')
    expect(listingChannelLabel('99co')).toBe('99.co')
    expect(listingChannelLabel('propertyguru_my')).toBe('PropertyGuru MY')
    expect(listingChannelLabel('iproperty')).toBe('iProperty')
    expect(listingChannelLabel('edgeprop_my')).toBe('EdgeProp MY')
    expect(listingChannelLabel('mudah')).toBe('Mudah.my')
    expect(listingChannelLabel('whatsapp')).toBe('WhatsApp')
    expect(listingChannelLabel('custom_portal')).toBe('custom_portal')
  })
})
