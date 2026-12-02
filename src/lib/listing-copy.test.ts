import { describe, expect, it } from 'vitest'
import { extractJsonObject, formatGeneratedListingCopy } from './listing-copy'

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
