import { afterEach, describe, expect, it, vi } from 'vitest'

const propertyFindFirstMock = vi.fn()

vi.mock('@/lib/db', () => ({
  db: {
    property: {
      findFirst: (...args: unknown[]) => propertyFindFirstMock(...args),
    },
  },
}))

vi.mock('@/lib/marketing-media', () => ({
  marketingPropertyScope: vi.fn(() => ({})),
}))

import {
  extractJsonObject,
  formatGeneratedListingCopy,
  generatePropertyListingCopy,
} from './listing-copy'

describe('listing-copy formatting', () => {
  it('extracts JSON wrapped in markdown fences and builds structured description', () => {
    const raw = extractJsonObject(`\`\`\`json
{
  "headline": "Bright 2BR Condo Steps from Orchard MRT",
  "summary": "Well-kept 2-bedroom home at 8 Scotts Road with unblocked city views.",
  "mrt": ["Orchard MRT (NS22/TE14) - 4 min walk"],
  "schools": ["Anglo-Chinese School (Junior) - within 1 km"],
  "shopping": ["ION Orchard & Shaw House"],
  "conveniences": ["24h supermarket & direct CTE access"]
}
\`\`\``)

    const formatted = formatGeneratedListingCopy(raw, 'Fallback')
    expect(formatted.headline).toBe('Bright 2BR Condo Steps from Orchard MRT')
    expect(formatted.amenities.mrt).toEqual(['Orchard MRT (NS22/TE14) - 4 min walk'])
    expect(formatted.description).toContain('Nearby MRT / Transit:')
    expect(formatted.description).toContain('Schools Nearby:')
    expect(formatted.description).toContain('Shopping & Dining:')
    expect(formatted.description).toContain('Conveniences & Amenities:')
  })

  it('replaces em dashes cleanly and uses fallback headline when missing', () => {
    const formatted = formatGeneratedListingCopy(
      {
        summary: 'Modern unit \u2014 move-in ready.',
        mrt: ['Newton MRT \u2014 6 min walk'],
      },
      '2BR at Newton',
    )
    expect(formatted.headline).toBe('2BR at Newton')
    expect(formatted.description).not.toContain('\u2014')
    expect(formatted.description).toContain('Newton MRT - 6 min walk')
  })
})

describe('generatePropertyListingCopy timeout and quota error handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  function stubProperty() {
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
      listing: null,
    })
  }

  it.each([402, 429])('does not retry fallback when Gemini returns HTTP %s', async (status) => {
    stubProperty()
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(generatePropertyListingCopy('prop-1', 'agent-1', {})).rejects.toThrow(
      `Gemini returned HTTP ${status}`,
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('retries once without search grounding when first call fails with HTTP 500', async () => {
    stubProperty()
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        headline: '2BR at 8 Scotts Road',
                        summary: 'Bright unit.',
                        mrt: ['Orchard MRT'],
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
    expect(result.headline).toBe('2BR at 8 Scotts Road')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('includes floor plan levels, pinned rooms, and areaSqm fallback in the copy prompt', async () => {
    propertyFindFirstMock.mockResolvedValue({
      id: 'prop-2',
      line1: '18 Cairnhill Rise',
      unit: '#12-03',
      postalCode: '229742',
      country: 'SG',
      type: 'PRIVATE_NON_LANDED',
      bedrooms: 3,
      bathrooms: 2,
      areaSqft: null,
      listing: null,
      floorPlans: [
        {
          label: 'Lower level',
          areaSqm: 70,
          pins: [{ label: 'Living room' }, { label: 'Study' }],
        },
        {
          label: 'Upper level',
          areaSqm: 30,
          pins: [{ label: 'Master bedroom' }, { label: 'Living room' }],
        },
      ],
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
                      headline: 'Duplex 3BR with Study at Cairnhill Rise',
                      summary: 'Dual-level layout with study.',
                      mrt: ['Newton MRT'],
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

    const result = await generatePropertyListingCopy('prop-2', 'agent-1', {})
    expect(result.headline).toBe('Duplex 3BR with Study at Cairnhill Rise')
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')) as {
      contents?: Array<{ parts?: Array<{ text?: string }> }>
    }
    const promptText = sentBody.contents?.[0]?.parts?.[0]?.text ?? ''
    expect(promptText).toContain('1076 sqft')
    expect(promptText).toContain('Levels: Lower level, Upper level')
    expect(promptText).toContain('Spaces shown on layout: Living room, Study, Master bedroom')
    expect(promptText).toContain('Floor plan included on the listing')
  })
})
