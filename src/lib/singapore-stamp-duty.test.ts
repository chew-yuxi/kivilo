import { describe, expect, it } from 'vitest'
import {
  calculateSingaporeTenancyCosts,
  formatSingaporeBreakdownWhatsApp,
} from './singapore-stamp-duty'

describe('calculateSingaporeTenancyCosts', () => {
  it('computes 0.4% exact duty for standard 24-month lease with 2+1 deposits', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 3500,
      leaseMonths: 24,
      securityDepositMonths: 2,
      advanceRentMonths: 1,
    })

    expect(res.totalRentSgd).toBe(84000)
    expect(res.averageAnnualRentSgd).toBe(42000)
    expect(res.exceedsFourYears).toBe(false)
    expect(res.isExempt).toBe(false)
    expect(res.stampDutySgd).toBe(336)
    expect(res.securityDepositSgd).toBe(7000)
    expect(res.advanceRentSgd).toBe(3500)
    expect(res.totalMoveInCashSgd).toBe(10836)
    expect(res.latePenaltyWithin3MonthsSgd).toBe(336)
    expect(res.latePenaltyAfter3MonthsSgd).toBe(1344)
  })

  it('rounds lease stamp duty down to the nearest dollar per IRAS rule', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 4200,
      leaseMonths: 12,
    })

    // 4200 * 12 = 50,400 -> 0.4% = 201.60 -> rounds down to 201
    expect(res.totalRentSgd).toBe(50400)
    expect(res.rawDutySgd).toBe(201.6)
    expect(res.stampDutySgd).toBe(201)
  })

  it('caps lease duty at 0.4% x 4 x AAR for leases over 4 years (60 months)', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 4000,
      leaseMonths: 60,
    })

    expect(res.exceedsFourYears).toBe(true)
    expect(res.averageAnnualRentSgd).toBe(48000)
    // 0.004 * 4 * 48,000 = 768 (not 0.004 * 240,000 = 960)
    expect(res.stampDutySgd).toBe(768)
  })

  it('exempts leases where Average Annual Rent is S$1,000 or less', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 80,
      leaseMonths: 12,
    })

    expect(res.averageAnnualRentSgd).toBe(960)
    expect(res.isExempt).toBe(true)
    expect(res.stampDutySgd).toBe(0)
    expect(res.latePenaltyWithin3MonthsSgd).toBe(0)
  })

  it('applies S$1 minimum duty when AAR exceeds S$1,000 but raw duty is under S$1', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 100,
      leaseMonths: 1,
    })

    expect(res.averageAnnualRentSgd).toBe(1200)
    expect(res.isExempt).toBe(false)
    expect(res.minimumApplied).toBe(true)
    expect(res.stampDutySgd).toBe(1)
    expect(res.latePenaltyWithin3MonthsSgd).toBe(10)
    expect(res.latePenaltyAfter3MonthsSgd).toBe(25)
  })

  it('includes prorated partial-month rent in both stamp duty and move-in cash', () => {
    const res = calculateSingaporeTenancyCosts({
      monthlyRentSgd: 3100,
      leaseMonths: 12,
      proratedDays: 10,
      daysInPartialMonth: 31,
      securityDepositMonths: 1,
      advanceRentMonths: 1,
    })

    expect(res.proratedRentSgd).toBe(1000)
    expect(res.totalRentSgd).toBe(38200)
    // 38,200 * 0.004 = 152.8 -> rounds down to 152
    expect(res.stampDutySgd).toBe(152)
    expect(res.totalMoveInCashSgd).toBe(3100 + 3100 + 1000 + 152)

    const text = formatSingaporeBreakdownWhatsApp(
      { securityDepositMonths: 1, advanceRentMonths: 1 },
      res,
    )
    expect(text).toContain('IRAS Lease Stamp Duty: S$152')
    expect(text).toContain('Prorated partial month (10/31 days): S$1,000.00')
    expect(text).toContain('within 14 days of signing in Singapore')
  })
})
