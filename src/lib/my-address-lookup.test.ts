import { describe, expect, it, vi } from 'vitest'
import {
  classifyMalaysiaPropertyHint,
  geocodeMalaysiaAddress,
  searchMalaysiaAddresses,
  searchMalaysiaPostcodesOffline,
} from '@/lib/my-address-lookup'

describe('Malaysia offline postcodes and property classification', () => {
  it('resolves exact postcodes, numeric prefixes, and area queries cleanly without duplicate Kuala Lumpur label', () => {
    expect(searchMalaysiaPostcodesOffline('50480')).toEqual([
      {
        line1: 'Kuala Lumpur',
        postalCode: '50480',
        building: null,
        suggestedPropertyType: null,
        suggestedSubType: null,
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Kuala Lumpur (Klang Valley)',
      },
    ])

    expect(searchMalaysiaPostcodesOffline('47500')).toEqual([
      {
        line1: 'Subang Jaya, Selangor',
        postalCode: '47500',
        building: null,
        suggestedPropertyType: null,
        suggestedSubType: null,
        suggestedBedrooms: null,
        suggestedBathrooms: null,
        suggestionReason: 'Subang Jaya, Selangor (Klang Valley)',
      },
    ])

    const prefixHits = searchMalaysiaPostcodesOffline('475')
    expect(prefixHits.length).toBeGreaterThan(0)
    expect(prefixHits.length).toBeLessThanOrEqual(10)
    expect(prefixHits.every((m) => m.postalCode.startsWith('475'))).toBe(true)

    const cyber = searchMalaysiaPostcodesOffline('Cyberjaya')
    expect(cyber).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          line1: 'Cyberjaya, Selangor',
          postalCode: '63000',
        }),
      ]),
    )

    expect(searchMalaysiaPostcodesOffline('99999')).toEqual([])
    expect(searchMalaysiaPostcodesOffline('x')).toEqual([])
  })

  it('classifies Malaysia condos, landed homes, and commercial spaces without ever returning HDB', () => {
    expect(classifyMalaysiaPropertyHint('Arcoris Suites Mont Kiara')).toEqual(
      expect.objectContaining({
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
        suggestedSubType: 'CONDO',
      }),
    )
    expect(classifyMalaysiaPropertyHint('Residensi Sentral Brickfields')).toEqual(
      expect.objectContaining({
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
        suggestedSubType: 'CONDO',
      }),
    )
    expect(classifyMalaysiaPropertyHint('Damansara Heights Bungalow')).toEqual(
      expect.objectContaining({
        suggestedPropertyType: 'LANDED',
        suggestedSubType: 'LANDED',
      }),
    )
    expect(classifyMalaysiaPropertyHint('Menara Sentral Business Park')).toEqual(
      expect.objectContaining({
        suggestedPropertyType: 'COMMERCIAL',
        suggestedSubType: 'COMMERCIAL',
      }),
    )
    expect(classifyMalaysiaPropertyHint('HDB Block 10').suggestedPropertyType).toBeNull()
  })
})

describe('Malaysia plug-in condo geocoder and fallback lookup', () => {
  it('keeps exact 5-digit postcode lookups offline even when provider keys are configured', async () => {
    const fetcher = vi.fn()
    const matches = await searchMalaysiaAddresses('my-offline-postcode', '50480', {
      env: { GOOGLE_PLACES_API_KEY: 'gp-key' },
      fetcher: fetcher as unknown as typeof fetch,
    })
    expect(fetcher).not.toHaveBeenCalled()
    expect(matches[0]?.line1).toBe('Kuala Lumpur')
  })

  it('parses Google Places API (New) condo matches, dedupes, and cleans Malaysia suffix', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          places: [
            {
              displayName: { text: 'Arcoris Mont Kiara' },
              formattedAddress: 'Jalan Kiara, Mont Kiara, 50480 Kuala Lumpur, Malaysia',
              addressComponents: [{ longText: '50480', types: ['postal_code'] }],
              location: { latitude: 3.1678, longitude: 101.6518 },
            },
            {
              displayName: { text: 'Arcoris Mont Kiara' },
              formattedAddress: 'Jalan Kiara, Mont Kiara, 50480 Kuala Lumpur, Malaysia',
              addressComponents: [{ longText: '50480', types: ['postal_code'] }],
              location: { latitude: 3.1678, longitude: 101.6518 },
            },
            {
              displayName: { text: 'Mont Kiara Residences' },
              formattedAddress: 'Jalan Kiara, Mont Kiara, 50480 Kuala Lumpur, Malaysia',
              location: { latitude: 3.1681, longitude: 101.652 },
            },
          ],
        }),
        { status: 200 },
      ),
    )

    const matches = await searchMalaysiaAddresses('my-google-agent', 'Arcoris Mont Kiara', {
      env: { GOOGLE_PLACES_API_KEY: 'gp-test' },
      fetcher: fetcher as unknown as typeof fetch,
    })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(matches).toHaveLength(2)
    expect(matches[0]).toEqual(
      expect.objectContaining({
        line1: 'Arcoris Mont Kiara, Jalan Kiara, Mont Kiara, Kuala Lumpur',
        postalCode: '50480',
        building: 'Arcoris Mont Kiara',
      }),
    )
    expect(matches[1]?.suggestedPropertyType).toBe('PRIVATE_NON_LANDED')
  })

  it('ranks residential condo towers ahead of podium malls unless the query asks for a mall', async () => {
    const placesPayload = {
      places: [
        {
          displayName: { text: 'IOI Mall Damansara' },
          formattedAddress: 'Persiaran Surian, Tropicana Indah, 47810 Petaling Jaya, Selangor, Malaysia',
          addressComponents: [{ longText: '47810', types: ['postal_code'] }],
          location: { latitude: 3.1511, longitude: 101.5942 },
          primaryType: 'shopping_mall',
          types: ['shopping_mall'],
        },
        {
          displayName: { text: 'Tropicana Gardens Arnica Serviced Residences' },
          formattedAddress: 'Persiaran Surian, Tropicana Indah, 47810 Petaling Jaya, Selangor, Malaysia',
          addressComponents: [{ longText: '47810', types: ['postal_code'] }],
          location: { latitude: 3.1516, longitude: 101.5947 },
          primaryType: 'condominium_complex',
          types: ['condominium_complex'],
        },
        {
          displayName: { text: 'The Troika' },
          formattedAddress: '19 Persiaran KLCC, 50450 Kuala Lumpur, Malaysia',
          addressComponents: [{ longText: '50450', types: ['postal_code'] }],
          location: { latitude: 3.1584, longitude: 101.7176 },
          primaryType: 'condominium_complex',
          types: ['condominium_complex'],
        },
      ],
    }

    const condoFetcher = vi.fn().mockImplementation(
      async () => new Response(JSON.stringify(placesPayload), { status: 200 }),
    )

    const residentialHits = await searchMalaysiaAddresses('my-rank-condo', 'Tropicana Gardens', {
      env: { GOOGLE_PLACES_API_KEY: 'gp-test' },
      fetcher: condoFetcher as unknown as typeof fetch,
    })
    expect(residentialHits[0]?.building).toBe('Tropicana Gardens Arnica Serviced Residences')
    expect(residentialHits[1]?.building).toBe('The Troika')
    expect(residentialHits[1]?.suggestedPropertyType).toBe('PRIVATE_NON_LANDED')
    expect(residentialHits[2]?.building).toBe('IOI Mall Damansara')

    const mallHits = await searchMalaysiaAddresses('my-rank-mall', 'IOI Mall Damansara', {
      env: { GOOGLE_PLACES_API_KEY: 'gp-test' },
      fetcher: condoFetcher as unknown as typeof fetch,
    })
    expect(mallHits[0]?.building).toBe('IOI Mall Damansara')
  })

  it('parses HERE Geocode results and falls back to offline postcodes when providers fail', async () => {
    const hereFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              title: 'Tropicana Gardens Condominium',
              address: {
                label: 'Tropicana Gardens Condominium, Persiaran Surian, 47810 Petaling Jaya, Selangor, Malaysia',
                postalCode: '47810',
                city: 'Petaling Jaya',
              },
              position: { lat: 3.1512, lng: 101.5944 },
            },
          ],
        }),
        { status: 200 },
      ),
    )

    const hereHits = await searchMalaysiaAddresses('my-here-agent', 'Tropicana Gardens', {
      env: { HERE_API_KEY: 'here-test' },
      fetcher: hereFetcher as unknown as typeof fetch,
    })
    expect(hereHits[0]).toEqual(
      expect.objectContaining({
        postalCode: '47810',
        building: 'Tropicana Gardens Condominium',
        suggestedPropertyType: 'PRIVATE_NON_LANDED',
      }),
    )

    const failingFetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 500 }))
    const fallbackHits = await searchMalaysiaAddresses('my-fallback-agent', 'Subang Jaya', {
      env: { GOOGLE_PLACES_API_KEY: 'gp-test' },
      fetcher: failingFetcher as unknown as typeof fetch,
    })
    expect(fallbackHits[0]).toEqual(
      expect.objectContaining({
        line1: 'Subang Jaya, Selangor',
        postalCode: '47500',
      }),
    )
  })

  it('enforces per-agent rate limit on Malaysia address search', async () => {
    for (let i = 0; i < 60; i++) {
      await searchMalaysiaAddresses('my-rate-limit-agent', '50480')
    }
    await expect(searchMalaysiaAddresses('my-rate-limit-agent', '50480')).rejects.toThrow(
      'Too many address lookups',
    )
    await expect(searchMalaysiaAddresses('my-other-agent', '50480')).resolves.toHaveLength(1)
  })

  it('geocodes named residences within Malaysia bounds and returns null without keys or street', async () => {
    expect(
      await geocodeMalaysiaAddress(
        { postalCode: '50480', line1: 'Arcoris Mont Kiara' },
        { env: {} },
      ),
    ).toBeNull()

    const barePostcodeFetcher = vi.fn()
    expect(
      await geocodeMalaysiaAddress(
        { postalCode: '50480', line1: '50480' },
        { env: { GOOGLE_PLACES_API_KEY: 'gp-test' }, fetcher: barePostcodeFetcher as unknown as typeof fetch },
      ),
    ).toBeNull()
    expect(barePostcodeFetcher).not.toHaveBeenCalled()

    const matchingFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          places: [
            {
              displayName: { text: 'Out of Bounds Place' },
              formattedAddress: '1 Some Road, 50480 Singapore',
              addressComponents: [{ longText: '50480', types: ['postal_code'] }],
              location: { latitude: 1.35, longitude: 103.85 },
            },
            {
              displayName: { text: 'Arcoris Mont Kiara' },
              formattedAddress: 'Jalan Kiara, 50480 Kuala Lumpur, Malaysia',
              addressComponents: [{ longText: '50480', types: ['postal_code'] }],
              location: { latitude: 3.1678, longitude: 101.6518 },
            },
          ],
        }),
        { status: 200 },
      ),
    )

    const resolved = await geocodeMalaysiaAddress(
      { postalCode: '50480', line1: 'Arcoris Mont Kiara' },
      { env: { GOOGLE_PLACES_API_KEY: 'gp-test' }, fetcher: matchingFetcher as unknown as typeof fetch },
    )
    expect(resolved).toEqual({
      lat: 3.1678,
      lng: 101.6518,
      building: 'Arcoris Mont Kiara',
    })

    const mismatchFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          places: [
            {
              displayName: { text: 'Other Tower' },
              formattedAddress: 'Jalan Ampang, 50450 Kuala Lumpur, Malaysia',
              addressComponents: [{ longText: '50450', types: ['postal_code'] }],
              location: { latitude: 3.157, longitude: 101.712 },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    expect(
      await geocodeMalaysiaAddress(
        { postalCode: '50480', line1: 'Arcoris Mont Kiara' },
        { env: { GOOGLE_PLACES_API_KEY: 'gp-test' }, fetcher: mismatchFetcher as unknown as typeof fetch },
      ),
    ).toBeNull()
  })
})
