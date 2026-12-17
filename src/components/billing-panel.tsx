'use client'

import { useState } from 'react'
import {
  startAirwallexCardUpdate,
  startAirwallexCreditPackCheckout,
  startAirwallexProCheckout,
  toggleAirwallexRenewal,
  updateAirwallexTeamSeats,
} from '@/lib/airwallex-actions'
import { openBillingPortal } from '@/lib/billing-actions'
import {
  billingCurrencyForCountry,
  formatBillingAmount,
  FREE_ACTIVE_PROPERTIES,
  FREE_CLIENT_CHECKS,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_MYR,
  PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD,
  PRO_ANNUAL_PRICE_MYR_PER_SEAT,
  PRO_ANNUAL_PRICE_SGD_PER_SEAT,
  PRO_MONTHLY_STAGINGS,
  PRO_PRICE_MYR_PER_SEAT,
  PRO_PRICE_SGD_PER_SEAT,
  STAGING_CREDIT_PACKS,
} from '@/lib/plan-limits'

type BillingPanelProps = {
  country?: 'SG' | 'MY' | null
  agencyId: string | null
  isTeam: boolean
  teamName: string | null
  pro: boolean
  isManager: boolean
  seatsNeeded: number
  currentSeats: number
  needsMoreSeats: boolean
  proStorageGib: number
  provider: 'airwallex' | 'stripe' | 'apple' | 'play' | 'comped' | null
  canManageOwnWebSub: boolean
  cancelAtPeriodEnd: boolean
  billingInterval: string | null
  airwallexSubCheckoutOpen: boolean
  airwallexPackCheckoutOpen: boolean
  stripePortalAvailable: boolean
  playCanResume: boolean
  appleCanResume: boolean
  airwallexCanResume: boolean
  stripeCanResume: boolean
  stagingAllowanceLeft: number
  stagingLimit: number
  stagingTopupRemaining: number
}

export function BillingPanel(props: BillingPanelProps) {
  const [interval, setInterval] = useState<'MONTH' | 'YEAR'>('MONTH')
  const [seats, setSeats] = useState(Math.max(1, props.seatsNeeded, props.currentSeats))
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const billingCurrency = billingCurrencyForCountry(props.country)
  const proMonthly =
    billingCurrency === 'MYR' ? PRO_PRICE_MYR_PER_SEAT : PRO_PRICE_SGD_PER_SEAT
  const proAnnualMonthly =
    billingCurrency === 'MYR'
      ? PRO_ANNUAL_MONTHLY_EQUIVALENT_MYR
      : PRO_ANNUAL_MONTHLY_EQUIVALENT_SGD
  const proAnnualPrice =
    billingCurrency === 'MYR'
      ? PRO_ANNUAL_PRICE_MYR_PER_SEAT
      : PRO_ANNUAL_PRICE_SGD_PER_SEAT
  const perCreditFormatted = formatBillingAmount(
    proMonthly / PRO_MONTHLY_STAGINGS,
    billingCurrency,
  )
  const proBenefits = [
    `${PRO_MONTHLY_STAGINGS} AI virtual staging credits every month (${perCreditFormatted}/credit, 1 credit Standard, 2 credits 2K Studio HD)`,
    'Unlimited active properties, check-ins, check-outs, and renewals',
    '60-second room walkthrough videos for every inspection',
    billingCurrency === 'MYR'
      ? 'Unlimited listing copy with KL MRT/LRT and amenities'
      : 'Unlimited verified MRT and 1 km school listing copy',
    ...(billingCurrency === 'MYR' ? [] : ['Unlimited CEA client due diligence checks']),
    `${props.proStorageGib} GB workspace storage per seat and 30-day Bin restore`,
  ]

  const effectiveSeats = props.isTeam ? Math.max(props.seatsNeeded, seats) : 1
  const unitMonthly = interval === 'YEAR' ? proAnnualMonthly : proMonthly
  const totalToday =
    Math.round(
      (interval === 'YEAR' ? proAnnualPrice : proMonthly) * effectiveSeats * 100,
    ) / 100
  const annualSavings =
    Math.round((proMonthly * 12 - proAnnualPrice) * effectiveSeats * 100) / 100

  async function runAction(key: string, fn: (fd: FormData) => Promise<void>, fd: FormData) {
    setError(null)
    setPendingAction(key)
    try {
      await fn(fd)
      setPendingAction(null)
    } catch (err) {
      // Next.js redirect() throws a special digest error; let it propagate.
      if (err && typeof err === 'object' && 'digest' in err) throw err
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
      setPendingAction(null)
    }
  }

  const canBuyPro =
    !props.pro &&
    props.isManager &&
    !props.playCanResume &&
    !props.appleCanResume &&
    !props.airwallexCanResume &&
    !props.stripeCanResume

  return (
    <div id="plans" className="mt-6 space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Staging Credit Balance */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900">Virtual staging credits</h2>
          <span className="text-sm font-semibold tabular-nums text-gray-900">
            {props.stagingAllowanceLeft + props.stagingTopupRemaining} credits available
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[#f5f5f7] px-3.5 py-3">
            <p className="text-gray-600">{props.pro ? 'Monthly Pro allowance' : 'Free trial credits'}</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-gray-900">
              {props.stagingAllowanceLeft} / {props.stagingLimit}
            </p>
          </div>
          <div className="rounded-xl bg-[#f5f5f7] px-3.5 py-3">
            <p className="text-gray-600">Top-up packs (never expire)</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-gray-900">
              {props.stagingTopupRemaining}
            </p>
          </div>
        </div>
      </section>

      {/* Active or Past-Due Airwallex / Stripe Web Subscription Controls */}
      {(props.pro || props.airwallexCanResume) && props.provider === 'airwallex' && props.canManageOwnWebSub && (
        <section id="pro-plan" className="scroll-mt-6 rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Manage Pro billing</h2>
            <span className="text-xs text-gray-500">
              {props.billingInterval === 'YEAR' ? 'Billed yearly' : 'Billed monthly'} via Airwallex
            </span>
          </div>

          {props.isTeam && (
            <form
              className="flex flex-wrap items-end gap-3 rounded-xl bg-[#f5f5f7] p-3.5"
              onSubmit={(e) => {
                e.preventDefault()
                const fd = new FormData()
                if (props.agencyId) fd.set('agencyId', props.agencyId)
                fd.set('seats', String(effectiveSeats))
                void runAction('seats', updateAirwallexTeamSeats, fd)
              }}
            >
              <div>
                <label htmlFor="team-seat-update" className="block text-xs font-medium text-gray-700">
                  Paid seats (minimum {props.seatsNeeded} active)
                </label>
                <input
                  id="team-seat-update"
                  type="number"
                  min={props.seatsNeeded}
                  max={500}
                  value={effectiveSeats}
                  onChange={(e) => setSeats(Math.max(props.seatsNeeded, Number(e.target.value) || props.seatsNeeded))}
                  className="mt-1 w-24 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={pendingAction !== null || effectiveSeats === props.currentSeats}
                className="action-secondary"
              >
                {pendingAction === 'seats' ? 'Updating...' : 'Update seats'}
              </button>
            </form>
          )}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
            <button
              type="button"
              disabled={pendingAction !== null}
              className="action-secondary px-3 text-sm"
              onClick={() => {
                const fd = new FormData()
                if (props.agencyId) fd.set('agencyId', props.agencyId)
                void runAction('card', startAirwallexCardUpdate, fd)
              }}
            >
              {pendingAction === 'card' ? 'Opening...' : 'Change card'}
            </button>
            <button
              type="button"
              disabled={pendingAction !== null}
              className="action-secondary px-3 text-sm"
              onClick={() => {
                const fd = new FormData()
                if (props.agencyId) fd.set('agencyId', props.agencyId)
                fd.set('renew', props.cancelAtPeriodEnd ? 'true' : 'false')
                void runAction('renewal', toggleAirwallexRenewal, fd)
              }}
            >
              {pendingAction === 'renewal'
                ? 'Saving...'
                : props.cancelAtPeriodEnd
                  ? 'Turn on renewal'
                  : 'Turn off renewal'}
            </button>
          </div>
        </section>
      )}

      {(props.pro || props.stripeCanResume) && props.provider === 'stripe' && props.stripePortalAvailable && (
        <section id="pro-plan" className="scroll-mt-6 rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-gray-900">Manage Pro billing</h2>
          <p className="mt-1 text-xs text-gray-500">
            Update seats, download invoices, or manage renewal in your billing portal.
          </p>
          <button
            type="button"
            disabled={pendingAction !== null}
            className="action-secondary mt-4"
            onClick={() => {
              const fd = new FormData()
              if (props.agencyId) fd.set('agencyId', props.agencyId)
              void runAction('stripe-portal', openBillingPortal, fd)
            }}
          >
            {pendingAction === 'stripe-portal' ? 'Opening...' : 'Manage billing'}
          </button>
        </section>
      )}

      {/* Pro Upgrade Card (No-Brainer Anchor) */}
      {canBuyPro && (
        <section id="pro-plan" className="scroll-mt-6 rounded-2xl bg-[#111114] p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#f59bc0]">
                {props.isTeam ? `Kivilo Pro for ${props.teamName}` : 'Kivilo Pro'}
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {formatBillingAmount(unitMonthly, billingCurrency)}
                <span className="text-sm font-normal text-gray-400">
                  /month{props.isTeam ? ' per seat' : ''}
                </span>
              </h2>
            </div>

            <div
              role="group"
              aria-label="Billing interval"
              className="inline-flex rounded-full bg-white/10 p-1 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setInterval('MONTH')}
                className={`rounded-full px-3 py-1.5 transition ${
                  interval === 'MONTH' ? 'bg-white text-[#111114]' : 'text-gray-300 hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval('YEAR')}
                className={`rounded-full px-3 py-1.5 transition ${
                  interval === 'YEAR' ? 'bg-white text-[#111114]' : 'text-gray-300 hover:text-white'
                }`}
              >
                Yearly (Save 20%)
              </button>
            </div>
          </div>

          <p className="mt-2 text-xs text-gray-300 tabular-nums">
            {interval === 'YEAR'
              ? `Billed ${formatBillingAmount(totalToday, billingCurrency)}/year for ${effectiveSeats} ${effectiveSeats === 1 ? 'seat' : 'seats'} (save ${formatBillingAmount(annualSavings, billingCurrency)}/year). Cancel renewal anytime.`
              : `Billed ${formatBillingAmount(totalToday, billingCurrency)}/month for ${effectiveSeats} ${effectiveSeats === 1 ? 'seat' : 'seats'}. Cancel anytime.`}
          </p>

          {props.isTeam && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white/5 px-4 py-3">
              <label htmlFor="pro-team-seats" className="text-xs font-medium text-gray-200">
                Team seats (active members: {props.seatsNeeded})
              </label>
              <input
                id="pro-team-seats"
                type="number"
                min={props.seatsNeeded}
                max={500}
                value={effectiveSeats}
                onChange={(e) => setSeats(Math.max(props.seatsNeeded, Number(e.target.value) || props.seatsNeeded))}
                className="w-24 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white tabular-nums"
              />
            </div>
          )}

          <ul className="mt-5 space-y-2.5 text-sm text-gray-200">
            {proBenefits.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="mt-1 h-4 w-4 shrink-0 text-[#f59bc0]"
                >
                  <path
                    d="M3.25 8.5l3 3 6.5-6.5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-xs text-gray-400">
            {billingCurrency === 'MYR'
              ? `Free plan caps at ${FREE_ACTIVE_PROPERTIES} active properties. Pro unlocks everything in one workspace and cuts staging to ${perCreditFormatted}/credit. Card, Apple Pay, and Google Pay accepted on web checkout.`
              : `Free plan caps at ${FREE_ACTIVE_PROPERTIES} active properties and ${FREE_CLIENT_CHECKS} client checks. Pro unlocks everything in one workspace and cuts staging to ${perCreditFormatted}/credit. Prices include GST. Card, Apple Pay, and Google Pay accepted for Pro subscriptions.`}
          </p>

          {props.airwallexSubCheckoutOpen ? (
            <button
              type="button"
              disabled={pendingAction !== null}
              className="action-primary mt-5 w-full"
              onClick={() => {
                const fd = new FormData()
                if (props.agencyId) fd.set('agencyId', props.agencyId)
                fd.set('interval', interval)
                fd.set('seats', String(effectiveSeats))
                void runAction('pro-checkout', startAirwallexProCheckout, fd)
              }}
            >
              {pendingAction === 'pro-checkout'
                ? 'Redirecting to checkout...'
                : interval === 'YEAR'
                  ? `Upgrade to Pro Yearly (${formatBillingAmount(totalToday, billingCurrency)}/yr)`
                  : `Upgrade to Pro (${formatBillingAmount(totalToday, billingCurrency)}/mo)`}
            </button>
          ) : (
            <p className="mt-5 rounded-xl bg-white/10 px-4 py-3 text-xs text-gray-300">
              Web checkout is currently being finalized. Contact{' '}
              <a href="mailto:support@kivilo.app?subject=Kivilo%20Pro" className="underline text-white">
                support@kivilo.app
              </a>{' '}
              to activate {props.isTeam ? 'your team plan' : 'Pro'} right away.
            </p>
          )}
        </section>
      )}

      {/* Pay-As-You-Go Staging Credit Packs */}
      <section id="billing" className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              Need AI staging without a subscription?
            </h2>
            <p className="mt-1 text-xs text-gray-600">
              One-off credit packs never expire and work on Standard (1 credit) or Studio HD 2K (2 credits).
              {billingCurrency === 'MYR'
                ? ' Card, Apple Pay, and Google Pay accepted on web checkout.'
                : ' Prices include GST. Card, Apple Pay, Google Pay, and PayNow accepted for credit packs; Card, Apple Pay, and Google Pay for Pro subscriptions.'}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {Object.values(STAGING_CREDIT_PACKS).map((pack) => {
            const packPrice = billingCurrency === 'MYR' ? pack.priceMyr : pack.priceSgd
            const packPerCredit =
              billingCurrency === 'MYR' ? pack.pricePerCreditMyr : pack.pricePerCreditSgd
            const packPriceLabel = formatBillingAmount(packPrice, billingCurrency)
            const packPerCreditLabel = formatBillingAmount(packPerCredit, billingCurrency)
            return (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-xl border border-gray-200 bg-[#f5f5f7] p-4"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">{pack.name}</p>
                    <p className="text-lg font-semibold tabular-nums text-gray-900">
                      {packPriceLabel}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-gray-600 tabular-nums">
                    {pack.credits} credits ({packPerCreditLabel}/credit), never expire
                  </p>
                </div>
                {props.airwallexPackCheckoutOpen ? (
                  <button
                    type="button"
                    disabled={pendingAction !== null}
                    className="action-secondary mt-4 w-full"
                    onClick={() => {
                      const fd = new FormData()
                      if (props.agencyId) fd.set('agencyId', props.agencyId)
                      fd.set('packId', pack.id)
                      void runAction(`pack:${pack.id}`, startAirwallexCreditPackCheckout, fd)
                    }}
                  >
                    {pendingAction === `pack:${pack.id}`
                      ? 'Redirecting...'
                      : `Buy ${pack.credits} credits (${packPriceLabel})`}
                  </button>
                ) : (
                  <p className="mt-4 text-xs text-gray-600">
                    Available once web checkout is enabled.
                  </p>
                )}
              </div>
            )
          })}
        </div>

        {!props.pro && (
          <p className="mt-3 text-xs text-gray-500">
            Tip: Pro costs the same {formatBillingAmount(proMonthly, billingCurrency)}/month as one Unit Pack, and gives you{' '}
            {PRO_MONTHLY_STAGINGS} staging credits every month (4x cheaper per photo) plus unlimited active properties.
          </p>
        )}
      </section>
    </div>
  )
}
