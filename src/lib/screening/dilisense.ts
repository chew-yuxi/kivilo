import { createHash } from 'node:crypto'
import type { ListEntry } from './un-list'

/// Politically exposed persons from Dilisense (plans/compliance-pack.md, tested 30 October
/// 2026: every Singapore minister found, common names noisy without a full legal name and
/// date of birth). Only its PEP records are used; sanctions stay on the official lists Kivilo
/// loads itself. Its records go through Kivilo's own matcher like any list entry, so a
/// common name returns the few close matches rather than hundreds.
const API = () => process.env.DILISENSE_BASE_URL ?? 'https://api.dilisense.com'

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

export async function pepEntries(name: string, dateOfBirth: Date | null, fetcher: typeof fetch = fetch) {
  const key = process.env.DILISENSE_API_KEY
  if (!key) throw new Error('DILISENSE_API_KEY must be set to check politically exposed persons')
  const url = new URL('/v1/checkIndividual', API())
  url.searchParams.set('names', name)
  if (dateOfBirth) {
    const iso = dateOfBirth.toISOString()
    url.searchParams.set('dob', `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`)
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
  const rawRecords = Array.isArray(body?.found_records) ? body.found_records : []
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
      : new Date().toISOString()
  return {
    entries,
    /// What the check was, for the record: when, and a fingerprint of what came back.
    version: {
      source: 'PEP' as const,
      publishedAt: null,
      checksum: createHash('sha256').update(JSON.stringify(records)).digest('hex'),
      fetchedAt: timestamp,
    },
  }
}
