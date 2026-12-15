'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  type BillingCurrency,
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  FREE_DAILY_LISTING_COPIES,
  FREE_MONTHLY_STAGINGS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_MYR,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_MYR_PER_SEAT,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_MYR_PER_SEAT,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
  formatBillingAmount,
} from '../../src/lib/plan-limits'
import { AppInstallTrigger } from './app-install-drawer'
import styles from '../app/landing.module.css'

type BillingInterval = 'monthly' | 'yearly'

const starterPack = STAGING_CREDIT_PACKS.CREDITS_10
const unitPack = STAGING_CREDIT_PACKS.CREDITS_25

function CheckIcon({ dark = false }: { dark?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke={dark ? '#f472b6' : '#db2777'}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={styles.planCheckIcon}
    >
      <path d="M16.5 5.5 8 14l-4-4" />
    </svg>
  )
}

export function PricingShowcase() {
  const [interval, setInterval] = useState<BillingInterval>('monthly')
  const [currency, setCurrency] = useState<BillingCurrency>('SGD')

  const isYearly = interval === 'yearly'
  const isMyr = currency === 'MYR'

  const proMonthly = isMyr ? PRO_PRICE_MYR_PER_SEAT : PRO_PRICE_SGD_PER_SEAT
  const proYearlyEquiv = isMyr
    ? PRO_ANNUAL_MONTHLY_EQUIVALENT_MYR
    : PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD
  const proYearlyTotal = isMyr
    ? PRO_ANNUAL_PRICE_MYR_PER_SEAT
    : PRO_ANNUAL_PRICE_SGD_PER_SEAT

  const displayProPrice = isYearly ? proYearlyEquiv : proMonthly
  const annualSaving = proMonthly * 12 - proYearlyTotal
  const perCredit = displayProPrice / PRO_MONTHLY_STAGINGS

  const starterTotal = isMyr ? starterPack.priceMyr : starterPack.priceSgd
  const starterPerCredit = isMyr ? starterPack.pricePerCreditMyr : starterPack.pricePerCreditSgd
  const unitTotal = isMyr ? unitPack.priceMyr : unitPack.priceSgd
  const unitPerCredit = isMyr ? unitPack.pricePerCreditMyr : unitPack.pricePerCreditSgd

  return (
    <section id="pricing" className={styles.pricingBand} aria-labelledby="pricing-title">
      <div className={styles.pricingIntro}>
        <h2 id="pricing-title">Simple, transparent pricing.</h2>
        <p>Start free. Landlords and tenants never pay.</p>

        <div className={styles.pricingControls}>
          <div className={styles.segmentControl} role="group" aria-label="Billing period">
            <button
              type="button"
              className={`${styles.segmentBtn} ${!isYearly ? styles.segmentBtnActive : ''}`}
              aria-pressed={!isYearly}
              onClick={() => setInterval('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`${styles.segmentBtn} ${isYearly ? styles.segmentBtnActive : ''}`}
              aria-pressed={isYearly}
              onClick={() => setInterval('yearly')}
            >
              <span>Yearly</span>
              <span className={styles.saveBadge}>Save 20%</span>
            </button>
          </div>

          <div className={styles.segmentControl} role="group" aria-label="Billing currency">
            <button
              type="button"
              className={`${styles.segmentBtn} ${!isMyr ? styles.segmentBtnActive : ''}`}
              aria-pressed={!isMyr}
              onClick={() => setCurrency('SGD')}
            >
              SGD (SG)
            </button>
            <button
              type="button"
              className={`${styles.segmentBtn} ${isMyr ? styles.segmentBtnActive : ''}`}
              aria-pressed={isMyr}
              onClick={() => setCurrency('MYR')}
            >
              MYR (MY)
            </button>
          </div>
        </div>
      </div>

      <div className={styles.pricingGrid}>
        <article className={styles.planCard}>
          <h3 className={styles.planName}>Free</h3>
          <p className={styles.planPrice}>
            {isMyr ? 'RM 0' : 'S$0'} <span>forever</span>
          </p>
          <p className={styles.planTagline}>Real tenancies, signed PDFs, no card needed.</p>
          <ul className={styles.planFeatures}>
            <li>
              <CheckIcon />
              <span>{FREE_ACTIVE_PROPERTIES} active properties</span>
            </li>
            <li>
              <CheckIcon />
              <span>{FREE_MONTHLY_STAGINGS} one-time trial staging credits (try 2K HD or a 3-room batch)</span>
            </li>
            <li>
              <CheckIcon />
              <span>Unlimited free HDR lighting polish</span>
            </li>
            <li>
              <CheckIcon />
              <span>{FREE_DAILY_LISTING_COPIES} verified listing copies/day &amp; {FREE_CLIENT_CHECKS} CEA client checks</span>
            </li>
            <li>
              <CheckIcon />
              <span>1 GB storage &amp; offline photo queue</span>
            </li>
          </ul>
          <a href="https://my.kivilo.app/login" className={styles.secondaryButton}>
            Start free on web
          </a>
          <p className={styles.planSubLink}>
            <span>Also on iPhone &amp; Android.</span>{' '}
            <AppInstallTrigger>Get the mobile app</AppInstallTrigger>
          </p>
        </article>

        <article className={`${styles.planCard} ${styles.planPro}`}>
          <div className={styles.planHeadRow}>
            <h3 className={styles.planName}>Pro</h3>
            <span className={styles.proBadge}>Most popular</span>
          </div>
          <p className={styles.planPrice}>
            {formatBillingAmount(displayProPrice, currency)}{' '}
            <span>/ month per seat</span>
          </p>
          <p className={styles.planAnnualNote}>
            {isYearly
              ? `Billed ${formatBillingAmount(proYearlyTotal, currency)}/seat/year (save ${formatBillingAmount(annualSaving, currency)}/year)`
              : `Or ${formatBillingAmount(proYearlyEquiv, currency)}/mo billed yearly (${formatBillingAmount(proYearlyTotal, currency)}/seat/year)`}
          </p>
          <p className={styles.planTagline}>Everything for an active rental and staging portfolio.</p>
          <ul className={styles.planFeatures}>
            <li>
              <CheckIcon dark />
              <span>Unlimited active properties &amp; renewals</span>
            </li>
            <li>
              <CheckIcon dark />
              <span>
                <strong>{PRO_MONTHLY_STAGINGS} monthly staging credits</strong> ({formatBillingAmount(perCredit, currency)}{' '}
                each; 1 credit Standard, 2 credits 2K HD)
              </span>
            </li>
            <li>
              <CheckIcon dark />
              <span>30-photo Drop &amp; Go batches &amp; 60-second room walkthrough videos</span>
            </li>
            <li>
              <CheckIcon dark />
              <span>Unlimited verified SG &amp; MY listing copy &amp; CEA client checks</span>
            </li>
            <li>
              <CheckIcon dark />
              <span>50 GB storage per seat &amp; Teams billed on web</span>
            </li>
          </ul>
          <a href="https://my.kivilo.app/account" className={styles.primaryButton}>
            Start Pro on web
          </a>
          <p className={`${styles.planSubLink} ${styles.planSubLinkDark}`}>
            <span>Works on web, iPhone &amp; Android.</span>{' '}
            <AppInstallTrigger>Get the mobile app</AppInstallTrigger>
          </p>
        </article>
      </div>

      <aside className={styles.creditPackStrip} aria-label="Pay-as-you-go staging credit packs">
        <div className={styles.creditPackCopy}>
          <h3>Need virtual staging without a subscription?</h3>
          <p>
            {starterPack.name}: {starterPack.credits} credits for {formatBillingAmount(starterTotal, currency)} (
            {formatBillingAmount(starterPerCredit, currency)}/photo) or {unitPack.name}:{' '}
            {unitPack.credits} credits for {formatBillingAmount(unitTotal, currency)} (
            {formatBillingAmount(unitPerCredit, currency)}/photo), never expire. Pro gives{' '}
            {PRO_MONTHLY_STAGINGS} credits/mo plus unlimited properties for the same{' '}
            {formatBillingAmount(proMonthly, currency)}.
          </p>
        </div>
        <a href="https://my.kivilo.app/account" className={styles.creditPackBtn}>
          Buy credit pack on web
        </a>
      </aside>

      <p className={styles.pricingCompareNote}>
        Comparing per-photo staging cost? Read{' '}
        <Link href="/virtual-staging#pricing">the full pricing breakdown</Link> or{' '}
        <Link href="/compare/kivilo-vs-boxbrownie">Kivilo vs BoxBrownie</Link>.
      </p>
      <p className={styles.pricingTaxNote}>
        {isMyr
          ? 'Prices shown in MYR at full parity with SGD. Card, Apple Pay, and Google Pay via web billing.'
          : 'All prices in SGD, GST included. PayNow and Card for credit packs; Card, Apple Pay, and Google Pay for Pro subscriptions.'}
      </p>
    </section>
  )
}
