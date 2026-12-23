export type SingaporeTenancyCostInput = {
  monthlyRentSgd: number
  leaseMonths: number
  proratedDays?: number
  daysInPartialMonth?: number
  securityDepositMonths?: number
  advanceRentMonths?: number
}

export type SingaporeTenancyCostResult = {
  monthlyRentSgd: number
  leaseMonths: number
  proratedDays: number
  daysInPartialMonth: number
  proratedRentSgd: number
  totalRentSgd: number
  averageAnnualRentSgd: number
  exceedsFourYears: boolean
  isExempt: boolean
  minimumApplied: boolean
  rawDutySgd: number
  stampDutySgd: number
  securityDepositSgd: number
  advanceRentSgd: number
  totalMoveInCashSgd: number
  latePenaltyWithin3MonthsSgd: number
  latePenaltyAfter3MonthsSgd: number
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function sanitizeNonNegative(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, value)
}

/// Calculates Singapore IRAS residential lease stamp duty plus move-in cash breakdown:
/// - Exempt if Average Annual Rent (AAR) <= S$1,000
/// - Lease <= 4 years (48 months): 0.4% of total rent for the lease period
/// - Lease > 4 years or indefinite: 0.4% of 4 x AAR
/// - Rounded down to the nearest dollar, subject to S$1 minimum duty when taxable
/// - Late stamping penalties (after 14 days signed in SG / 30 days overseas):
///   up to 3 months late = max(S$10, 1x duty); over 3 months late = max(S$25, 4x duty).
export function calculateSingaporeTenancyCosts(
  input: SingaporeTenancyCostInput,
): SingaporeTenancyCostResult {
  const monthlyRentSgd = round2(sanitizeNonNegative(input.monthlyRentSgd, 0))
  const leaseMonths = Math.max(1, Math.floor(sanitizeNonNegative(input.leaseMonths, 12)))
  const daysInPartialMonth = Math.min(
    31,
    Math.max(28, Math.floor(sanitizeNonNegative(input.daysInPartialMonth, 30))),
  )
  const proratedDays = Math.min(
    daysInPartialMonth,
    Math.floor(sanitizeNonNegative(input.proratedDays, 0)),
  )
  const securityDepositMonths = sanitizeNonNegative(
    input.securityDepositMonths,
    leaseMonths >= 24 ? 2 : 1,
  )
  const advanceRentMonths = sanitizeNonNegative(input.advanceRentMonths, 1)

  const proratedRentSgd =
    proratedDays > 0 ? round2((monthlyRentSgd * proratedDays) / daysInPartialMonth) : 0
  const totalRentSgd = round2(monthlyRentSgd * leaseMonths + proratedRentSgd)
  const effectiveMonths = leaseMonths + proratedDays / daysInPartialMonth
  const averageAnnualRentSgd =
    effectiveMonths > 0 ? round2((totalRentSgd / effectiveMonths) * 12) : 0

  const exceedsFourYears = effectiveMonths > 48
  const isExempt = monthlyRentSgd <= 0 || averageAnnualRentSgd <= 1000

  let rawDutySgd = 0
  let stampDutySgd = 0
  let minimumApplied = false

  if (!isExempt) {
    rawDutySgd = exceedsFourYears ? 0.004 * (4 * averageAnnualRentSgd) : 0.004 * totalRentSgd
    const floored = Math.floor(rawDutySgd)
    if (floored < 1) {
      stampDutySgd = 1
      minimumApplied = true
    } else {
      stampDutySgd = floored
    }
  }

  const securityDepositSgd = round2(monthlyRentSgd * securityDepositMonths)
  const advanceRentSgd = round2(monthlyRentSgd * advanceRentMonths)
  const totalMoveInCashSgd = round2(
    securityDepositSgd + advanceRentSgd + proratedRentSgd + stampDutySgd,
  )

  const latePenaltyWithin3MonthsSgd = stampDutySgd > 0 ? Math.max(10, stampDutySgd) : 0
  const latePenaltyAfter3MonthsSgd = stampDutySgd > 0 ? Math.max(25, stampDutySgd * 4) : 0

  return {
    monthlyRentSgd,
    leaseMonths,
    proratedDays,
    daysInPartialMonth,
    proratedRentSgd,
    totalRentSgd,
    averageAnnualRentSgd,
    exceedsFourYears,
    isExempt,
    minimumApplied,
    rawDutySgd: round2(rawDutySgd),
    stampDutySgd,
    securityDepositSgd,
    advanceRentSgd,
    totalMoveInCashSgd,
    latePenaltyWithin3MonthsSgd,
    latePenaltyAfter3MonthsSgd,
  }
}

export function formatSgd(amount: number, decimals = 2): string {
  const clean = Number.isFinite(amount) ? amount : 0
  return `S$${clean.toLocaleString('en-SG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`
}

export function formatSingaporeBreakdownWhatsApp(
  input: {
    securityDepositMonths?: number
    advanceRentMonths?: number
  },
  result: SingaporeTenancyCostResult,
): string {
  const secMonths = sanitizeNonNegative(
    input.securityDepositMonths,
    result.leaseMonths >= 24 ? 2 : 1,
  )
  const advMonths = sanitizeNonNegative(input.advanceRentMonths, 1)
  const termText =
    result.proratedDays > 0
      ? `${result.leaseMonths} months + ${result.proratedDays} days`
      : `${result.leaseMonths} months`

  const dutyNote = result.isExempt
    ? 'Exempt (Average Annual Rent <= S$1,000)'
    : result.exceedsFourYears
      ? '0.4% x 4 x Average Annual Rent, rounded down to nearest dollar'
      : '0.4% of total rent, rounded down to nearest dollar'

  const lines = [
    `Singapore Tenancy Stamp Duty & Move-In Summary (${termText}, ${formatSgd(result.monthlyRentSgd)}/month):`,
    `- Total contractual rent: ${formatSgd(result.totalRentSgd)}`,
    `- IRAS Lease Stamp Duty: ${formatSgd(result.stampDutySgd, 0)} (${dutyNote})`,
    `- Security deposit (${secMonths} mo): ${formatSgd(result.securityDepositSgd)}`,
    `- Advance rent (${advMonths} mo): ${formatSgd(result.advanceRentSgd)}`,
    ...(result.proratedRentSgd > 0
      ? [
          `- Prorated partial month (${result.proratedDays}/${result.daysInPartialMonth} days): ${formatSgd(result.proratedRentSgd)}`,
        ]
      : []),
    `Total Move-In Cash (incl. stamp duty): ${formatSgd(result.totalMoveInCashSgd)}`,
    'IRAS deadline: stamp via myTax Portal within 14 days of signing in Singapore (30 days if signed overseas).',
  ]
  return lines.join('\n')
}
