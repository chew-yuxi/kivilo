import Link from 'next/link'
import { adminUsage } from '@/lib/admin-usage'
import { adminAcquisition } from '@/lib/admin-acquisition'
import { adminBillingIncidents, requireAdmin } from '@/lib/admin'
import { adminExpandedAnalytics } from '@/lib/admin-analytics'
import { listAdminAiDigests } from '@/lib/admin-ai-review'
import { isSupportAiConfigured } from '@/lib/ai-provider'
import { AdminAiReviewPanel } from '@/components/admin-ai-review-panel'
import { ViewTabs } from '@/components/view-tabs'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Usage and errors', robots: { index: false, follow: false } }

export default async function AdminPage() {
  await requireAdmin()
  const [data, acquisition, billing, expanded, digests] = await Promise.all([
    adminUsage(),
    adminAcquisition(),
    adminBillingIncidents(),
    adminExpandedAnalytics(),
    listAdminAiDigests(),
  ])
  const stages = [
    ['Created', data.created], ['Has captures', data.captured], ['Room reviewed', data.reviewed],
    ['Sent for signature', data.sent], ['Countersigned', data.completed],
  ] as const
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usage and errors</h1>
          <p className="mt-1 text-sm text-gray-500">
            Last 30 days: {data.active} accounts active ({expanded.usage.activeUsers7d} in last 7 days)
          </p>
        </div>
        <ViewTabs label="Admin sections">
          <Link href="/admin" aria-current="page">
            Overview
          </Link>
          <Link href="/admin/support">
            Inbox ({expanded.support.needsStaffReply})
          </Link>
          <Link href="/admin/support?tab=bot">
            Telegram Bot
          </Link>
        </ViewTabs>
      </div>

      <AdminAiReviewPanel initialDigests={digests} aiConfigured={isSupportAiConfigured()} />

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <h2 className="text-base font-semibold text-gray-900">Marketing &amp; Staging Funnel</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.marketing.propertiesWithPhotos}</p>
              <p className="text-[11px] text-gray-500">Properties</p>
            </div>
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.marketing.stagedTotal}</p>
              <p className="text-[11px] text-gray-500">AI staged</p>
            </div>
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.marketing.publishedListings}</p>
              <p className="text-[11px] text-gray-500">Live listings</p>
            </div>
          </div>
          <p className="text-xs text-gray-500 tabular-nums">
            30d listing views: {expanded.marketing.listingViews30d}, enquiries: {expanded.marketing.listingEnquiries30d}, free HDR: {expanded.marketing.enhancedTotal}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <h2 className="text-base font-semibold text-gray-900">Support Health</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.support.needsStaffReply}</p>
              <p className="text-[11px] text-gray-500">Needs staff</p>
            </div>
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.support.aiSelfServeRatePct}%</p>
              <p className="text-[11px] text-gray-500">AI resolved</p>
            </div>
            <div className="rounded-xl bg-[#f5f5f7] p-3">
              <p className="text-xl font-semibold tabular-nums">{expanded.support.resolved30d}</p>
              <p className="text-[11px] text-gray-500">Resolved 30d</p>
            </div>
          </div>
          <p className="text-xs text-gray-500 tabular-nums">
            Open: {expanded.support.openCases}, pending: {expanded.support.pendingCases}, walkthroughs and guides 7d: {expanded.usage.actionEvents7d.marketing_walkthrough_viewed ?? 0} / {expanded.usage.actionEvents7d.guide_viewed ?? 0}
          </p>
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Acquisition and conversion</h2>
        <p className="mb-4 text-sm text-gray-500">
          Accounts verified in the last 30 days, with progress observed so far. Older linked accounts are not backfilled.
          {' '}{acquisition.excluded} admin, reviewer or test accounts excluded. Newer accounts have had less time to complete a report or pay.
        </p>
        <p className="mb-4 text-xs text-gray-500">
          Cohort: <time dateTime={acquisition.since.toISOString()}>{acquisition.since.toUTCString()}</time>
          {' '}through <time dateTime={acquisition.until.toISOString()}>{acquisition.until.toUTCString()}</time>.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            ['Verified accounts', acquisition.accounts],
            ['Completed a report after signup', acquisition.completed],
            ['Made a live payment', acquisition.paid],
          ] as const).map(([label, count]) => (
            <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-2xl font-semibold">{count}</p>
              <p className="mt-1 text-xs text-gray-500">{label}</p>
            </div>
          ))}
        </div>
        <p className="my-4 text-sm text-gray-500">
          Report completion belongs to the report&apos;s responsible agent, not its signers. Payment means a successful positive live Stripe payment by the payer;
          trials, comps and test payments are excluded. This is a historical milestone, not current subscription revenue.
          Sources are first-visit browser observations. Missing attribution, including native installs, stays unattributed.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b">
              <th className="py-2">Source / medium</th><th>Landing / campaign</th><th>Entry</th>
              <th className="text-right">Accounts</th><th className="text-right">Report completed</th><th className="text-right">Paid</th>
            </tr></thead>
            <tbody>{acquisition.groups.map((group, index) => (
              <tr key={index} className="border-b border-gray-100">
                <td className="py-2 pr-4">{group.source}{group.medium ? ` / ${group.medium}` : ''}</td>
                <td className="pr-4">{group.landing ?? 'Unknown'}{group.campaign ? ` / ${group.campaign}` : ''}</td>
                <td className="pr-4">{group.entryPoint === 'WEB' ? 'Web' : 'Bearer / app'}</td>
                <td className="text-right">{group.accounts}</td><td className="text-right">{group.completed}</td><td className="text-right">{group.paid}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {acquisition.groups.length === 0 && <p className="mt-3 text-sm text-gray-500">No tracked verified accounts in this cohort yet.</p>}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Inspection progress</h2>
        <p className="mb-4 text-sm text-gray-500">Inspections created in the last 30 days, across web and mobile. Each count shows saved progress; captures and reviews can be removed while a report is open.</p>
        <div className="grid gap-3 sm:grid-cols-5">
          {stages.map(([label, count]) => (
            <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-2xl font-semibold">{count}</p>
              <p className="mt-1 text-xs text-gray-500">{label}</p>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Screen views</h2>
        <p className="mb-3 text-sm text-gray-500">Screen views from web, iOS and Android. Mobile counts begin when the app receives the update.</p>
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b"><th className="py-2">Screen</th><th className="py-2 text-right">Views</th></tr></thead>
          <tbody>{data.screens.map((group, index) => (
            <tr key={index} className="border-b border-gray-100">
              <td className="py-2">{String((group.properties as { screen: string }).screen).replaceAll('_', ' ')}</td>
              <td className="py-2 text-right">{group._count}</td>
            </tr>
          ))}</tbody>
        </table>
        {data.screens.length === 0 && <p className="mt-3 text-sm text-gray-500">No screen events yet.</p>}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Billing incidents</h2>
        <p className="mb-4 text-sm text-gray-500">
          Latest 50 events, retained for 90 days. Status and amounts are recorded at the event time;
          check Stripe for the current state. A refund does not cancel a subscription.
          Review refunds, respond to disputes before their deadline, and investigate fraud warnings in Stripe.
          Kivilo makes no automatic refunds or access changes from these events.
        </p>
        <div className="space-y-3">{billing.map((incident) => {
          const money = incident.currency ? new Intl.NumberFormat('en-SG', { style: 'currency', currency: incident.currency }) : null
          const amount = money && incident.amount !== null
            ? money.format(incident.amount / 10 ** money.resolvedOptions().maximumFractionDigits!) : null
          return (
          <article key={incident.id} className="rounded-lg border border-gray-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {incident.type === 'charge.refunded' ? 'Refund' : incident.type === 'charge.dispute.created' ? 'Dispute' : 'Early fraud warning'}
                {!incident.livemode && ' (Sandbox)'}
              </h3>
              <a className="text-indigo-700 underline" href={incident.dashboardUrl} target="_blank" rel="noreferrer">Review in Stripe</a>
            </div>
            <p className="mt-2">
              {incident.status.replaceAll('_', ' ')}
              {amount && `, ${incident.type === 'charge.refunded' ? 'Total refunded' : 'Amount disputed'}: ${amount}`}
            </p>
            {incident.evidenceDueAt !== null && <p className="mt-1 font-medium">Evidence due: {new Date(incident.evidenceDueAt * 1000).toUTCString()}</p>}
            <p className="mt-1 text-gray-500"><time dateTime={incident.occurredAt.toISOString()}>{incident.occurredAt.toUTCString()}</time></p>
            <p className="mt-2 break-all font-mono text-xs text-gray-600">{incident.subscriptionId} | {incident.invoiceId} | {incident.eventId}</p>
          </article>
          )
        })}</div>
        {billing.length === 0 && <p className="text-sm text-gray-500">No billing incidents recorded.</p>}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Frequent errors</h2>
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b"><th className="py-2">Reference</th><th>Source</th><th>Error</th><th className="text-right">Occurrences</th></tr></thead>
          <tbody>{data.errors.map((group) => (
            <tr key={`${group.fingerprint}:${group.source}:${group.name}`} className="border-b border-gray-100">
              <td className="py-2 font-mono text-xs">{group.fingerprint}</td><td>{group.source}</td><td>{group.name}</td><td className="text-right">{group._count}</td>
            </tr>
          ))}</tbody>
        </table>
        {data.errors.length === 0 && <p className="mt-3 text-sm text-gray-500">No errors recorded in this period.</p>}
      </section>
    </div>
  )
}
