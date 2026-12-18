import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DILISENSE_CACHE_TTL_MS,
  normalizeDilisenseQuery,
  pepEntries,
  type DilisenseCacheAdapter,
  type DilisenseCacheRecord,
} from './dilisense'

function createMemoryCache(): DilisenseCacheAdapter & { store: Map<string, DilisenseCacheRecord> } {
  const store = new Map<string, DilisenseCacheRecord>()
  return {
    store,
    async get(queryHash, now) {
      const row = store.get(queryHash)
      if (!row || row.expiresAt <= now) return null
      return row
    },
    async set(record) {
      store.set(record.queryHash, record)
    },
  }
}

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

    const result = await pepEntries('Tan Test Person', new Date('1964-06-19T00:00:00Z'), fetcher, { cache: null })
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({
      reference: 'Dilisense pep-1',
      birthYears: [1964, 1970],
      nationalities: ['SG'],
      positions: ['Minister'],
    })
    expect(result.version.cached).toBe(false)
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

    await expect(pepEntries('Tan Test Person', null, fetcher, { cache: null })).rejects.toThrow(
      'Dilisense returned invalid JSON',
    )
  })

  it('returns cached entries within 24 hours without making an HTTP call', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T08:00:00.000Z',
        found_records: [
          {
            id: 'pep-42',
            source_type: 'PEP',
            pep_type: 'FOREIGN',
            name: 'Lim Siew Hua',
            date_of_birth: ['1975-03-11'],
            citizenship: ['MY'],
            positions: ['Deputy Minister'],
          },
        ],
      }),
    }) as unknown as typeof fetch

    const t0 = new Date('2026-12-01T08:00:00.000Z')
    const first = await pepEntries('Lim Siew Hua', new Date('1975-03-11T00:00:00Z'), fetcher, { cache, now: t0 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(first.version.cached).toBe(false)
    expect(first.entries).toHaveLength(1)

    // 23 hours and 59 minutes later: must hit cache and make 0 new HTTP calls.
    const tWithin = new Date(t0.getTime() + DILISENSE_CACHE_TTL_MS - 60_000)
    const second = await pepEntries('Lim Siew Hua', new Date('1975-03-11T00:00:00Z'), fetcher, { cache, now: tWithin })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(second.version.cached).toBe(true)
    expect(second.version.checksum).toBe(first.version.checksum)
    expect(second.version.fetchedAt).toBe('2026-12-01T08:00:00.000Z')
    expect(second.entries).toEqual(first.entries)
  })

  it('makes a fresh live HTTP call once the 24-hour cache expires (e.g. annual renewals)', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const fetcher = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          timestamp: '2026-01-01T00:00:00.000Z',
          found_records: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          timestamp: '2026-01-02T00:00:01.000Z',
          found_records: [
            {
              id: 'pep-new',
              source_type: 'PEP',
              pep_type: 'DOMESTIC',
              name: 'Tan Renewed',
              date_of_birth: ['1980-05-05'],
              citizenship: ['SG'],
              positions: ['Member of Parliament'],
            },
          ],
        }),
      }) as unknown as typeof fetch

    const t0 = new Date('2026-01-01T00:00:00.000Z')
    const first = await pepEntries('Tan Renewed', new Date('1980-05-05T00:00:00Z'), fetcher, { cache, now: t0 })
    expect(first.entries).toEqual([])
    expect(first.version.cached).toBe(false)

    // Exactly at or past 24 hours: cache is expired, must call Dilisense live again.
    const tExpired = new Date(t0.getTime() + DILISENSE_CACHE_TTL_MS + 1000)
    const second = await pepEntries('Tan Renewed', new Date('1980-05-05T00:00:00Z'), fetcher, { cache, now: tExpired })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(second.version.cached).toBe(false)
    expect(second.entries).toHaveLength(1)
    expect(second.entries[0].reference).toBe('Dilisense pep-new')
  })

  it('hits the same cache key across whitespace and casing variations, and separates distinct DOBs', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T10:00:00.000Z',
        found_records: [],
      }),
    }) as unknown as typeof fetch

    const a = normalizeDilisenseQuery('  Tan   Wei   Ming ', new Date('1985-04-12T00:00:00Z'))
    const b = normalizeDilisenseQuery('tan wei ming', new Date('1985-04-12T15:30:00Z'))
    const c = normalizeDilisenseQuery('tan wei ming', new Date('1985-04-13T00:00:00Z'))
    expect(a.queryHash).toBe(b.queryHash)
    expect(a.normalizedName).toBe('tan wei ming')
    expect(a.dobIso).toBe('1985-04-12')
    expect(c.queryHash).not.toBe(a.queryHash)

    const now = new Date('2026-12-01T10:00:00.000Z')
    const first = await pepEntries('  Tan   Wei   Ming ', new Date('1985-04-12T00:00:00Z'), fetcher, { cache, now })
    const second = await pepEntries('tan wei ming', new Date('1985-04-12T00:00:00Z'), fetcher, { cache, now })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(first.version.cached).toBe(false)
    expect(second.version.cached).toBe(true)

    // skipCache forces a live call even within the 24-hour window, and refreshes the cache.
    const refreshedFetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T11:00:00.000Z',
        found_records: [
          {
            id: 'pep-refreshed',
            source_type: 'PEP',
            pep_type: 'DOMESTIC',
            name: 'Tan Wei Ming',
            date_of_birth: ['1985-04-12'],
            citizenship: ['SG'],
            positions: ['Senior Official'],
          },
        ],
      }),
    }) as unknown as typeof fetch

    const forced = await pepEntries('tan wei ming', new Date('1985-04-12T00:00:00Z'), refreshedFetcher, {
      cache,
      now,
      skipCache: true,
    })
    expect(refreshedFetcher).toHaveBeenCalledTimes(1)
    expect(forced.version.cached).toBe(false)
    expect(forced.entries).toHaveLength(1)

    // Subsequent call within 24h reads the freshly upserted live entry from cache.
    const afterRefresh = await pepEntries('tan wei ming', new Date('1985-04-12T00:00:00Z'), fetcher, { cache, now })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(afterRefresh.version.cached).toBe(true)
    expect(afterRefresh.entries).toEqual(forced.entries)
  })

  it('throws and refuses to cache when HTTP 200 omits found_records array', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    for (const payload of [{ error: 'quota exceeded' }, null, { found_records: 'not-an-array' }]) {
      const cache = createMemoryCache()
      const fetcher = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => payload,
      }) as unknown as typeof fetch

      await expect(pepEntries('Tan Test Person', null, fetcher, { cache })).rejects.toThrow(
        'Dilisense returned an unexpected response payload',
      )
      expect(cache.store.size).toBe(0)
    }
  })

  it('does not crash on invalid Date and trims/collapses names in the upstream query', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T10:00:00.000Z',
        found_records: [],
      }),
    })

    const result = await pepEntries('  Tan   Wei   Ming  ', new Date('invalid-date'), mockFetch as unknown as typeof fetch, { cache })
    expect(result.entries).toEqual([])
    const calledUrl = mockFetch.mock.calls[0][0] as URL
    expect(calledUrl.searchParams.get('names')).toBe('Tan Wei Ming')
    expect(calledUrl.searchParams.get('includes')).toBe('dilisense_pep')
    expect(calledUrl.searchParams.get('source_type')).toBeNull()
    expect(calledUrl.searchParams.get('dob')).toBeNull()
  })

  it('rejects every truncated Dilisense response (even with PEP entries present) and refuses to cache it', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T10:00:00.000Z',
        total_hits: 50,
        found_records: [
          {
            id: 'pep-partial',
            source_type: 'PEP',
            pep_type: 'FOREIGN',
            name: 'Tan Partial',
            date_of_birth: ['1970-01-01'],
          },
        ],
      }),
    }) as unknown as typeof fetch

    await expect(
      pepEntries('Tan Partial', new Date('1970-01-01T00:00:00Z'), fetcher, { cache }),
    ).rejects.toThrow('Dilisense returned a truncated result set; narrow the search with full legal name and date of birth')
    expect(cache.store.size).toBe(0)
  })

  it('ignores corrupted cached entries with malformed names and falls back to live fetch', async () => {
    process.env.DILISENSE_API_KEY = 'test-key'
    const cache = createMemoryCache()
    const now = new Date('2026-12-01T10:00:00.000Z')
    const { queryHash, normalizedName, dobIso } = normalizeDilisenseQuery('Tan Corrupt', null)
    // Inject corrupt cached entry (empty names / missing weak boolean).
    cache.store.set(queryHash, {
      queryHash,
      normalizedName,
      dobIso,
      entries: [
        {
          list: 'PEP',
          reference: 'Dilisense bad',
          kind: 'INDIVIDUAL',
          names: [{ name: '', weak: false }],
          birthYears: [],
          nationalities: [],
          listedOn: null,
          pepType: null,
          positions: [],
        },
      ],
      checksum: 'bad',
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + DILISENSE_CACHE_TTL_MS),
    })

    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        timestamp: '2026-12-01T10:05:00.000Z',
        found_records: [],
      }),
    }) as unknown as typeof fetch

    const result = await pepEntries('Tan Corrupt', null, fetcher, { cache, now })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result.version.cached).toBe(false)
    expect(result.entries).toEqual([])
  })
})
