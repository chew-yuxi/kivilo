import { describe, expect, it } from 'vitest'
import {
  leaseCountdown,
  propertyDisplayAddress,
  propertyMonogram,
  propertyMonogramTone,
} from '@/lib/property-display'

describe('property display helpers', () => {
  it('strips trailing country and postcode while keeping street-first addresses intact', () => {
    expect(propertyDisplayAddress('#09-01, 2 Martin Place, Singapore 237988')).toBe('#09-01, 2 Martin Place')
    expect(propertyDisplayAddress('A-12-3, Jalan Ampang, Malaysia 50450')).toBe('A-12-3, Jalan Ampang')
    expect(propertyDisplayAddress('8 Farrer Road')).toBe('8 Farrer Road')
  })

  it('builds 2-character monograms ignoring unit numbers, block prefixes, and country suffixes', () => {
    expect(propertyMonogram('Martin Modern #09-01')).toBe('MM')
    expect(propertyMonogram('8 Farrer Road, Singapore')).toBe('FR')
    expect(propertyMonogram('Blk 123B Tampines Street 11')).toBe('TS')
    expect(propertyMonogram('#12-34')).toBe('12')
  })

  it('returns deterministic light tones per seed', () => {
    expect(propertyMonogramTone('prop-1|Martin Modern')).toEqual(propertyMonogramTone('prop-1|Martin Modern'))
  })

  it('formats tabular lease countdowns with urgent threshold at 30 days', () => {
    const now = new Date('2026-12-12T00:00:00Z')
    expect(leaseCountdown('2026-01-01T00:00:00Z', '2026-12-26T00:00:00Z', now)).toEqual({
      label: '14 days left',
      urgent: true,
    })
    expect(leaseCountdown('2026-01-01T00:00:00Z', '2027-01-25T00:00:00Z', now)).toEqual({
      label: '44 days left',
      urgent: false,
    })
    expect(leaseCountdown('2026-01-01T00:00:00Z', '2027-08-12T00:00:00Z', now)).toEqual({
      label: '8 mo left',
      urgent: false,
    })
    expect(leaseCountdown(null, null, now)).toBeNull()
  })
})
