import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import Link from 'next/link'
import { ViewTabs } from '@/components/view-tabs'
import { requireAgent } from '@/lib/auth'
import { propertyWork, type PropertyStage } from '@/lib/property-work'
import { dueRenewals } from '@/lib/renewals'
import { RenewalCards } from '@/components/renewal-cards'
import { PropertyRow } from '@/components/property-row'
import { chosenWorkspace, WorkspaceSection, WorkspaceTeamFooter } from '@/components/workspace-section'
import { PartyHomesSection } from '@/components/party-homes-section'
import { listTenancies } from '@/lib/maintenance'
import { listOwnedProperties } from '@/lib/owned-properties'

export const dynamic = 'force-dynamic'
export async function generateMetadata() {
  return { title: messages(await requestLocale(await requireAgent())).pwa.properties }
}

/// The same filters as the app's Properties tab. Stage filters narrow the active list;
/// Archived and Recently deleted are lists of their own.
const filters = [
  { key: 'all' },
  { key: 'ready-to-lease', stages: ['PRE_LEASE'] },
  { key: 'in-progress', stages: ['CHECK_IN_IN_PROGRESS', 'CHECK_OUT_IN_PROGRESS'] },
  { key: 'awaiting', stages: ['CHECK_IN_AWAITING', 'CHECK_OUT_AWAITING'] },
  { key: 'check-out-due', stages: ['CHECK_OUT_DUE'] },
  { key: 'running', stages: ['RUNNING'] },
  { key: 'open-repairs', openRepairs: true },
  { key: 'ended', stages: ['ENDED'] },
  { key: 'archived', state: 'archived' },
  { key: 'trash', state: 'trash' },
] as const satisfies readonly { key: string; stages?: PropertyStage[]; openRepairs?: boolean; state?: 'archived' | 'trash' }[]

export default async function PropertiesPage({ searchParams }: PageProps<'/properties'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const query = await searchParams
  const chosen = await chosenWorkspace(agent.id, query.workspace)
  const filter = filters.find((option) => option.key === query.filter) ?? filters[0]
  const search = typeof query.q === 'string' ? query.q.trim() : ''
  const state = 'state' in filter ? filter.state : 'active'
  const [rows, renewals, owned, landlordTenancies, tenantTenancies] = await Promise.all([
    propertyWork(agent.id, { ...chosen.filters, state }),
    dueRenewals(agent.id, new Date(), chosen.filters),
    listOwnedProperties(agent.id),
    listTenancies(agent.id, { party: 'LANDLORD' }),
    listTenancies(agent.id, { party: 'TENANT' }),
  ])
  const needle = search.toLowerCase()
  const now = new Date()
  const matchesFilter = (
    row: (typeof rows)[number],
    option: (typeof filters)[number],
  ) =>
    (!('stages' in option) || (option.stages as readonly string[]).includes(row.stage)) &&
    (!('openRepairs' in option) || row.attention.openRepairs > 0)
  const searchMatchedRows = rows.filter((row) =>
    !needle || [row.address, row.tenant, row.leadAgentName ?? ''].some((text) => text.toLowerCase().includes(needle)))
  const properties = searchMatchedRows.filter((row) => matchesFilter(row, filter))
  const hasPartyHomes = owned.length > 0 || landlordTenancies.length > 0 || tenantTenancies.length > 0
  const partyOnly = hasPartyHomes && rows.length === 0 && chosen.directory.agencies.length === 0 && filter.key === 'all' && !search
  const href = (key: string, qValue = search) => {
    const params = new URLSearchParams({
      ...(chosen.asked && { workspace: chosen.asked }),
      ...(key !== 'all' && { filter: key }),
      ...(qValue && { q: qValue }),
    })
    return `/properties${params.size ? `?${params}` : ''}`
  }

  if (partyOnly) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your homes</h1>
          <p className="mt-1 text-sm text-gray-500">Homes linked to {agent.email}.</p>
        </div>

        <PartyHomesSection
          owned={owned}
          landlordTenancies={landlordTenancies}
          tenantTenancies={tenantTenancies}
          intl={m.intl}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white px-5 py-4">
          <p className="text-sm text-gray-600">Managing properties as an agent?</p>
          <Link href="/properties/new" className="action-secondary">
            New property
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{w.properties}</h1>
          <p className="mt-1 text-sm text-gray-500">{w.everyAddressYouWorkAtTheStage}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Link href="/properties/new" className="action-primary sm:w-auto">New property</Link>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Link href={chosen.newHref} className="action-secondary min-h-11 px-3 py-2 text-sm">{w.newCheckIn}</Link>
            <Link href={chosen.moveOutHref} className="action-secondary min-h-11 px-3 py-2 text-sm">{w.startCheckOut}</Link>
          </div>
        </div>
      </div>


      <WorkspaceSection w={w} agentId={agent.id} chosen={chosen} path="/properties" />

      <RenewalCards renewals={renewals} />

      <form action="/properties" className="mb-3 flex flex-wrap gap-2 sm:flex-nowrap" role="search">
        {chosen.asked && <input type="hidden" name="workspace" value={chosen.asked} />}
        {filter.key !== 'all' && <input type="hidden" name="filter" value={filter.key} />}
        <label className="sr-only" htmlFor="property-search">{w.searchProperties}</label>
        <input
          id="property-search"
          name="q"
          defaultValue={search}
          placeholder={w.addressTenantOrAgent}
          className={search ? 'field min-w-0 basis-full sm:basis-auto sm:flex-1' : 'field min-w-0 flex-1'}
        />
        {search ? (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <button type="submit" className="action-secondary min-h-11 px-3 text-sm sm:shrink-0">{w.search}</button>
            <Link href={href(filter.key, '')} className="action-secondary min-h-11 px-3 text-sm sm:shrink-0">
              Clear
            </Link>
          </div>
        ) : (
          <button type="submit" className="action-secondary min-h-11 shrink-0">{w.search}</button>
        )}
      </form>
      <ViewTabs label={w.propertyStage} className="mb-6">
        {filters.map((option) => {
          const showCount = state === 'active' && !('state' in option)
          const count = showCount ? searchMatchedRows.filter((row) => matchesFilter(row, option)).length : null
          return (
            <Link
              key={option.key}
              href={href(option.key)}
              aria-current={filter.key === option.key ? 'page' : undefined}
            >
              <span>{w.propertyStageLabels[option.key]}</span>
              {count !== null && (
                <span className="ml-1.5 text-xs font-normal text-[#6b7280] tabular-nums">
                  {count}
                </span>
              )}
            </Link>
          )
        })}
      </ViewTabs>
      {filter.key === 'trash' && (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {w.trashNote}
        </p>
      )}

      {properties.length === 0 ? (
        <div className="rounded-2xl bg-[#f5f5f7] p-10 text-center">
          <p className="text-sm font-medium">
            {search ? w.noPropertiesMatchYourSearch : filter.key === 'all' ? w.homeNoProperties : w.noPropertiesInStage(w.propertyStageLabels[filter.key])}
          </p>
          {filter.key === 'all' && !search ? (
            <>
              <p className="mx-auto mt-1 max-w-sm text-sm text-[#52525b]">{w.startACheckInWhenYouNextLabel}</p>
              <Link href="/properties/new" className="action-secondary mt-4 inline-flex">
                New property
              </Link>
            </>
          ) : (
            <Link href={href('all', '')} className="action-secondary mt-4 inline-flex">
              Show all properties
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
          {properties.map((property) => (
            <PropertyRow
              key={property.id}
              property={property}
              intl={m.intl}
              restoreBefore={w.restoreBefore}
              now={now}
            />
          ))}
        </ul>
      )}
      {hasPartyHomes && (
        <div className="mt-10">
          <PartyHomesSection
            owned={owned}
            landlordTenancies={landlordTenancies}
            tenantTenancies={tenantTenancies}
            intl={m.intl}
          />
        </div>
      )}
      <WorkspaceTeamFooter w={w} chosen={chosen} />
    </div>
  )
}
