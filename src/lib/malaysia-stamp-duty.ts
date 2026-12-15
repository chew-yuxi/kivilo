export type MalaysiaStampDutyTier = {
  id: 'up-to-1y' | '1-to-3y' | '3-to-5y' | 'over-5y'
  label: string
  minYearsInclusive: number
  maxYearsInclusive: number | null
  ratePer250Rm: number
}

export const MALAYSIA_STAMP_DUTY_TIERS: readonly MalaysiaStampDutyTier[] = [
  {
    id: 'up-to-1y',
    label: 'Up to 1 year',
    minYearsInclusive: 1,
    maxYearsInclusive: 1,
    ratePer250Rm: 1,
  },
  {
    id: '1-to-3y',
    label: 'Over 1 year to 3 years',
    minYearsInclusive: 2,
    maxYearsInclusive: 3,
    ratePer250Rm: 3,
  },
  {
    id: '3-to-5y',
    label: 'Over 3 years to 5 years',
    minYearsInclusive: 4,
    maxYearsInclusive: 5,
    ratePer250Rm: 5,
  },
  {
    id: 'over-5y',
    label: 'Over 5 years or indefinite',
    minYearsInclusive: 6,
    maxYearsInclusive: null,
    ratePer250Rm: 7,
  },
] as const

export type MalaysiaTenancyCostInput = {
  monthlyRentRm: number
  leaseYears: number
  securityDepositMonths?: number
  utilityDepositMonths?: number
  advanceRentMonths?: number
  duplicateCopies?: number
  adminFeeRm?: number
}

export type MalaysiaTenancyCostResult = {
  monthlyRentRm: number
  annualRentRm: number
  leaseYears: number
  tier: MalaysiaStampDutyTier
  chargeableUnits: number
  ratePer250Rm: number
  rawDutyRm: number
  minimumApplied: boolean
  principalStampDutyRm: number
  duplicateCopies: number
  duplicateStampDutyRm: number
  totalStampDutyRm: number
  advanceRentRm: number
  securityDepositRm: number
  utilityDepositRm: number
  adminFeeRm: number
  totalMoveInCashRm: number
  latePenaltyWithin3MonthsRm: number
  latePenaltyAfter3MonthsRm: number
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function sanitizeNonNegative(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, value)
}

export function stampDutyTierForYears(leaseYears: number): MalaysiaStampDutyTier {
  const years = Number.isFinite(leaseYears) && leaseYears > 0 ? leaseYears : 1
  if (years <= 1) return MALAYSIA_STAMP_DUTY_TIERS[0]!
  if (years <= 3) return MALAYSIA_STAMP_DUTY_TIERS[1]!
  if (years <= 5) return MALAYSIA_STAMP_DUTY_TIERS[2]!
  return MALAYSIA_STAMP_DUTY_TIERS[3]!
}

/// Calculates Malaysia tenancy LHDN stamp duty (Stamp Act 1949 First Schedule Item 49(a)
/// as amended by Finance Act 2024 effective 1 Jan 2025: no RM 2,400 annual exemption,
/// RM 10 minimum principal duty) plus standard 2 + 1 + 0.5 move-in cash breakdown.
export function calculateMalaysiaTenancyCosts(
  input: MalaysiaTenancyCostInput,
): MalaysiaTenancyCostResult {
  const monthlyRentRm = round2(sanitizeNonNegative(input.monthlyRentRm, 0))
  const leaseYears =
    typeof input.leaseYears === 'number' && Number.isFinite(input.leaseYears) && input.leaseYears > 0
      ? input.leaseYears
      : 1
  const securityDepositMonths = sanitizeNonNegative(input.securityDepositMonths, 2)
  const utilityDepositMonths = sanitizeNonNegative(input.utilityDepositMonths, 0.5)
  const advanceRentMonths = sanitizeNonNegative(input.advanceRentMonths, 1)
  const duplicateCopies = Math.floor(sanitizeNonNegative(input.duplicateCopies, 1))
  const adminFeeRm = round2(sanitizeNonNegative(input.adminFeeRm, 0))

  const tier = stampDutyTierForYears(leaseYears)
  const annualRentRm = round2(monthlyRentRm * 12)
  const chargeableUnits = annualRentRm > 0 ? Math.ceil(annualRentRm / 250) : 0
  const rawDutyRm = chargeableUnits * tier.ratePer250Rm
  const principalStampDutyRm = annualRentRm > 0 ? Math.max(10, rawDutyRm) : 0
  const minimumApplied = annualRentRm > 0 && rawDutyRm < 10
  const duplicateStampDutyRm = duplicateCopies * 10
  const totalStampDutyRm = principalStampDutyRm + duplicateStampDutyRm

  const advanceRentRm = round2(monthlyRentRm * advanceRentMonths)
  const securityDepositRm = round2(monthlyRentRm * securityDepositMonths)
  const utilityDepositRm = round2(monthlyRentRm * utilityDepositMonths)
  const totalMoveInCashRm = round2(
    advanceRentRm + securityDepositRm + utilityDepositRm + totalStampDutyRm + adminFeeRm,
  )

  const latePenaltyWithin3MonthsRm =
    annualRentRm > 0 ? Math.max(50, round2(principalStampDutyRm * 0.1)) : 0
  const latePenaltyAfter3MonthsRm =
    annualRentRm > 0 ? Math.max(100, round2(principalStampDutyRm * 0.2)) : 0

  return {
    monthlyRentRm,
    annualRentRm,
    leaseYears,
    tier,
    chargeableUnits,
    ratePer250Rm: tier.ratePer250Rm,
    rawDutyRm,
    minimumApplied,
    principalStampDutyRm,
    duplicateCopies,
    duplicateStampDutyRm,
    totalStampDutyRm,
    advanceRentRm,
    securityDepositRm,
    utilityDepositRm,
    adminFeeRm,
    totalMoveInCashRm,
    latePenaltyWithin3MonthsRm,
    latePenaltyAfter3MonthsRm,
  }
}

export function formatRm(amount: number): string {
  const clean = round2(Number.isFinite(amount) ? amount : 0)
  return `RM ${clean.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatMalaysiaBreakdownWhatsApp(
  input: {
    securityDepositMonths?: number
    utilityDepositMonths?: number
    advanceRentMonths?: number
  },
  result: MalaysiaTenancyCostResult,
): string {
  const advMonths = sanitizeNonNegative(input.advanceRentMonths, 1)
  const secMonths = sanitizeNonNegative(input.securityDepositMonths, 2)
  const utilMonths = sanitizeNonNegative(input.utilityDepositMonths, 0.5)
  const yearLabel =
    result.leaseYears >= 6
      ? 'Over 5 years'
      : `${result.leaseYears} ${result.leaseYears === 1 ? 'year' : 'years'}`

  const lines = [
    `Malaysia Tenancy Move-In Cost Breakdown (${yearLabel}, ${formatRm(result.monthlyRentRm)}/month):`,
    `- Annual rent (x12): ${formatRm(result.annualRentRm)} (${result.chargeableUnits} chargeable RM 250 units @ RM ${result.ratePer250Rm}/unit)`,
    `- LHDN principal stamp duty (Item 49(a)): ${formatRm(result.principalStampDutyRm)}${result.minimumApplied ? ' (RM 10 minimum duty)' : ''}`,
    ...(result.duplicateCopies > 0
      ? [
          `- Duplicate copies (${result.duplicateCopies} x RM 10): ${formatRm(result.duplicateStampDutyRm)}`,
        ]
      : []),
    `- Advance rental (${advMonths} mo): ${formatRm(result.advanceRentRm)}`,
    `- Security deposit (${secMonths} mo): ${formatRm(result.securityDepositRm)}`,
    `- Utility deposit (${utilMonths} mo): ${formatRm(result.utilityDepositRm)}`,
    ...(result.adminFeeRm > 0 ? [`- Agreement & admin fee: ${formatRm(result.adminFeeRm)}`] : []),
    `Total LHDN Stamp Duty: ${formatRm(result.totalStampDutyRm)}`,
    `Total Move-In Payable: ${formatRm(result.totalMoveInCashRm)}`,
    'Note: Finance Act 2024 removed the RM 2,400 annual rent exemption from 1 Jan 2025. Stamp via LHDN STAMPS within 30 days of signing.',
  ]
  return lines.join('\n')
}
