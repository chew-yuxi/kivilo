import { afterEach, describe, expect, it, vi } from 'vitest'
import { pepEntries } from './dilisense'

describe('pepEntries', () => {
  const originalKey = process.env.DILISENSE_API_KEY

  afterEach(() => {
    if (originalKey === undefined) delete process.env.DILISENSE_API_KEY
    else process.env.DILISENSE_API_KEY = originalKey
  })

  it('extracts 4-digit birth years from ISO dates, tolerates null fields, and validates timestamps', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: 'not-a-valid-date',
        found_records: [
          {
            id: 'pep-1',
            source_type: 'PEP',
            pep_type: 'DOMESTIC',
            name: 'Tan Test Person',
            alias_names: [null, 'Tan TP', ''],
            date_of_birth: ['1964-06-19', null, '00/00/1970'],
            citizenship: ['SG', null],
            positions: ['Minister', null],
          },
          {
            id: 'pep-missing-name',
            source_type: 'PEP',
            name: null,
          },
        ],
      }),
    }) as unknown as typeof fetch

    const result = await pepEntries('Tan Test Person', new Date('1964-06-19T00:00:00Z'), fetcher)
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({
      reference: 'Dilisense pep-1',
      birthYears: [1964, 1970],
      nationalities: ['SG'],
      positions: ['Minister'],
    })
    expect(Number.isNaN(Date.parse(result.version.fetchedAt))).toBe(false)
  })

  it('throws an explicit upstream error rather than SyntaxError on invalid JSON HTTP 200', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token <')
      },
    }) as unknown as typeof fetch

    await expect(pepEntries('Tan Test Person', null, fetcher)).rejects.toThrow(
      'Dilisense returned invalid JSON',
    )
  })
})
