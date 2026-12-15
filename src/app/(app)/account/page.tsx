import Link from 'next/link'
import { ViewTabs } from '@/components/view-tabs'
import { BillingPanel } from '@/components/billing-panel'
import { ReferralCard } from '@/components/referral-card'
import { requireAgent } from '@/lib/auth'
import { agencyList } from '@/lib/agency'
import { airwallexCheckoutOpen } from '@/lib/airwallex'
import { reconcileAirwallexCardUpdateOrder, reconcileAirwallexOrder } from '@/lib/airwallex-billing'
import { stagingUsageForActor } from '@/lib/marketing-media'
import { getReferralSummary } from '@/lib/referrals'
import { subscriptionCanResume, workspacePlan } from '@/lib/plan'
import { PRO_STORAGE_BYTES_PER_SEAT, billingCurrencyForCountry } from '@/lib/plan-limits'
import { SignOut } from '@/components/sign-out'
import { languagePilotEnabled, formatDate, messages } from '@/lib/i18n'
import { LanguageSelect } from '@/components/language-select'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'
export async function generateMetadata() {
  return { title: messages(await requestLocale(await requireAgent())).pwa.account }
}

export default async function AccountPage({ searchParams }: PageProps<'/account'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const params = await searchParams
  const selectedAgency = params.agencyId
  const agencyId = typeof selectedAgency === 'string' && selectedAgency !== 'personal' ? selectedAgency : null

  let returnNotice: string | null = null
  const orderParam = typeof params.order === 'string' ? params.order : null
  const billingParam = typeof params.billing === 'string' ? params.billing : null
  const cardUpdateParam = typeof params.card_update === 'string' ? params.card_update : null

  if (orderParam && (billingParam === 'success' || billingParam === 'credits_success')) {
    const order = await reconcileAirwallexOrder(orderParam, agent.id).catch(() => null)
    if (order?.fulfilledAt) {
      returnNotice =
        billingParam === 'credits_success'
          ? `${order.credits} staging credits have been added to your account.`
          : 'Your Kivilo Pro subscription is active.'
    } else if (order) {
      returnNotice = 'Payment received. Confirming your purchase now, refresh in a few seconds if not yet updated.'
    }
  } else if (billingParam === 'cancelled') {
    returnNotice = 'Checkout was cancelled. No charge was made.'
  } else if (cardUpdateParam === 'saved' && orderParam) {
    const res = await reconcileAirwallexCardUpdateOrder(orderParam, agent.id).catch(() => null)
    if (res?.state === 'updated') {
      returnNotice = 'Your payment card has been updated.'
    } else {
      returnNotice = 'Saving your new card. Check back in a minute.'
    }
  }

  const [{ agencies }, workspace, stagingUsage, referralSummary] = await Promise.all([
    agencyList(agent.id),
    workspacePlan(agent, agencyId),
    stagingUsageForActor(agent.id, agencyId),
    getReferralSummary(agent.id),
  ])

  const { subscription } = workspace
  const pro = workspace.plan === 'PRO'
  const comped = subscription?.status === 'comped'
  const play = !!subscription?.googlePlayPurchaseId
  const apple = !!subscription?.applePurchaseId
  const airwallex = !!subscription?.airwallexSubscriptionId
  const stripe = !!subscription?.stripeSubscriptionId
  const playCanResume = play && subscriptionCanResume(subscription!)
  const appleCanResume = apple && subscriptionCanResume(subscription!)
  const airwallexCanResume = airwallex && subscriptionCanResume(subscription!)
  const stripeCanResume = stripe && subscriptionCanResume(subscription!)
  const proStorageGib = Math.round(PRO_STORAGE_BYTES_PER_SEAT / (1024 * 1024 * 1024))
  const date = (value: Date) => formatDate(m, value, { dateStyle: 'long' })

  const provider = comped
    ? ('comped' as const)
    : airwallex
      ? ('airwallex' as const)
      : stripe
        ? ('stripe' as const)
        : apple
          ? ('apple' as const)
          : play
            ? ('play' as const)
            : null

  const stagingAllowanceLeft = Math.max(0, stagingUsage.limit - stagingUsage.used)
  const billingCurrency = billingCurrencyForCountry(agent.country)

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold tracking-tight">{w.account}</h1>
      <div className="mt-1 flex items-center gap-3 text-sm text-gray-500">
        <span>{w.signedInAs(agent.email ?? agent.name)}</span>
        {/* The header keeps this on wider screens only; on a phone it lives here. */}
        <SignOut email={null} />
      </div>

      {returnNotice && (
        <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {returnNotice}
        </div>
      )}

      <div className="mt-6 space-y-3">
        <Link href="/account/profile" className="nav-row">
          <span>Profile &amp; report branding</span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0 text-gray-500">
            <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <Link href="/team" className="nav-row">
          <span>{w.teamMembersInvitations}</span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0 text-gray-500">
            <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <Link href="/properties" className="nav-row">
          <span>{w.propertiesArchived}</span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0 text-gray-500">
            <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      </div>

      {agencies.length > 0 && (
        <ViewTabs label={w.billingWorkspace} className="mt-8">
          <Link href="/account" aria-current={!agencyId ? 'page' : undefined}>{w.personal}</Link>
          {agencies.map((agency) => (
            <Link key={agency.id} href={`/account?agencyId=${encodeURIComponent(agency.id)}`} aria-current={agencyId === agency.id ? 'page' : undefined}>
              {agency.name}
            </Link>
          ))}
        </ViewTabs>
      )}

      {languagePilotEnabled() && (
        <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-5">
          <LanguageSelect />
        </section>
      )}

      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-semibold">
            {workspace.team ? w.teamPlan(workspace.team.name) : w.yourPlan}
          </h2>
          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
            {pro ? 'Pro' : w.free}
          </span>
        </div>

        <p className="mt-4 text-sm tabular-nums" data-testid="plan-usage">
          {workspace.unlimitedProperties ? w.planUsageUnlimited(workspace.active) : w.planUsage(workspace.active, workspace.limit)}
        </p>
        {!workspace.unlimitedProperties && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${workspace.active >= workspace.limit ? 'bg-red-500' : 'bg-brand-500'}`}
              style={{ width: `${Math.min(100, (workspace.active / workspace.limit) * 100)}%` }}
            />
          </div>
        )}
        <p className="mt-2 text-xs text-gray-500">{w.planCounts}{workspace.team && ' Shared by everyone on this team.'}
        </p>

        {pro && subscription && (
          <div className="mt-4 space-y-1 text-sm text-gray-600">
            <p>
              {w.seats(subscription.seats)}
              {comped && `, ${w.complimentary}`}
              {play && ', paid through Google Play'}
              {apple && ', paid through the App Store'}
              {airwallex && ', billed on web'}
              {stripe && ', billed on web'}
            </p>
            {(subscription.status === 'past_due' ||
              subscription.status === 'AIRWALLEX_PAST_DUE' ||
              subscription.status === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD') && (
              <p className="text-red-600">{w.theLastPaymentFailedYourPaymentProvider}</p>
            )}
            {subscription.currentPeriodEnd && (
              <p>
                {w.renewsOn(subscription.cancelAtPeriodEnd, date(subscription.currentPeriodEnd))}
              </p>
            )}
          </div>
        )}
        {agencyId && !workspace.isManager && !subscription?.managedBy && (
          <p className="mt-4 text-sm text-gray-600">{w.aTeamOwnerOrManagerCanSubscribe}</p>
        )}
        {subscription?.managedBy && subscription.managedById !== agent.id && subscriptionCanResume(subscription) && (
          <p className="mt-4 text-sm text-gray-600">{w.billingManagedBy(subscription.managedBy.name)}</p>
        )}

        {workspace.team && <p className="mt-3 text-sm text-gray-600">{workspace.seatsNeeded} {w.activeTeam} {workspace.seatsNeeded === 1 ? w.member : w.members}.</p>}
        {workspace.needsMoreSeats && <p className="mt-3 text-sm text-red-600">{w.addASeatForEveryActiveTeam}</p>}
        {playCanResume && !pro && <p className="mt-4 text-sm text-gray-600">{w.resolveOrResumeThisSubscriptionInGoogle}</p>}
        {appleCanResume && !pro && <p className="mt-4 text-sm text-gray-600">{w.resolveOrResumeThisSubscriptionInThe}</p>}
        {((play || apple) && workspace.isManager) && (
          <div className="action-group mt-4">
            {play && workspace.isManager && (
              <a href="https://play.google.com/store/account/subscriptions" target="_blank" rel="noopener noreferrer" className="action-secondary">{w.manageInGooglePlay}</a>
            )}
            {apple && workspace.isManager && (
              <a href="https://apps.apple.com/account/subscriptions" target="_blank" rel="noopener noreferrer" className="action-secondary">{w.manageInTheAppStore}</a>
            )}
          </div>
        )}
      </section>

      <BillingPanel
        key={`${agencyId ?? 'personal'}:${agent.country ?? 'SG'}`}
        country={agent.country ?? 'SG'}
        agencyId={agencyId}
        isTeam={Boolean(workspace.team)}
        teamName={workspace.team?.name ?? null}
        pro={pro}
        isManager={workspace.isManager}
        seatsNeeded={workspace.seatsNeeded}
        currentSeats={workspace.seats}
        needsMoreSeats={workspace.needsMoreSeats}
        proStorageGib={proStorageGib}
        provider={provider}
        canManageOwnWebSub={workspace.isManager && subscription?.managedById === agent.id}
        cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd ?? false}
        billingInterval={subscription?.billingInterval ?? null}
        airwallexSubCheckoutOpen={airwallexCheckoutOpen(true, billingCurrency)}
        airwallexPackCheckoutOpen={airwallexCheckoutOpen(false, billingCurrency)}
        stripePortalAvailable={stripe && workspace.isManager && subscription?.managedById === agent.id && Boolean(subscription?.stripeCustomerId)}
        playCanResume={playCanResume}
        appleCanResume={appleCanResume}
        airwallexCanResume={airwallexCanResume}
        stripeCanResume={stripeCanResume}
        stagingAllowanceLeft={stagingAllowanceLeft}
        stagingLimit={stagingUsage.limit}
        stagingTopupRemaining={stagingUsage.topupRemaining}
      />

      <ReferralCard initialSummary={referralSummary} />

      <section className="mt-8 text-sm">
        <Link href="/delete-account" className="action-danger">
          {w.deleteAccount}
        </Link>
      </section>
    </div>
  )
}
