import { describe, expect, it } from 'vitest'
import { lookupMalaysiaPostcode, resolveMalaysiaNearbyLandmarks } from './my-nearby'

describe('lookupMalaysiaPostcode', () => {
  it('resolves Klang Valley and interstate postcodes cleanly', () => {
    expect(lookupMalaysiaPostcode('50480')).toEqual({
      postcode: '50480',
      city: 'Kuala Lumpur',
      state: 'Kuala Lumpur',
      klangValley: true,
    })
    expect(lookupMalaysiaPostcode(' 47500 ')).toEqual({
      postcode: '47500',
      city: 'Subang Jaya',
      state: 'Selangor',
      klangValley: true,
    })
    expect(lookupMalaysiaPostcode('63000')).toEqual({
      postcode: '63000',
      city: 'Cyberjaya',
      state: 'Selangor',
      klangValley: true,
    })
    expect(lookupMalaysiaPostcode('10200')).toEqual({
      postcode: '10200',
      city: 'Pulau Pinang',
      state: 'Penang',
      klangValley: false,
    })
    expect(lookupMalaysiaPostcode('80000')).toEqual({
      postcode: '80000',
      city: 'Johor Bahru',
      state: 'Johor',
      klangValley: false,
    })
  })

  it('returns null for invalid, short, or unknown postcodes', () => {
    expect(lookupMalaysiaPostcode('1234')).toBeNull()
    expect(lookupMalaysiaPostcode('504800')).toBeNull()
    expect(lookupMalaysiaPostcode('99999')).toBeNull()
    expect(lookupMalaysiaPostcode('')).toBeNull()
    expect(lookupMalaysiaPostcode(null)).toBeNull()
    expect(lookupMalaysiaPostcode(undefined)).toBeNull()
  })
})

describe('resolveMalaysiaNearbyLandmarks', () => {
  it('never fabricates distances when coordinates are unavailable', async () => {
    const withPostcode = await resolveMalaysiaNearbyLandmarks({
      postalCode: '50480',
      line1: '10 Jalan Kiara',
    })
    expect(withPostcode.verified).toBe(false)
    expect(withPostcode.coordinates).toBeNull()
    expect(withPostcode.amenities).toEqual({
      mrt: [],
      schools: [],
      shopping: [],
      conveniences: [],
    })
    expect(withPostcode.allowedDistances).toEqual([])
    expect(withPostcode.allowedWalkMinutes).toEqual([])
    expect(withPostcode.hasPrimaryWithin1Km).toBe(false)
    expect(withPostcode.sources).toEqual(['Pos Malaysia Postcodes'])
    expect(withPostcode.verificationNote).toContain('Verified postcode area: Kuala Lumpur, Kuala Lumpur.')

    const unknown = await resolveMalaysiaNearbyLandmarks({
      postalCode: '99999',
      line1: 'Jalan Contoh',
    })
    expect(unknown.verified).toBe(false)
    expect(unknown.sources).toEqual([])
    expect(unknown.verificationNote).toContain('Add nearby MRT/LRT stations')
  })

  it('resolves verified schools, malls, expressways, and medical centers around Mont Kiara', async () => {
    const res = await resolveMalaysiaNearbyLandmarks({
      postalCode: '50480',
      line1: '10 Jalan Kiara',
      coordinates: { lat: 3.1678, lng: 101.6518 },
      building: '10 Mont Kiara',
    })

    expect(res.verified).toBe(true)
    expect(res.building).toBe('10 Mont Kiara')
    expect(res.hasPrimaryWithin1Km).toBe(false)
    expect(res.allowedWalkMinutes).toEqual([])
    expect(res.schoolNames).toEqual(
      expect.arrayContaining(["Mont'Kiara International School", 'Garden International School']),
    )
    expect(res.mallNames).toEqual(
      expect.arrayContaining(['1 Mont Kiara', 'Publika Shopping Gallery']),
    )
    expect(res.civicNames.some((name) => name.includes('SPRINT') || name.includes('DUKE'))).toBe(true)
    expect(res.sources).toEqual(
      expect.arrayContaining(['Pos Malaysia Postcodes', 'Klang Valley Landmarks']),
    )
  })

  it('resolves verified KLCC rail lines, Suria KLCC, hospitals, and parks', async () => {
    const res = await resolveMalaysiaNearbyLandmarks({
      postalCode: '50088',
      line1: '19 Persiaran KLCC',
      coordinates: { lat: 3.1579, lng: 101.7116 },
      building: 'The Troika',
    })

    expect(res.verified).toBe(true)
    expect(res.mrtStationNames).toEqual(expect.arrayContaining(['KLCC LRT', 'Persiaran KLCC MRT']))
    expect(res.mrtCodes).toEqual(expect.arrayContaining(['KJ10', 'PY21']))
    expect(res.mallNames).toContain('Suria KLCC')
    expect(
      res.civicNames.some(
        (name) => name.includes('Prince Court Medical Centre') || name.includes('Gleneagles'),
      ),
    ).toBe(true)
    expect(res.parkNames).toContain('KLCC Park')
    expect(res.sources).toEqual(
      expect.arrayContaining([
        'Pos Malaysia Postcodes',
        'Prasarana Rapid KL GTFS',
        'Klang Valley Landmarks',
      ]),
    )
  })
})
