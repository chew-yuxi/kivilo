'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { WhatsAppIcon } from '../icons'
import {
  calculateSingaporeTenancyCosts,
  formatSgd,
  formatSingaporeBreakdownWhatsApp,
} from '../../../src/lib/singapore-stamp-duty'
import styles from '../../app/(resources)/tools/tools.module.css'

const RENT_PRESETS = [2800, 3500, 4500, 6000, 8500] as const

const TERM_OPTIONS = [
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months (1 yr)' },
  { months: 18, label: '18 months' },
  { months: 24, label: '24 months (2 yrs)' },
  { months: 36, label: '36 months (3 yrs)' },
  { months: 60, label: 'Over 4 yrs (5 yrs)' },
] as const

const DEPOSIT_PRESETS = [
  { id: 'sg-2yr', label: '2 mo deposit + 1 mo advance (2-yr norm)', security: 2, advance: 1 },
  { id: 'sg-1yr', label: '1 mo deposit + 1 mo advance (1-yr norm)', security: 1, advance: 1 },
  { id: 'deposit-only', label: '1 mo deposit only (excl. advance)', security: 1, advance: 0 },
] as const

const MONTH_DAYS = [28, 30, 31] as const

export function SingaporeStampDutyTool() {
  const [monthlyRentText, setMonthlyRentText] = useState('3500')
  const [leaseMonths, setLeaseMonths] = useState<number>(24)
  const [depositId, setDepositId] = useState<(typeof DEPOSIT_PRESETS)[number]['id']>('sg-2yr')
  const [proratedDaysText, setProratedDaysText] = useState('0')
  const [daysInPartialMonth, setDaysInPartialMonth] = useState<number>(30)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)

  const depositPreset =
    DEPOSIT_PRESETS.find((item) => item.id === depositId) ?? DEPOSIT_PRESETS[0]!

  const monthlyRentSgd = Number(monthlyRentText) || 0
  const proratedDays = Number(proratedDaysText) || 0

  function selectLeaseMonths(months: number) {
    setLeaseMonths(months)
    if (months >= 24 && depositId === 'sg-1yr') {
      setDepositId('sg-2yr')
    } else if (months < 24 && depositId === 'sg-2yr') {
      setDepositId('sg-1yr')
    }
  }

  const result = useMemo(
    () =>
      calculateSingaporeTenancyCosts({
        monthlyRentSgd,
        leaseMonths,
        proratedDays,
        daysInPartialMonth,
        securityDepositMonths: depositPreset.security,
        advanceRentMonths: depositPreset.advance,
      }),
    [daysInPartialMonth, depositPreset, leaseMonths, monthlyRentSgd, proratedDays],
  )

  const breakdownText = useMemo(
    () =>
      formatSingaporeBreakdownWhatsApp(
        {
          securityDepositMonths: depositPreset.security,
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
      <section className={styles.tray} aria-label="Singapore tenancy and IRAS stamp duty inputs">
        <div className={styles.controlGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="sg-monthly-rent" className={styles.fieldLabel}>
              1. Monthly rental (S$)
            </label>
            <input
              id="sg-monthly-rent"
              type="number"
              min={0}
              max={500000}
              step={50}
              className={styles.input}
              value={monthlyRentText}
              onChange={(event) => setMonthlyRentText(event.target.value)}
            />
            <div className={styles.pillGroup} role="group" aria-label="Quick monthly rent presets">
              {RENT_PRESETS.map((preset) => {
                const active = monthlyRentSgd === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setMonthlyRentText(String(preset))}
                  >
                    S${preset.toLocaleString('en-SG')}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>2. Lease duration (IRAS Lease Duty)</span>
            <div className={styles.pillGroup} role="group" aria-label="Lease duration">
              {TERM_OPTIONS.map((option) => {
                const active = leaseMonths === option.months
                return (
                  <button
                    key={option.months}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => selectLeaseMonths(option.months)}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>
              {result.exceedsFourYears
                ? 'Leases exceeding 4 years are taxed at 0.4% of 4 x Average Annual Rent.'
                : 'Leases up to 4 years are taxed at 0.4% of total rent, rounded down to the nearest dollar.'}
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <span className={styles.fieldLabel}>3. Deposit &amp; advance rent structure</span>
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
              In Singapore, good-faith booking deposit (LOI) normally converts into the first month’s advance rent or security deposit on TA signing.
            </span>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="sg-prorated-days" className={styles.fieldLabel}>
              4. Optional odd partial-month days (mid-month move-in)
            </label>
            <input
              id="sg-prorated-days"
              type="number"
              min={0}
              max={31}
              step={1}
              className={styles.input}
              value={proratedDaysText}
              onChange={(event) => setProratedDaysText(event.target.value)}
            />
            <div className={styles.pillGroup} role="group" aria-label="Days in partial month">
              {MONTH_DAYS.map((days) => {
                const active = daysInPartialMonth === days
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.choiceBtn} ${active ? styles.choiceBtnActive : ''}`}
                    onClick={() => setDaysInPartialMonth(days)}
                  >
                    {days}-day month
                  </button>
                )
              })}
            </div>
            <span className={styles.fieldHint}>
              {result.proratedRentSgd > 0
                ? `Prorated rent added: ${formatSgd(result.proratedRentSgd)} (${result.proratedDays}/${result.daysInPartialMonth} days).`
                : 'Leave at 0 for whole-month leases.'}
            </span>
          </div>
        </div>
      </section>

      <section className={styles.darkConsole} aria-label="Calculated IRAS stamp duty and move-in cash">
        <div className={styles.consoleTop}>
          <span className={styles.consoleTitle}>
            IRAS Lease Stamp Duty &amp; Move-In Summary ({leaseMonths} months
            {result.proratedDays > 0 ? ` + ${result.proratedDays} days` : ''})
          </span>
          <span className={styles.consoleMeta}>
            Total rent: {formatSgd(result.totalRentSgd)}
          </span>
        </div>

        <div className={styles.consoleMetricsGrid}>
          <div className={styles.consoleMetricCard}>
            <p className={styles.consoleMetricLabel}>IRAS Lease Stamp Duty</p>
            <p className={styles.consoleMetricValue}>{formatSgd(result.stampDutySgd, 0)}</p>
            <p className={styles.consoleMetricSub}>
              {result.isExempt
                ? 'Exempt (Average Annual Rent <= S$1,000)'
                : result.minimumApplied
                  ? 'Minimum S$1 duty applied (raw 0.4% under S$1)'
                  : `Raw 0.4% = ${formatSgd(result.rawDutySgd)}, rounded down to nearest dollar`}
            </p>
          </div>
          <div className={styles.consoleMetricCard}>
            <p className={styles.consoleMetricLabel}>Total move-in cash needed</p>
            <p className={styles.consoleMetricValue}>{formatSgd(result.totalMoveInCashSgd)}</p>
            <p className={styles.consoleMetricSub}>
              Deposit {formatSgd(result.securityDepositSgd)} + Advance {formatSgd(result.advanceRentSgd)}
              {result.proratedRentSgd > 0 ? ` + Prorated ${formatSgd(result.proratedRentSgd)}` : ''} + Duty {formatSgd(result.stampDutySgd, 0)}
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
          <Link href="/tools/cea-cdd-pmlpftf-checklist" className={styles.darkGhostBtn}>
            Check CEA &amp; CDD forms
          </Link>
        </div>

        {copyError && (
          <p className={styles.darkCopyFallback} role="alert">
            {copyError}
          </p>
        )}
      </section>

      <section className={styles.tray} style={{ marginTop: 20 }} aria-labelledby="iras-rules-title">
        <h2 id="iras-rules-title" style={{ fontSize: 18, fontWeight: 750 }}>
          IRAS Singapore tenancy stamp duty rules &amp; deadlines
        </h2>
        <div className={styles.scheduleTableWrap}>
          <table className={styles.scheduleTable}>
            <thead>
              <tr>
                <th>Scenario</th>
                <th>IRAS formula / statutory rule</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Average Annual Rent (AAR) &lt;= S$1,000</td>
                <td>Exempt (S$0)</td>
              </tr>
              <tr>
                <td>Lease period up to 4 years</td>
                <td>0.4% of total contractual (or market) rent, rounded down to nearest dollar (min S$1)</td>
              </tr>
              <tr>
                <td>Lease period exceeding 4 years or indefinite</td>
                <td>0.4% of 4 x Average Annual Rent, rounded down to nearest dollar</td>
              </tr>
              <tr>
                <td>Stamping deadline</td>
                <td>14 days from signing in Singapore (30 days from receipt if signed overseas)</td>
              </tr>
              <tr>
                <td>Late stamping penalty (up to 3 months late)</td>
                <td>{formatSgd(result.latePenaltyWithin3MonthsSgd, 0)} (max of S$10 or 1x duty)</td>
              </tr>
              <tr>
                <td>Late stamping penalty (over 3 months late)</td>
                <td>{formatSgd(result.latePenaltyAfter3MonthsSgd, 0)} (max of S$25 or 4x duty)</td>
              </tr>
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
              <strong>Who pays stamp duty?</strong> By default in Singapore, the tenant pays IRAS tenancy stamp duty via myTax Portal (e-Stamping) unless the signed Tenancy Agreement states otherwise.
            </span>
          </div>
          <div className={styles.complianceItem}>
            <span className={styles.complianceCheck} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <span>
              <strong>Keep the Stamp Certificate with the TA:</strong> An unstamped Tenancy Agreement cannot normally be admitted as evidence in Singapore courts. Upload both the signed TA and IRAS Stamp Certificate into the tenancy vault.
            </span>
          </div>
        </div>
        <p className={styles.disclaimer}>
          Practical estimation guide based on IRAS Singapore Lease Duty rules (not formal tax or legal advice). Confirm final assessment on{' '}
          <a
            href="https://www.iras.gov.sg/taxes/stamp-duty/for-property/renting-a-property"
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: 'underline' }}
          >
            IRAS e-Stamping
          </a>
          .
        </p>
      </section>

      <section className={styles.ctaBanner} aria-labelledby="sg-duty-kivilo-cta">
        <div>
          <h2 id="sg-duty-kivilo-cta">Turn your signed TA into CEA forms and a check-in report in minutes</h2>
          <p>
            Share your Tenancy Agreement PDF from OneDrive or WhatsApp straight into Kivilo to populate lease dates, generate CEA Forms 3/4/7/8, Annex A and PMLPFTF CDD PDFs, and run offline room-by-room photo handovers.
          </p>
        </div>
        <a href="https://my.kivilo.app/login" className={styles.primaryBtn}>
          Start free on Kivilo
        </a>
      </section>
    </div>
  )
}
