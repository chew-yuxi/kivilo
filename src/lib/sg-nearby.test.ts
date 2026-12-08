import { describe, expect, it, vi } from 'vitest'
import {
  distanceMeters,
  formatDistance,
  resolveSingaporeNearbyLandmarks,
  type SingaporeLandmarksDataset,
} from './sg-nearby'

const SAMPLE_DATASET: SingaporeLandmarksDataset = {
  mrtExits: [
    // Orchard Exit 1 closer to 8 Scotts Rd than Exit 2
    { s: 'ORCHARD', e: 'Exit 1', lat: 1.3046, lng: 103.8327 },
    { s: 'ORCHARD', e: 'Exit 2', lat: 1.3029, lng: 103.8311 },
    { s: 'NEWTON', e: 'Exit B', lat: 1.3125, lng: 103.8380 },
    { s: 'PUNGGOL', e: 'Exit A', lat: 1.4048, lng: 103.9022 },
  ],
  schools: [
    // 550m away: Primary (within 1 km)
    { n: 'Anglo-Chinese School (Junior)', l: 'P', lat: 1.3095, lng: 103.8362 },
    // 800m away: Mixed P1-S4 (also counts for MOE Primary 1 km!)
    { n: 'Catholic High School', l: 'PS', lat: 1.3120, lng: 103.8365 },
    // 990m away: Borderline near 1.0 km (must NOT over-claim "within 1 km")
    { n: 'Borderline Primary School', l: 'P', lat: 1.3147, lng: 103.8331 },
    // 1450m away: Primary within 2 km
    { n: 'River Valley Primary School', l: 'P', lat: 1.2940, lng: 103.8385 },
    // 600m away: Mixed S1-JC2 (must NOT count as Primary!)
    { n: 'Raffles Institution', l: 'SJ', lat: 1.3010, lng: 103.8355 },
  ],
  hawkers: [
    { n: 'Newton Food Centre', lat: 1.3119, lng: 103.8396 },
    { n: 'Far Away Market', lat: 1.3400, lng: 103.8800 },
  ],
  malls: [
    { n: 'ION Orchard', lat: 1.3040, lng: 103.8320 },
    { n: 'Shaw House', lat: 1.3061, lng: 103.8318 },
  ],
  supermarkets: [
    { n: 'Cold Storage', b: 'Scotts Square', lat: 1.3059, lng: 103.8331 },
    // Duplicate Cold Storage <250m away should be skipped in favor of distinct NTUC
    { n: 'Cold Storage', b: 'Takashimaya', lat: 1.3052, lng: 103.8342 },
    { n: 'NTUC FairPrice', b: 'Scotts Square', lat: 1.3062, lng: 103.8333 },
  ],
  parks: [
    // Two segments of same park: closer one (900m) wins and deduplicates
    { n: 'Istana Park', lat: 1.3005, lng: 103.8425 },
    { n: 'Istana Park', lat: 1.3010, lng: 103.8385 },
  ],
  hospitals: [{ n: 'Mount Elizabeth Hospital', lat: 1.3053, lng: 103.8355 }],
  polyclinics: [],
  libraries: [{ n: 'library@orchard', lat: 1.3005, lng: 103.8394 }],
  communityClubs: [],
}

describe('sg-nearby ground truth resolver', () => {
  it('groups interchanges, picks closest LTA exit, uses walking route, and buckets MOE schools conservatively', async () => {
    const fetchWalkRoute = vi.fn(async (_slat: number, _slng: number, dlat: number) => {
      if (Math.abs(dlat - 1.3046) < 0.001) return { distanceMeters: 340, durationSeconds: 245 }
      if (Math.abs(dlat - 1.3125) < 0.001) return { distanceMeters: 920, durationSeconds: 680 }
      return null
    })

    const res = await resolveSingaporeNearbyLandmarks(
      { postalCode: '228238', line1: '8 Scotts Road' },
      {
        geocode: async () => ({
          lat: 1.3058,
          lng: 103.8331,
          postalCode: '228238',
          building: 'Scotts Square',
          roadName: 'Scotts Road',
          blkNo: '8',
        }),
        getToken: async () => 'tok',
        fetchNearestMrt: async () => [
          { id: 'NS22', name: 'ORCHARD MRT STATION', lat: 1.3038, lon: 103.8322 },
          { id: 'TE14', name: 'ORCHARD MRT STATION', lat: 1.3032, lon: 103.8313 },
          { id: 'NS21', name: 'NEWTON MRT STATION', lat: 1.3125, lon: 103.8380 },
          { id: 'DT11', name: 'NEWTON MRT STATION', lat: 1.3136, lon: 103.8381 },
        ],
        fetchWalkRoute,
        dataset: SAMPLE_DATASET,
      },
    )

    expect(res.verified).toBe(true)
    expect(res.building).toBe('Scotts Square')
    // Must route to closest Exit 1 (1.3046), not Exit 2 (1.3029)
    expect(fetchWalkRoute).toHaveBeenCalledWith(1.3058, 103.8331, 1.3046, 103.8327, 'tok')
    expect(res.amenities.mrt).toEqual([
      'Orchard MRT (NS22/TE14), 4 min walk (340 m)',
      'Newton MRT (DT11/NS21), 11 min walk (920 m)',
    ])
    expect(res.hasPrimaryWithin1Km).toBe(true)
    expect(res.amenities.schools).toContain('Anglo-Chinese School (Junior) (within 1 km, 540 m)')
    expect(res.amenities.schools).toContain('Catholic High School (within 1 km, 790 m)')
    expect(res.amenities.schools).toContain('Borderline Primary School (approx. 1.0 km)')
    expect(res.amenities.schools).toContain('Raffles Institution (600 m)')
    // Raffles Institution (SJ) must NOT say within 1 km
    expect(res.amenities.schools.find((s) => s.includes('Raffles Institution'))).not.toContain('within 1 km')

    expect(res.amenities.shopping).toEqual([
      'Shaw House (150 m)',
      'ION Orchard (230 m)',
      'Newton Food Centre (990 m)',
    ])
    expect(res.amenities.conveniences).toEqual([
      'Cold Storage at Scotts Square (under 100 m)',
      'NTUC FairPrice at Scotts Square (under 100 m)',
      'Istana Park (800 m)',
      'Mount Elizabeth Hospital (270 m)',
      'library@orchard (920 m)',
    ])

    const allText = JSON.stringify(res)
    expect(allText).not.toMatch(/[\u2014\u2013\u00b7]/)
    expect(allText).not.toContain('--')
  })

  it('merges Punggol MRT/LRT complex and falls back to straight distance when walk route fails', async () => {
    const res = await resolveSingaporeNearbyLandmarks(
      { postalCode: '822268', line1: '268B Punggol Field' },
      {
        geocode: async () => ({
          lat: 1.4053,
          lng: 103.8981,
          postalCode: '822268',
          building: 'Punggol Sapphire',
          roadName: 'Punggol Field',
          blkNo: '268B',
        }),
        getToken: async () => 'tok',
        fetchNearestMrt: async () => [
          { id: 'PW7', name: 'SOO TECK LRT STATION', lat: 1.4053, lon: 103.8973 },
          { id: 'NE17', name: 'PUNGGOL MRT STATION', lat: 1.4043, lon: 103.9019 },
          { id: 'PTC', name: 'PUNGGOL LRT STATION', lat: 1.4054, lon: 103.9025 },
        ],
        fetchWalkRoute: async () => null,
        dataset: { ...SAMPLE_DATASET, schools: [], hawkers: [], malls: [], supermarkets: [], parks: [], hospitals: [], polyclinics: [], libraries: [], communityClubs: [] },
      },
    )

    expect(res.verified).toBe(true)
    expect(res.amenities.mrt[0]).toMatch(/^Soo Teck LRT \(PW7\), approx\. /)
    expect(res.amenities.mrt[1]).toMatch(/^Punggol MRT\/LRT \(NE17\/PTC\), approx\. /)
    expect(res.allowedWalkMinutes).toEqual([])
  })

  it('returns verified: false and empty amenities when OneMap cannot verify address', async () => {
    const res = await resolveSingaporeNearbyLandmarks(
      { postalCode: '999999', line1: 'Unknown Street' },
      {
        geocode: async () => null,
        dataset: SAMPLE_DATASET,
      },
    )

    expect(res.verified).toBe(false)
    expect(res.amenities).toEqual({ mrt: [], schools: [], shopping: [], conveniences: [] })
    expect(res.verificationNote).toContain('Could not verify')
  })

  it('formats distances cleanly without dashes', () => {
    expect(formatDistance(42)).toBe('under 100 m')
    expect(formatDistance(344)).toBe('340 m')
    expect(formatDistance(1480)).toBe('1.5 km')
    expect(distanceMeters(1.3058, 103.8331, 1.3058, 103.8331)).toBe(0)
  })
})
