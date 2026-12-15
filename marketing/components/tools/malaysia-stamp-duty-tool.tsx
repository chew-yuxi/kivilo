'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { WhatsAppIcon } from '../icons'
import {
  MALAYSIA_STAMP_DUTY_TIERS,
  calculateMalaysiaTenancyCosts,
  formatMalaysiaBreakdownWhatsApp,
  formatRm,
} from '../../../src/lib/malaysia-stamp-duty'
import styles from '../../app/(resources)/tools/tools.module.css'

const RENT_PRESETS = [1800, 2400, 3500, 5000, 8000] as const

const TERM_OPTIONS = [
  { years: 1, label: '1 year' },
  { years: 2, label: '2 years' },
  { years: 3, label: '3 years' },
  { years: 4, label: '4 to 5 years' },
  { years: 6, label: 'Over 5 years' },
] as const

const DEPOSIT_PRESETS = [
  { id: 'standard', label: '2 + 1 + 0.5 (KL standard)', security: 2, advance: 1, utility: 0.5 },
  { id: 'full-util', label: '2 + 1 + 1 (1 mo utility)', security: 2, advance: 1, utility: 1 },
  { id: 'short-let', label: '1 + 1 + 0.5 (1 mo security)', security: 1, advance: 1, utility: 0.5 },
] as const

const COPY_OPTIONS = [0, 1, 2] as const

export function MalaysiaStampDutyTool() {
  const [monthlyRentText, setMonthlyRentText] = useState('2400')
  const [leaseYears, setLeaseYears] = useState<number>(2)
  const [depositId, setDepositId] = useState<(typeof DEPOSIT_PRESETS)[number]['id']>('standard')
  const [duplicateCopies, setDuplicateCopies] = useState<number>(1)
  const [adminFeeText, setAdminFeeText] = useState('0')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const depositPreset =
    DEPOSIT_PRESETS.find((item) => item.id === depositId) ?? DEPOSIT_PRESETS[0]!

  const monthlyRentRm = Number(monthlyRentText) || 0
  const adminFeeRm = Number(adminFeeText) || 0

  const result = useMemo(
    () =>
      calculateMalaysiaTenancyCosts({
        monthlyRentRm,
        leaseYears,
        securityDepositMonths: depositPreset.security,
        utilityDepositMonths: depositPreset.utility,
        advanceRentMonths: depositPreset.advance,
        duplicateCopies,
        adminFeeRm,
      }),
    [adminFeeRm, depositPreset, duplicateCopies, leaseYears, monthlyRentRm],
  )

  const breakdownText = useMemo(
    () =>
      formatMalaysiaBreakdownWhatsApp(
        {
          securityDepositMonths: depositPreset.security,
          utilityDepositMonths: depositPreset.utility,
          advanceRentMonths: depositPreset.advance,
        },
        result,
      ),
    [depositPreset, result],
  )

  async function copyBreakdown() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(breakdownText)
      setCopyError(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      setCopied(false)
      setCopyError(
        'Clipboard access was blocked by your browser. Select the breakdown inside the dark box above and copy it manually.',
      )
    }
  }

  return (
    <div>
      <section className={styles.tray} aria-label="Malaysia tenancy and stamp duty inputs">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="my-monthly-rent" className={styles.fieldLabel}>
              1. Monthly rental (RM)
            </label>
            <input
              id="my-monthly-rent"
              type="number"
              min={0}
              max={1000000}
              step={50}
              className={styles.input}
              value={monthlyRentText}
              onChange={(event) => setMonthlyRentText(event.target.value)}
            />
            <div className={styles.pillGroup} role="group" aria-label="Quick monthly rent presets">
              {RENT_PRESETS.map((preset) => {
                const active = monthlyRentRm === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setMonthlyRentText(String(preset))}
                  >
                    RM {preset.toLocaleString('en-US')}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>2. Tenancy period (Stamp Act Item 49(a))</span>
            <div className={styles.pillGroup} role="group" aria-label="Tenancy duration">
              {TERM_OPTIONS.map((option) => {
                const active = leaseYears === option.years
                return (
                  <button
                    key={option.years}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setLeaseYears(option.years)}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>
              Current rate tier: RM {result.ratePer250Rm} for every RM 250 (or part) of annual rent
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>3. Deposit structure</span>
            <div className={styles.pillGroup} role="group" aria-label="Deposit structure">
              {DEPOSIT_PRESETS.map((preset) => {
                const active = depositId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setDepositId(preset.id)}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>
              Security deposit + 1st month advance rent + TNB / Air Selangor / Indah Water utility deposit
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>4. Stamped duplicate copies &amp; admin fee</span>
            <div className={styles.pillGroup} role="group" aria-label="Duplicate stamped copies">
              {COPY_OPTIONS.map((count) => {
                const active = duplicateCopies === count
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setDuplicateCopies(count)}
                  >
                    {count === 0
                      ? '0 duplicates'
                      : `${count} duplicate ${count === 1 ? 'copy' : 'copies'} (RM ${count * 10})`}
                  </button>
                )
              })}
            </div>
            <label htmlFor="my-admin-fee" className={styles.fieldHint}>
              Optional tenancy agreement / runner fee (RM):
            </label>
            <input
              id="my-admin-fee"
              type="number"
              min={0}
              max={50000}
              step={10}
              className={styles.input}
              value={adminFeeText}
              onChange={(event) => setAdminFeeText(event.target.value)}
            />
          </div>
        </div>
      </section>

      <section className={styles.darkConsole} aria-label="Calculated LHDN stamp duty and move-in total">
        <div className={styles.consoleTop}>
          <span className={styles.consoleTitle}>
            LHDN Stamp Duty &amp; Move-In Summary ({result.tier.label})
          </span>
          <span className={styles.consoleMeta}>
            Annual rent: {formatRm(result.annualRentRm)} ({result.chargeableUnits} units)
          </span>
        </div>

        <div className={styles.consoleMetricsGrid}>
          <div className={styles.consoleMetricCard}>
            <p className={styles.consoleMetricLabel}>Total LHDN stamp duty</p>
            <p className={styles.consoleMetricValue}>{formatRm(result.totalStampDutyRm)}</p>
            <p className={styles.consoleMetricSub}>
              Principal {formatRm(result.principalStampDutyRm)} + {duplicateCopies} duplicate{' '}
              {duplicateCopies === 1 ? 'copy' : 'copies'} ({formatRm(result.duplicateStampDutyRm)})
            </p>
          </div>
          <div className={styles.consoleMetricCard}>
            <p className={styles.consoleMetricLabel}>Total move-in cash needed</p>
            <p className={styles.consoleMetricValue}>{formatRm(result.totalMoveInCashRm)}</p>
            <p className={styles.consoleMetricSub}>
              Security {formatRm(result.securityDepositRm)} + Advance {formatRm(result.advanceRentRm)} + Utility {formatRm(result.utilityDepositRm)}
            </p>
          </div>
        </div>

        <pre className={styles.consoleOutput}>{breakdownText}</pre>

        <div className={styles.consoleActions}>
          <button type="button" className={styles.primaryBtn} onClick={copyBreakdown}>
            {copied ? 'Copied breakdown' : 'Copy breakdown'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(breakdownText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.darkWhatsappBtn}
          >
            <WhatsAppIcon />
            <span>Share on WhatsApp</span>
          </a>
          <Link
            href="/guides/malaysia-rental-handover-checklist-guide"
            className={styles.darkGhostBtn}
          >
            Read Malaysia handover guide
          </Link>
        </div>

        {copyError && (
          <p className={styles.darkCopyFallback} role="alert">
            {copyError}
          </p>
        )}
      </section>

      <section className={styles.tray} style={{ marginTop: 20 }} aria-labelledby="lhdn-rules-title">
        <h2 id="lhdn-rules-title" style={{ fontSize: 18, fontWeight: 750 }}>
          2025/2026 LHDN Stamp Act 1949 (Item 49(a)) schedule and rules
        </h2>
        <div className={styles.scheduleTableWrap}>
          <table className={styles.scheduleTable}>
            <thead>
              <tr>
                <th>Tenancy duration</th>
                <th>Formula per RM 250 (or part) of annual rent</th>
              </tr>
            </thead>
            <tbody>
              {MALAYSIA_STAMP_DUTY_TIERS.map((tier) => (
                <tr key={tier.id}>
                  <td>{tier.label}</td>
                  <td>RM {tier.ratePer250Rm.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.checklistGrid}>
          <div className={styles.complianceItem}>
            <span className={styles.complianceCheck} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <span>
              <strong>RM 2,400 exemption removed (1 Jan 2025):</strong> Finance Act 2024 removed the historic exemption on the first RM 2,400 of annual rent. Stamp duty applies on full annual rent, subject to an RM 10.00 minimum principal duty.
            </span>
          </div>
          <div className={styles.complianceItem}>
            <span className={styles.complianceCheck} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <span>
              <strong>30-day STAMPS deadline:</strong> Unstamped agreements signed within 30 days carry no late penalty. Late stamping carries {formatRm(result.latePenaltyWithin3MonthsRm)} (within 3 months) or {formatRm(result.latePenaltyAfter3MonthsRm)} (after 3 months) for this agreement.
            </span>
          </div>
        </div>
        <p className={styles.disclaimer}>
          General estimation guide for Malaysia residential tenancies based on Stamp Act 1949 First Schedule Item 49(a) and Finance Act 2024 updates (not formal tax or legal advice). Confirm final assessment inside LHDN STAMPS before payment.
        </p>
      </section>

      <section className={styles.ctaBanner} aria-labelledby="my-duty-kivilo-cta">
        <div>
          <h2 id="my-duty-kivilo-cta">Lock day-one condition before collecting the 2 + 1 + 0.5 deposit</h2>
          <p>
            Run Malaysia room-by-room check-in reports in MYR, log TNB / Air Selangor / Indah Water meters, track tenancy repairs, and stage empty rooms in Kivilo.
          </p>
        </div>
        <Link href="/guides/malaysia-rental-handover-checklist-guide" className={styles.primaryBtn}>
          Malaysia handover checklist
        </Link>
      </section>
    </div>
  )
}
