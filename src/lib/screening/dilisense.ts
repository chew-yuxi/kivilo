import { createHash } from 'node:crypto'
import { db } from '@/lib/db'
import type { ListEntry } from './un-list'

/// Politically exposed persons from Dilisense (plans/compliance-pack.md, tested 30 October
/// 2026: every Singapore minister found, common names noisy without a full legal name and
/// date of birth). Only its PEP records are used; sanctions stay on the official lists Kivilo
/// loads itself. Its records go through Kivilo's own matcher like any list entry, so a
/// common name returns the few close matches rather than hundreds.
const API = () => process.env.DILISENSE_BASE_URL ?? 'https://api.dilisense.com'

export const DILISENSE_CACHE_TTL_MS = 24 * 60 * 60 * 1000

type DilisenseRecord = {
  id: string
  source_type: string
  pep_type?: string
  name: string
  alias_names?: string[]
  date_of_birth?: string[]
  citizenship?: string[]
  positions?: string[]
}

export type PepEntry = ListEntry & { pepType: string | null; positions: string[] }

export type PepVersion = {
  source: 'PEP'
  publishedAt: null
  checksum: string
  fetchedAt: string
  cached: boolean
}

export type DilisenseCacheRecord = {
  queryHash: string
  normalizedName: string
  dobIso: string | null
  entries: PepEntry[]
  checksum: string
  fetchedAt: Date
  expiresAt: Date
}

export type DilisenseCacheAdapter = {
  get(queryHash: string, now: Date): Promise<DilisenseCacheRecord | null>
  set(record: DilisenseCacheRecord): Promise<void>
}

export type PepEntriesOptions = {
  cache?: DilisenseCacheAdapter | null
  now?: Date
  skipCache?: boolean
}

const YEAR_IN_DATE = /\b(1\d{3}|2\d{3})\b/

/// "07/10/1952", "1964-06-19", or "00/00/2019"; only the 4-digit year is compared.
const year = (date: unknown) => {
  if (typeof date !== 'string') return null
  const match = date.match(YEAR_IN_DATE)
  return match ? Number(match[1]) : null
}

const cleanStrings = (values: unknown) =>
  Array.isArray(values)
    ? values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    : []

/// Canonical key for 24-hour Dilisense PEP deduplication: normalized whitespace/case plus UTC YYYY-MM-DD DOB.
export function normalizeDilisenseQuery(name: string, dateOfBirth: Date | null) {
  const normalizedName = name.trim().replace(/\s+/g, ' ').toLowerCase()
  const dobIso = dateOfBirth && !Number.isNaN(dateOfBirth.getTime())
    ? dateOfBirth.toISOString().slice(0, 10)
    : null
  const queryHash = createHash('sha256')
    .update(`${normalizedName}|${dobIso ?? ''}`)
    .digest('hex')
  return { normalizedName, dobIso, queryHash }
}

const prismaCacheAdapter: DilisenseCacheAdapter = {
  async get(queryHash, now) {
    const row = await db.dilisenseCache.findUnique({ where: { queryHash } })
    if (!row || row.expiresAt <= now) return null
    return {
      queryHash: row.queryHash,
      normalizedName: row.normalizedName,
      dobIso: row.dobIso,
      entries: Array.isArray(row.entries) ? (row.entries as unknown as PepEntry[]) : [],
      checksum: row.checksum,
      fetchedAt: row.fetchedAt,
      expiresAt: row.expiresAt,
    }
  },
  async set(record) {
    const entriesJson = JSON.stringify(record.entries)
    await db.$executeRaw`
      INSERT INTO "DilisenseCache" ("queryHash", "normalizedName", "dobIso", "entries", "checksum", "fetchedAt", "expiresAt")
      VALUES (
        ${record.queryHash},
        ${record.normalizedName},
        ${record.dobIso},
        ${entriesJson}::jsonb,
        ${record.checksum},
        ${record.fetchedAt},
        ${record.expiresAt}
      )
      ON CONFLICT ("queryHash") DO UPDATE SET
        "normalizedName" = EXCLUDED."normalizedName",
        "dobIso" = EXCLUDED."dobIso",
        "entries" = EXCLUDED."entries",
        "checksum" = EXCLUDED."checksum",
        "fetchedAt" = EXCLUDED."fetchedAt",
        "expiresAt" = EXCLUDED."expiresAt"
    `
  },
}

function defaultCacheAdapter(): DilisenseCacheAdapter | null {
  if (!process.env.DATABASE_URL) return null
  const candidate = db as unknown as {
    dilisenseCache?: { findUnique?: unknown }
    $executeRaw?: unknown
  } | null
  if (typeof candidate?.dilisenseCache?.findUnique !== 'function' || typeof candidate?.$executeRaw !== 'function') {
    return null
  }
  return prismaCacheAdapter
}

export async function pepEntries(
  name: string,
  dateOfBirth: Date | null,
  fetcher: typeof fetch = fetch,
  options: PepEntriesOptions = {},
): Promise<{ entries: PepEntry[]; version: PepVersion }> {
  const now = options.now ?? new Date()
  const { normalizedName, dobIso, queryHash } = normalizeDilisenseQuery(name, dateOfBirth)
  const cache = options.cache !== undefined ? options.cache : defaultCacheAdapter()

  if (cache && !options.skipCache) {
    const hit = await cache.get(queryHash, now)
    if (hit) {
      return {
        entries: hit.entries,
        version: {
          source: 'PEP' as const,
          publishedAt: null,
          checksum: hit.checksum,
          fetchedAt: hit.fetchedAt.toISOString(),
          cached: true,
        },
      }
    }
  }

  const key = process.env.DILISENSE_API_KEY
  if (!key) throw new Error('DILISENSE_API_KEY must be set to check politically exposed persons')
  const url = new URL('/v1/checkIndividual', API())
  url.searchParams.set('names', name.trim().replace(/\s+/g, ' '))
  if (dobIso) {
    url.searchParams.set('dob', `${dobIso.slice(8, 10)}/${dobIso.slice(5, 7)}/${dobIso.slice(0, 4)}`)
  }
  const response = await fetcher(url, {
    headers: { 'x-api-key': key },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`Dilisense answered HTTP ${response.status}`)
  let body: { timestamp?: unknown; found_records?: unknown }
  try {
    body = (await response.json()) as { timestamp?: unknown; found_records?: unknown }
  } catch {
    throw new Error('Dilisense returned invalid JSON')
  }
  if (!body || typeof body !== 'object' || !Array.isArray(body.found_records)) {
    throw new Error('Dilisense returned an unexpected response payload')
  }
  const rawRecords = body.found_records
  const records = rawRecords.filter(
    (record): record is DilisenseRecord =>
      typeof record === 'object' &&
      record !== null &&
      (record as { source_type?: unknown }).source_type === 'PEP' &&
      typeof (record as { name?: unknown }).name === 'string' &&
      (record as { name: string }).name.trim().length > 0,
  )
  const entries: PepEntry[] = records.map((record) => ({
    list: 'PEP',
    reference: `Dilisense ${String(record.id ?? '')}`,
    kind: 'INDIVIDUAL',
    names: [record.name, ...cleanStrings(record.alias_names)].map((listed) => ({ name: listed, weak: false })),
    birthYears: [...new Set(cleanStrings(record.date_of_birth).map(year).filter((value): value is number => value !== null))],
    nationalities: cleanStrings(record.citizenship),
    listedOn: null,
    pepType: typeof record.pep_type === 'string' ? record.pep_type : null,
    positions: cleanStrings(record.positions).slice(0, 3),
  }))
  const timestamp =
    typeof body?.timestamp === 'string' &&
    body.timestamp.trim().length > 0 &&
    !Number.isNaN(Date.parse(body.timestamp))
      ? body.timestamp
      : now.toISOString()
  const checksum = createHash('sha256').update(JSON.stringify(records)).digest('hex')

  if (cache) {
    try {
      await cache.set({
        queryHash,
        normalizedName,
        dobIso,
        entries,
        checksum,
        fetchedAt: new Date(timestamp),
        expiresAt: new Date(now.getTime() + DILISENSE_CACHE_TTL_MS),
      })
    } catch (error) {
      console.error('DilisenseCache write failed (non-fatal):', error)
    }
  }

  return {
    entries,
    /// What the check was, for the record: when, and a fingerprint of what came back.
    version: {
      source: 'PEP' as const,
      publishedAt: null,
      checksum,
      fetchedAt: timestamp,
      cached: false,
    },
  }
}
