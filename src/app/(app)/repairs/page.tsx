import Link from 'next/link'
import { requireAgent, tenancyScope } from '@/lib/auth'
import { db } from '@/lib/db'
import { shortMoney } from '@/lib/country'
import { propertyLabel } from '@/lib/format'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { listPortfolioMaintenanceCases, type PortfolioMaintenanceCase } from '@/lib/maintenance'
import { propertyDisplayAddress } from '@/lib/property-display'
import { CreateRepairForm } from '@/components/create-repair-form'
import { ViewTabs } from '@/components/view-tabs'
import { chosenWorkspace, WorkspaceSection } from '@/components/workspace-section'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  return { title: 'Repairs' }
}

const REPAIR_FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'all', label: 'All' },
] as const

type RepairFilterKey = (typeof REPAIR_FILTERS)[number]['key']

const CATEGORY_LABELS: Record<string, string> = {
  APPLIANCE: 'Appliance',
  PLUMBING: 'Plumbing',
  LOCKSMITH: 'Locksmith',
  ELECTRICAL: 'Electrical',
  AIR_CONDITIONING: 'Air conditioning',
  STRUCTURAL: 'Structural',
  PEST: 'Pest control',
  OTHER: 'General repair',
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  REPORTED: { label: 'Reported', className: 'bg-amber-50 text-amber-800' },
  ACKNOWLEDGED: { label: 'Acknowledged', className: 'bg-[#fde8f1] text-brand-700' },
  SCHEDULED: { label: 'Scheduled', className: 'bg-sky-50 text-sky-800' },
  AWAITING_CONFIRMATION: { label: 'Awaiting confirmation', className: 'bg-violet-50 text-violet-800' },
  RESOLVED: { label: 'Resolved', className: 'bg-emerald-50 text-emerald-700' },
  CLOSED_NO_ACTION: { label: 'Closed', className: 'bg-[#f5f5f7] text-[#52525b]' },
}

function nextActionSummary(item: PortfolioMaintenanceCase, intl: string): string | null {
  if (item.bucket === 'resolved') return null
  if (item.nextStep) {
    if (item.nextStep.step === 'ACKNOWLEDGE') {
      return item.nextStep.mine ? 'Needs your acknowledgement' : 'Waiting on landlord acknowledgement'
    }
    if (item.nextStep.step === 'ANSWER_COST') {
      return item.nextStep.mine
        ? 'Cost split needs your answer'
        : `Waiting on ${item.nextStep.waitingOn.toLowerCase()} to answer cost split`
    }
    if (item.nextStep.step === 'CONFIRM') {
      return item.nextStep.mine
        ? 'Confirm whether repair is fixed'
        : `Waiting on ${item.nextStep.waitingOn.toLowerCase()} to confirm fix`
    }
  }
  if (item.nextScheduledVisitAt) {
    const visitDate = new Date(item.nextScheduledVisitAt).toLocaleDateString(intl, {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Singapore',
    })
    return `Visit scheduled ${visitDate}`
  }
  if (item.status === 'ACKNOWLEDGED') return 'Ready to schedule contractor visit'
  return null
}

function reportedAgeLabel(createdAt: string, now: Date, intl: string): string {
  const diffHours = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 3_600_000)
  if (diffHours < 1) return 'Just now'
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 14) return `${diffDays}d ago`
  return new Date(createdAt).toLocaleDateString(intl, {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Singapore',
  })
}

export default async function RepairsPage({ searchParams }: PageProps<'/repairs'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const query = await searchParams
  const chosen = await chosenWorkspace(agent.id, query.workspace)
  const filterKey: RepairFilterKey = REPAIR_FILTERS.some((item) => item.key === query.filter)
    ? (query.filter as RepairFilterKey)
    : 'open'

  const tenancyId = typeof query.tenancy === 'string' && query.tenancy.trim() ? query.tenancy.trim() : undefined

  const now = new Date()
  const [allCases, activeTenancies] = await Promise.all([
    listPortfolioMaintenanceCases(agent.id, {
      agencyId: 'agencyId' in chosen.filters ? chosen.filters.agencyId : undefined,
      personal: 'personal' in chosen.filters ? chosen.filters.personal : undefined,
      mine: 'mine' in chosen.filters ? chosen.filters.mine : undefined,
      tenancyId,
    }, now),
    db.tenancy.findMany({
      where: {
        AND: [
          tenancyScope(agent.id),
          { property: { archivedAt: null } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        tenant: { select: { name: true } },
        property: { select: { line1: true, unit: true, postalCode: true, country: true } },
      },
    }),
  ])

  const repairTenancies = activeTenancies.map((item) => ({
    id: item.id,
    address: propertyDisplayAddress(propertyLabel(item.property)),
    tenantName: item.tenant.name,
  }))

  const counts: Record<RepairFilterKey, number> = {
    open: allCases.filter((item) => item.bucket === 'open').length,
    waiting: allCases.filter((item) => item.bucket === 'waiting').length,
    resolved: allCases.filter((item) => item.bucket === 'resolved').length,
    all: allCases.length,
  }

  const visibleCases = filterKey === 'all'
    ? allCases
    : allCases.filter((item) => item.bucket === filterKey)

  const pastDueCount = allCases.filter((item) => item.pastDue).length

  const href = (key: RepairFilterKey, keepTenancy = true) => {
    const params = new URLSearchParams({
      ...(chosen.asked && { workspace: chosen.asked }),
      ...(keepTenancy && tenancyId && { tenancy: tenancyId }),
      ...(key !== 'open' && { filter: key }),
    })
    return `/repairs${params.size ? `?${params}` : ''}`
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{w.repairs}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {pastDueCount > 0
              ? `${pastDueCount} past-due ${pastDueCount === 1 ? 'repair' : 'repairs'} needing attention across your portfolio.`
              : 'Track open maintenance cases, minor-repair caps, and scheduled visits across your tenancies.'}
          </p>
        </div>
        <div className="action-group w-full sm:w-auto">
          <Link href="/properties" className="action-secondary">
            View properties
          </Link>
        </div>
      </div>

      <WorkspaceSection w={w} agentId={agent.id} chosen={chosen} path="/repairs" />

      <CreateRepairForm tenancies={repairTenancies} defaultTenancyId={tenancyId} />

      {tenancyId && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.08] bg-[#f8f8fa] px-4 py-2.5 text-sm">
          <span className="text-[#52525b]">Showing repairs for one tenancy.</span>
          <Link href={href(filterKey, false)} className="text-link inline-flex min-h-11 items-center text-sm font-medium">
            Show all repairs
          </Link>
        </div>
      )}

      <ViewTabs label="Repair queue status" className="mb-6">
        {REPAIR_FILTERS.map((tab) => (
          <Link
            key={tab.key}
            href={href(tab.key)}
            aria-current={filterKey === tab.key ? 'page' : undefined}
          >
            <span>{tab.label}</span>
            <span className="ml-1.5 text-xs font-normal text-[#6b7280] tabular-nums">
              {counts[tab.key]}
            </span>
          </Link>
        ))}
      </ViewTabs>

      {visibleCases.length === 0 ? (
        <div className="rounded-2xl border border-black/[0.08] bg-[#f8f8fa] p-10 text-center">
          <p className="text-base font-semibold text-ink">
            {allCases.length === 0
              ? 'No repairs logged yet'
              : `No ${filterKey} repairs right now`}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#52525b]">
            {allCases.length === 0
              ? 'Maintenance cases reported across your tenancies appear here sorted by urgency, with minor-repair caps and next actions.'
              : 'All maintenance work in this view is up to date. Switch tabs to inspect other cases or return to your properties.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {allCases.length > 0 && filterKey !== 'all' ? (
              <Link href={href('all')} className="action-secondary">
                Show all repairs
              </Link>
            ) : null}
            <Link href="/properties" className="action-primary w-auto">
              Back to properties
            </Link>
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
          {visibleCases.map((item) => {
            const statusMeta = STATUS_BADGE[item.status] ?? {
              label: item.status.toLowerCase().replaceAll('_', ' '),
              className: 'bg-[#f5f5f7] text-[#52525b]',
            }
            const actionNote = nextActionSummary(item, m.intl)
            const categoryLabel = CATEGORY_LABELS[item.category] ?? item.category.toLowerCase()
            const capNote = item.minorRepairCap
              ? `Minor repair cap: ${shortMoney(item.minorRepairCap, item.country)}`
              : null
            const targetHref = `/repairs/${item.id}`

            return (
              <li key={item.id}>
                <Link
                  href={targetHref}
                  className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-[#f8f8fa]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-xs font-medium text-[#52525b]">
                        {propertyDisplayAddress(item.address)}
                        {item.agencyName ? `, ${item.agencyName}` : ''}
                      </p>
                      <span className="shrink-0 text-xs text-[#6b7280] tabular-nums">
                        {reportedAgeLabel(item.createdAt, now, m.intl)}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-[15px] font-semibold text-ink break-words">
                        {item.title}
                      </p>
                      {item.pastDue && (
                        <span className="inline-flex items-center rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                          Past due
                        </span>
                      )}
                      {item.priority === 'SAFETY_EMERGENCY' && (
                        <span className="inline-flex items-center rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                          Safety emergency
                        </span>
                      )}
                      {item.priority === 'URGENT' && (
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Urgent
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#52525b]">
                      <span className={`inline-flex items-center rounded-md px-2 py-0.5 font-semibold ${statusMeta.className}`}>
                        {statusMeta.label}
                      </span>
                      <span>
                        {item.asset ? `${item.asset} (${categoryLabel})` : categoryLabel}
                      </span>
                      <span>Reported by {item.reportedByName}</span>
                      {capNote && (
                        <span className="font-medium text-ink tabular-nums">{capNote}</span>
                      )}
                      {item.repairAttempts >= 4 && (
                        <span className="font-semibold text-amber-800 tabular-nums">
                          {item.repairAttempts} visits logged
                        </span>
                      )}
                    </div>

                    {actionNote && (
                      <p className={`mt-1.5 text-xs font-medium ${item.nextStep?.mine || item.pastDue ? 'text-brand-700' : 'text-[#52525b]'}`}>
                        {actionNote}
                      </p>
                    )}
                  </div>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    className="mt-1.5 h-4 w-4 shrink-0 text-gray-400"
                  >
                    <path
                      d="M6 3.5L10.5 8 6 12.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
