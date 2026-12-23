import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VerifiedNearbyContext } from './sg-nearby'

const propertyFindFirstMock = vi.fn()
const resolveNearbyMock = vi.fn()
const upsertListingMock = vi.fn()
const getBrandingMock = vi.fn()
const stakeholderFindUniqueMock = vi.fn()
const accountDeletionFindFirstMock = vi.fn()
const executeRawMock = vi.fn()
const isUnlimitedStagingEmailMock = vi.fn()
const workspacePlanMock = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    property: {
      findFirst: (...args: unknown[]) => propertyFindFirstMock(...args),
    },
    stakeholder: {
      findUnique: (...args: unknown[]) => stakeholderFindUniqueMock(...args),
    },
    accountDeletionRequest: {
      findFirst: (...args: unknown[]) => accountDeletionFindFirstMock(...args),
    },
    $executeRaw: (...args: unknown[]) => executeRawMock(...args),
  },
}))

vi.mock('@/lib/marketing-media', () => ({
  marketingPropertyScope: vi.fn(() => ({})),
  isUnlimitedStagingEmail: (...args: unknown[]) => isUnlimitedStagingEmailMock(...args),
}))

vi.mock('@/lib/plan', () => ({
  workspacePlan: (...args: unknown[]) => workspacePlanMock(...args),
}))

vi.mock('@/lib/sg-nearby', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/sg-nearby')>()
  return {
    ...actual,
    resolveSingaporeNearbyLandmarks: (...args: unknown[]) => resolveNearbyMock(...args),
  }
})

vi.mock('@/lib/listings', () => ({
  upsertPropertyListing: (...args: unknown[]) => upsertListingMock(...args),
}))

vi.mock('@/lib/branding', () => ({
  getBranding: (...args: unknown[]) => getBrandingMock(...args),
}))

import {
  PRO_DAILY_LISTING_COPIES_SAFETY_CAP,
  extractJsonObject,
  formatGeneratedListingCopy,
  generatePropertyListingCopy,
  singaporeDayKey,
  validateCopyAgainstFacts,
} from './listing-copy'
import { FREE_DAILY_LISTING_COPIES } from './plan-limits'

const VERIFIED_SCOTTS: VerifiedNearbyContext = {
  verified: true,
  building: 'Scotts Square',
  coordinates: { lat: 1.3058, lng: 103.8331 },
  amenities: {
    mrt: ['Orchard MRT (NS22/TE14), 4 min walk (340 m)', 'Newton MRT (DT11/NS21), 11 min walk (920 m)'],
    schools: ['Anglo-Chinese School (Junior) (within 1 km, 540 m)'],
    shopping: ['Scotts Square (under 100 m)', 'ION Orchard (230 m)'],
    conveniences: ['Cold Storage at Scotts Square (under 100 m)', 'Mount Elizabeth Hospital (270 m)'],
  },
  mrtStationNames: ['Orchard MRT', 'Newton MRT'],
  mrtCodes: ['NS22', 'TE14', 'DT11', 'NS21'],
  schoolNames: ['Anglo-Chinese School (Junior)'],
  mallNames: ['Scotts Square', 'ION Orchard'],
  hawkerNames: [],
  supermarketNames: ['Cold Storage at Scotts Square'],
  parkNames: [],
  civicNames: ['Mount Elizabeth Hospital'],
  allowedWalkMinutes: [4, 11],
  allowedDistances: ['340 m', '920 m', '540 m', 'under 100 m', '230 m', '270 m'],
  hasPrimaryWithin1Km: true,
  sources: ['OneMap Search', 'OneMap Transit', 'OneMap Walking Route', 'LTA MRT Station Exits', 'MOE Schools'],
  verificationNote: null,
}

describe('listing-copy formatting and validation', () => {
  it('extracts JSON wrapped in markdown fences and builds deterministic bullet sections', () => {
    const raw = extractJsonObject(`\`\`\`json
{
  "headline": "Bright 2BR Condo Steps from Orchard MRT",
  "summary": "Well-kept 2-bedroom home at Scotts Square with bright city views."
}
\`\`\``)

    const formatted = formatGeneratedListingCopy(raw, 'Fallback', VERIFIED_SCOTTS.amenities, {
      verified: true,
      sources: VERIFIED_SCOTTS.sources,
    })
    expect(formatted.headline).toBe('Bright 2BR Condo Steps from Orchard MRT')
    expect(formatted.amenities.mrt).toEqual(VERIFIED_SCOTTS.amenities.mrt)
    expect(formatted.description).toContain('Nearby MRT / Transit:\n- Orchard MRT (NS22/TE14), 4 min walk (340 m)')
    expect(formatted.description).toContain('Schools Nearby:\n- Anglo-Chinese School (Junior) (within 1 km, 540 m)')
    expect(formatted.description).toContain('Shopping & Dining:\n- Scotts Square (under 100 m)')
    expect(formatted.description).toContain('Conveniences & Amenities:\n- Cold Storage at Scotts Square (under 100 m)')
  })

  it('strips em dashes, en dashes, double hyphens, and middle dots cleanly', () => {
    const formatted = formatGeneratedListingCopy(
      {
        headline: '2BR at Newton \u2014 Walk to MRT',
        summary: 'Modern unit \u2014 move-in ready -- bright \u00b7 high floor.',
      },
      '2BR at Newton',
      {
        mrt: ['Newton MRT (DT11/NS21), 5 min walk (410 m)'],
        schools: [],
        shopping: [],
        conveniences: [],
      },
    )
    expect(formatted.headline).toBe('2BR at Newton, Walk to MRT')
    expect(formatted.description).not.toMatch(/[\u2014\u2013\u00b7]/)
    expect(formatted.description).not.toContain('--')
  })

  it('rejects unverified MRT stations, station codes, schools, walk minutes, and 1 km claims', () => {
    expect(
      validateCopyAgainstFacts(
        '2BR near Orchard MRT (NS22)',
        '4 min walk to Orchard MRT and Anglo-Chinese School (Junior) within 1 km.',
        VERIFIED_SCOTTS,
        '8 Scotts Road',
        null,
      ),
    ).toBe(true)

    // Hallucinated station name
    expect(
      validateCopyAgainstFacts('2BR near Orchard', 'Short walk to Bishan MRT.', VERIFIED_SCOTTS, '8 Scotts Road', null),
    ).toBe(false)

    // Hallucinated line code
    expect(
      validateCopyAgainstFacts('2BR near Orchard (CC15)', 'Great home.', VERIFIED_SCOTTS, '8 Scotts Road', null),
    ).toBe(false)

    // Hallucinated school
    expect(
      validateCopyAgainstFacts('2BR near Orchard', 'Near Nanyang Primary School.', VERIFIED_SCOTTS, '8 Scotts Road', null),
    ).toBe(false)

    // Hallucinated walk time
    expect(
      validateCopyAgainstFacts('2BR near Orchard', 'Only a 2 min walk to Orchard MRT.', VERIFIED_SCOTTS, '8 Scotts Road', null),
    ).toBe(false)

    // Hallucinated within 1 km when no primary school within 1 km
    expect(
      validateCopyAgainstFacts(
        '2BR home',
        'Top primary school within 1 km.',
        { ...VERIFIED_SCOTTS, hasPrimaryWithin1Km: false },
        '8 Scotts Road',
        null,
      ),
    ).toBe(false)
  })
})

describe('generatePropertyListingCopy grounding, fallback, and draft persistence', () => {
  beforeEach(() => {
    executeRawMock.mockReset().mockResolvedValue(1)
    isUnlimitedStagingEmailMock.mockReset().mockReturnValue(false)
    workspacePlanMock.mockReset().mockResolvedValue({ plan: 'FREE', needsMoreSeats: false })
    stakeholderFindUniqueMock.mockReset().mockResolvedValue({
      id: 'agent-1',
      name: 'Agent',
      phone: null,
      email: 'agent@example.com',
      teamId: null,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  function stubProperty(overrides: Record<string, unknown> = {}) {
    propertyFindFirstMock.mockResolvedValue({
      id: 'prop-1',
      line1: '8 Scotts Road',
      unit: '#10-01',
      postalCode: '228238',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 900,
      agencyId: null,
      agency: null,
      tenancies: [],
      listing: null,
      floorPlans: [],
      ...overrides,
    })
  }

  it('replaces hallucinated Gemini prose with deterministic verified copy while preserving OneMap amenities', async () => {
    stubProperty()
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      headline: '2BR steps from Somerset MRT',
                      summary: 'Enjoy a 1 min walk to Bishan MRT and Nanyang Primary School.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await generatePropertyListingCopy('prop-1', 'agent-1', {})
    expect(result.verified).toBe(true)
    expect(result.headline).toContain('Scotts Square')
    expect(result.description).not.toContain('Bishan MRT')
    expect(result.description).not.toContain('Nanyang Primary')
    expect(result.amenities).toEqual(VERIFIED_SCOTTS.amenities)
    expect(result.description).toContain('Orchard MRT (NS22/TE14), 4 min walk (340 m)')
  })

  it('falls back cleanly to deterministic verified copy when Gemini errors or returns 429', async () => {
    stubProperty()
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await generatePropertyListingCopy('prop-1', 'agent-1', {})
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.verified).toBe(true)
    expect(result.headline).toBe('2BR Condominium at Scotts Square (For Rent)')
    expect(result.description).toContain('Orchard MRT (NS22/TE14), 4 min walk (340 m)')
    expect(result.headline).not.toContain('#10-01')
    expect(result.description).not.toContain('#10-01')
    const sentPrompt = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')).contents[0].parts[0].text as string
    expect(sentPrompt).not.toContain('#10-01')
  })

  it('never uses google_search and handles unverified SG and MY addresses honestly', async () => {
    stubProperty({ postalCode: '999999', line1: '99 Unknown Street' })
    resolveNearbyMock.mockResolvedValue({
      verified: false,
      building: null,
      coordinates: null,
      amenities: { mrt: [], schools: [], shopping: [], conveniences: [] },
      mrtStationNames: [],
      mrtCodes: [],
      schoolNames: [],
      mallNames: [],
      hawkerNames: [],
      supermarketNames: [],
      parkNames: [],
      civicNames: [],
      allowedWalkMinutes: [],
      allowedDistances: [],
      hasPrimaryWithin1Km: false,
      sources: [],
      verificationNote: 'Could not verify this Singapore postal code on OneMap.',
    })
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      headline: '2BR Home at 99 Unknown Street',
                      summary: 'Spacious 2-bedroom unit in a quiet pocket.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const sgUnverified = await generatePropertyListingCopy('prop-1', 'agent-1', {})
    expect(sgUnverified.verified).toBe(false)
    expect(sgUnverified.amenities).toEqual({ mrt: [], schools: [], shopping: [], conveniences: [] })
    expect(sgUnverified.verificationNote).toContain('Could not verify')
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')) as { tools?: unknown }
    expect(sentBody.tools).toBeUndefined()

    stubProperty({ country: 'MY', postalCode: '50450', line1: '10 Jalan Ampang' })
    resolveNearbyMock.mockClear()
    const myRes = await generatePropertyListingCopy('prop-1', 'agent-1', {})
    expect(resolveNearbyMock).not.toHaveBeenCalled()
    expect(myRes.verified).toBe(false)
    expect(myRes.amenities).toEqual({ mrt: [], schools: [], shopping: [], conveniences: [] })
    expect(myRes.sources).toEqual(['Pos Malaysia Postcodes'])
    expect(myRes.verificationNote).toContain('Verified postcode area: Kuala Lumpur, Kuala Lumpur.')
    const mySentPrompt = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body ?? '{}')).contents[0].parts[0].text as string
    expect(mySentPrompt).toContain('PropertyGuru Malaysia, iProperty, EdgeProp.my, Mudah.my and WhatsApp')
    expect(mySentPrompt).toContain('Verified area: Kuala Lumpur, Kuala Lumpur.')
    expect(mySentPrompt).not.toContain('99.co')
  })

  it('rejects hallucinated Malaysia stations, line codes, and schools while accepting verified KL facts', async () => {
    const { resolveMalaysiaNearbyLandmarks } = await import('./my-nearby')
    const verifiedKlcc = await resolveMalaysiaNearbyLandmarks({
      postalCode: '50088',
      coordinates: { lat: 3.1579, lng: 101.7116 },
      building: 'The Troika',
    })

    expect(
      validateCopyAgainstFacts(
        'KLCC 2BR near KLCC LRT (KJ10)',
        'Steps from Suria KLCC with easy access to Persiaran KLCC MRT (PY21).',
        verifiedKlcc,
        '19 Persiaran KLCC',
        null,
      ),
    ).toBe(true)

    expect(
      validateCopyAgainstFacts(
        'MK 2BR near Mont\'Kiara International School',
        'Close to KLCC LRT (KJ10) and Persiaran KLCC MRT.',
        {
          ...verifiedKlcc,
          schoolNames: ["Mont'Kiara International School"],
        },
        '10 Jalan Kiara',
        null,
      ),
    ).toBe(true)

    for (const badCode of ['KG16', 'KJ12', 'PY20', 'SA1', 'ERL']) {
      expect(
        validateCopyAgainstFacts(
          `Bright KLCC Suite (${badCode})`,
          'Move-in ready home in the heart of KL.',
          verifiedKlcc,
          '19 Persiaran KLCC',
          null,
        ),
      ).toBe(false)
    }

    for (const badStation of [
      'Mid Valley KTM',
      'Bukit Bintang Monorail',
      'Subang Jaya BRT',
      'KL Sentral ERL',
    ]) {
      expect(
        validateCopyAgainstFacts(
          'KLCC 2BR Residence',
          `Quick commute via ${badStation}.`,
          verifiedKlcc,
          '19 Persiaran KLCC',
          null,
        ),
      ).toBe(false)
    }

    for (const badSchool of [
      'Garden International School',
      "Taylor's University",
      'Universiti Malaya',
    ]) {
      expect(
        validateCopyAgainstFacts(
          'KLCC Family Residence',
          `Popular with families near ${badSchool}.`,
          verifiedKlcc,
          '19 Persiaran KLCC',
          null,
        ),
      ).toBe(false)
    }
  })

  it('includes floor plan details in prompt and saves draft with agent branding when saveDraft is true', async () => {
    stubProperty({
      id: 'prop-2',
      line1: '18 Cairnhill Rise',
      postalCode: '229742',
      areaSqft: null,
      agency: { name: 'Kivilo Realty' },
      floorPlans: [
        { label: 'Lower level', areaSqm: 70, pins: [{ label: 'Living room' }, { label: 'Study' }] },
        { label: 'Upper level', areaSqm: 30, pins: [{ label: 'Master bedroom' }] },
      ],
    })
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)
    getBrandingMock.mockResolvedValue({
      ceaRegistration: 'R012345A',
      phone: '+65 9123 4567',
      agencyName: 'Branding Agency',
    })
    stakeholderFindUniqueMock.mockResolvedValue({
      id: 'agent-1',
      name: 'Rachel Tan',
      phone: '+65 9000 0000',
      email: 'rachel@example.com',
      teamId: null,
    })
    upsertListingMock.mockResolvedValue({})
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      headline: 'Duplex 2BR with Study at Scotts Square',
                      summary: 'Dual-level layout near Orchard MRT (NS22/TE14).',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await generatePropertyListingCopy('prop-2', 'agent-1', {
      listingType: 'SALE',
      askingPrice: 2450000,
      saveDraft: true,
    })
    expect(result.savedDraft).toBe(true)
    const sentPrompt = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')).contents[0].parts[0].text
    expect(sentPrompt).toContain('1076 sqft')
    expect(sentPrompt).toContain('Levels: Lower level, Upper level')
    expect(sentPrompt).toContain('Spaces shown on layout: Living room, Study, Master bedroom')

    expect(upsertListingMock).toHaveBeenCalledWith(
      'prop-2',
      'agent-1',
      expect.objectContaining({
        published: false,
        listingType: 'SALE',
        askingPrice: 2450000,
        title: 'Duplex 2BR with Study at Scotts Square',
        agentName: 'Rachel Tan',
        agentCea: 'R012345A',
        whatsappNumber: '+65 9123 4567',
        agencyName: 'Kivilo Realty',
      }),
      { draftOnlyIfUnpublished: true },
    )
  })

  it('computes Singapore YYYY-MM-DD day key across UTC+8 midnight', () => {
    expect(singaporeDayKey(new Date('2026-12-07T15:59:59.000Z'))).toBe('2026-12-07')
    expect(singaporeDayKey(new Date('2026-12-07T16:00:00.000Z'))).toBe('2026-12-08')
  })

  it('enforces Free 3/day cap in Postgres and allows Pro past 3 up to safety cap', async () => {
    stubProperty()
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)

    await generatePropertyListingCopy('prop-1', 'agent-1', {})
    expect(executeRawMock).toHaveBeenCalledTimes(1)
    expect(executeRawMock.mock.calls[0]).toContain(FREE_DAILY_LISTING_COPIES)

    executeRawMock.mockResolvedValueOnce(0)
    await expect(generatePropertyListingCopy('prop-1', 'agent-1', {})).rejects.toThrow(
      'Daily limit reached (3 free listing descriptions per day). Resets tomorrow, or upgrade to Pro for unlimited listing copy.',
    )

    workspacePlanMock.mockResolvedValue({ plan: 'PRO', needsMoreSeats: false })
    executeRawMock.mockClear()
    for (let i = 0; i < 4; i++) {
      await generatePropertyListingCopy('prop-1', 'agent-1', {})
    }
    expect(executeRawMock).toHaveBeenCalledTimes(4)
    expect(executeRawMock.mock.calls[0]).toContain(PRO_DAILY_LISTING_COPIES_SAFETY_CAP)

    executeRawMock.mockResolvedValueOnce(0)
    await expect(generatePropertyListingCopy('prop-1', 'agent-1', {})).rejects.toThrow(
      'Too many listing descriptions generated today.',
    )
  })

  it('rejects unverified MOE non-primary/non-secondary schools (Institution, Convent, CHIJ) and rolls back quota on saveDraft error', async () => {
    expect(
      validateCopyAgainstFacts(
        'Luxury 2BR near Raffles Institution',
        'Minutes to National Junior College and CHIJ Katong Convent.',
        VERIFIED_SCOTTS,
        '8 Scotts Road',
        null,
      ),
    ).toBe(false)

    stubProperty()
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)
    upsertListingMock.mockRejectedValueOnce(new Error('Listing save failed'))
    await expect(
      generatePropertyListingCopy('prop-1', 'agent-1', { saveDraft: true }),
    ).rejects.toThrow('Listing save failed')
    // 1 call to claim quota, 1 rollback decrement call
    expect(executeRawMock).toHaveBeenCalledTimes(2)

    executeRawMock.mockClear()
    accountDeletionFindFirstMock.mockResolvedValueOnce({ id: 'del-1' })
    await expect(generatePropertyListingCopy('prop-1', 'agent-1', {})).rejects.toThrow('Property not found')
    expect(executeRawMock).not.toHaveBeenCalled()
  })

  it('never overwrites a live published listing when saveDraft is true', async () => {
    stubProperty({
      listing: {
        id: 'list-live',
        published: true,
        listingType: 'RENT',
        askingPrice: 6800,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 900,
        furnishing: 'FULLY_FURNISHED',
        floorLevel: 'HIGH_FLOOR',
        hideUnitNumber: true,
      },
    })
    resolveNearbyMock.mockResolvedValue(VERIFIED_SCOTTS)

    const result = await generatePropertyListingCopy('prop-1', 'agent-1', {
      listingType: 'RENT',
      askingPrice: 5000,
      saveDraft: true,
    })
    expect(result.savedDraft).toBe(false)
    expect(result.headline).toContain('Scotts Square')
    expect(upsertListingMock).not.toHaveBeenCalled()
  })

  it('throws Property not found without touching quota on missing or unauthorized properties', async () => {
    propertyFindFirstMock.mockResolvedValueOnce(null)
    await expect(generatePropertyListingCopy('prop-missing', 'agent-1', {})).rejects.toThrow('Property not found')
    expect(executeRawMock).not.toHaveBeenCalled()
  })
})
