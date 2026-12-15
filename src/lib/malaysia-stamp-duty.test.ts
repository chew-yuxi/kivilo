import { describe, expect, it } from 'vitest'
import {
  calculateMalaysiaTenancyCosts,
  formatMalaysiaBreakdownWhatsApp,
  formatRm,
} from '@/lib/malaysia-stamp-duty'

describe('calculateMalaysiaTenancyCosts (Finance Act 2024 Item 49(a), post 1 Jan 2025)', () => {
  it('calculates stamp duty across all 4 duration tiers without old RM 2,400 exemption', () => {
    const oneYear = calculateMalaysiaTenancyCosts({
      monthlyRentRm: 2400,
      leaseYears: 1,
      duplicateCopies: 1,
    })
    expect(oneYear.annualRentRm).toBe(28800)
    expect(oneYear.chargeableUnits).toBe(116)
    expect(oneYear.ratePer250Rm).toBe(1)
    expect(oneYear.principalStampDutyRm).toBe(116)
    expect(oneYear.duplicateStampDutyRm).toBe(10)
    expect(oneYear.totalStampDutyRm).toBe(126)
    expect(oneYear.advanceRentRm).toBe(2400)
    expect(oneYear.securityDepositRm).toBe(4800)
    expect(oneYear.utilityDepositRm).toBe(1200)
    expect(oneYear.totalMoveInCashRm).toBe(8526)

    const twoYear = calculateMalaysiaTenancyCosts({
      monthlyRentRm: 2400,
      leaseYears: 2,
      duplicateCopies: 1,
    })
    expect(twoYear.ratePer250Rm).toBe(3)
    expect(twoYear.principalStampDutyRm).toBe(348)
    expect(twoYear.totalStampDutyRm).toBe(358)

    const fourYear = calculateMalaysiaTenancyCosts({
      monthlyRentRm: 3500,
      leaseYears: 4,
      duplicateCopies: 0,
    })
    expect(fourYear.annualRentRm).toBe(42000)
    expect(fourYear.chargeableUnits).toBe(168)
    expect(fourYear.ratePer250Rm).toBe(5)
    expect(fourYear.principalStampDutyRm).toBe(840)

    const sixYear = calculateMalaysiaTenancyCosts({
      monthlyRentRm: 2000,
      leaseYears: 6,
      duplicateCopies: 0,
    })
    expect(sixYear.annualRentRm).toBe(24000)
    expect(sixYear.chargeableUnits).toBe(96)
    expect(sixYear.ratePer250Rm).toBe(7)
    expect(sixYear.principalStampDutyRm).toBe(672)
  })

  it('applies RM 10 minimum principal duty, late penalty floors, and clean WhatsApp output', () => {
    const lowRent = calculateMalaysiaTenancyCosts({
      monthlyRentRm: 100,
      leaseYears: 1,
      duplicateCopies: 1,
      adminFeeRm: 50,
    })
    expect(lowRent.rawDutyRm).toBe(5)
    expect(lowRent.minimumApplied).toBe(true)
    expect(lowRent.principalStampDutyRm).toBe(10)
    expect(lowRent.totalStampDutyRm).toBe(20)
    expect(lowRent.latePenaltyWithin3MonthsRm).toBe(50)
    expect(lowRent.latePenaltyAfter3MonthsRm).toBe(100)
    expect(lowRent.totalMoveInCashRm).toBe(100 + 200 + 50 + 20 + 50)

    const msg = formatMalaysiaBreakdownWhatsApp(
      { securityDepositMonths: 2, utilityDepositMonths: 0.5, advanceRentMonths: 1 },
      lowRent,
    )
    expect(msg).toContain(formatRm(lowRent.totalStampDutyRm))
    expect(msg).toContain('Finance Act 2024 removed the RM 2,400 annual rent exemption')
    expect(msg).not.toMatch(/[\u2014\u2013\u00b7]/)
    expect(msg).not.toContain('--')
  })
})
