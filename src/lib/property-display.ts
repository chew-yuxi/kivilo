import type { PropertyStage } from '@/lib/property-work'

/// Strips redundant country and postcode suffixes (e.g. `, Singapore 322141`)
/// when the street prefix stays clearly identifiable on its own.
export function propertyDisplayAddress(address: string): string {
  const stripped = address
    .replace(/,\s*(?:Singapore(?:\s+\d{5,6})?|Malaysia(?:\s+\d{5})?)$/i, '')
    .trim()
  return stripped.length >= 4 ? stripped : address
}

/// Builds a 2-character architectural monogram from a property address
/// (e.g. "Martin Modern #09-01" -> "MM", "8 Farrer Road, Singapore" -> "FR").
export function propertyMonogram(address: string): string {
  const cleaned = address.replace(/#[\w-]+|\b\d+[A-Za-z]?\b|\b(?:unit|blk|block|no)\b\.?/gi, ' ')
  const words = cleaned.match(/[A-Za-z]+/g) ?? []
  const trailingCountries = new Set(['singapore', 'sg', 'malaysia', 'my'])
  while (words.length > 1 && trailingCountries.has(words[words.length - 1]!.toLowerCase())) {
    words.pop()
  }
  if (words.length >= 2) {
    return `${words[0]![0]}${words[1]![0]}`.toUpperCase()
  }
  if (words.length === 1) {
    const word = words[0]!
    return (word.length >= 2 ? word.slice(0, 2) : word).toUpperCase()
  }
  const digits = (address.match(/[0-9]+/g) ?? []).join('')
  if (digits.length > 0) {
    return digits.length >= 2 ? digits.slice(0, 2) : digits
  }
  return 'K'
}

export type MonogramTone = {
  bg: string
  fg: string
  border: string
}

const LIGHT_MONOGRAM_PALETTE: readonly MonogramTone[] = [
  { bg: '#FDF2F8', fg: '#BE185D', border: 'rgba(190, 24, 93, 0.15)' },
  { bg: '#EEF2FF', fg: '#4338CA', border: 'rgba(67, 56, 202, 0.15)' },
  { bg: '#ECFDF5', fg: '#047857', border: 'rgba(4, 120, 87, 0.15)' },
  { bg: '#FFFBEB', fg: '#B45309', border: 'rgba(180, 83, 9, 0.15)' },
  { bg: '#F0F9FF', fg: '#0369A1', border: 'rgba(3, 105, 161, 0.15)' },
  { bg: '#F5F3FF', fg: '#6D28D9', border: 'rgba(109, 40, 217, 0.15)' },
]

export function propertyMonogramTone(seed: string): MonogramTone {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) & 0x7fffffff
  }
  return LIGHT_MONOGRAM_PALETTE[hash % LIGHT_MONOGRAM_PALETTE.length]!
}

const shortDayMonth = new Intl.DateTimeFormat('en-SG', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Singapore',
})

export function leaseCountdown(
  startIso: string | null,
  endIso: string | null,
  now = new Date(),
): { label: string; urgent: boolean } | null {
  if (!startIso || !endIso) return null
  const start = new Date(startIso)
  const end = new Date(endIso)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null
  if (now.getTime() < start.getTime()) {
    return { label: `Starts ${shortDayMonth.format(start)}`, urgent: false }
  }
  if (now.getTime() >= end.getTime()) {
    return { label: `Ended ${shortDayMonth.format(end)}`, urgent: false }
  }
  const days = Math.floor((end.getTime() - now.getTime()) / 86_400_000)
  if (days === 0) return { label: 'Ends today', urgent: true }
  if (days < 60) {
    return { label: days === 1 ? '1 day left' : `${days} days left`, urgent: days <= 30 }
  }
  const months = Math.floor(days / 30)
  return { label: `${months} mo left`, urgent: false }
}

export function compactStageLabel(stage: PropertyStage, fallback: string): string {
  switch (stage) {
    case 'PRE_LEASE':
      return 'Ready to lease'
    case 'CHECK_IN_IN_PROGRESS':
    case 'CHECK_IN_AWAITING':
      return 'Check-in'
    case 'RUNNING':
      return 'Running'
    case 'CHECK_OUT_DUE':
      return 'Check-out due'
    case 'CHECK_OUT_IN_PROGRESS':
    case 'CHECK_OUT_AWAITING':
      return 'Check-out'
    case 'ENDED':
      return 'Ended'
    default:
      return fallback
  }
}
