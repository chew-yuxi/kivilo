import Link from 'next/link'
import { requireAgent } from '@/lib/auth'
import { getStudioOverview } from '@/lib/listings'
import { chosenWorkspace, WorkspaceSection } from '@/components/workspace-section'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Marketing Studio' }

export default async function StudioPage({ searchParams }: PageProps<'/studio'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const query = await searchParams
  const chosen = await chosenWorkspace(agent.id, query.workspace)
  const studio = await getStudioOverview(agent.id, {
    agencyId: chosen.filters.agencyId,
    personal: chosen.filters.personal,
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Marketing Studio</h1>
          <p className="mt-1 text-sm text-gray-500">
            Enhance lighting, stage rooms virtually, publish a trackable listing and blast across portals.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Link href="/properties/new" className="action-primary flex-1 sm:flex-none">
            New property
          </Link>
        </div>
      </div>

      <WorkspaceSection w={w} agentId={agent.id} chosen={chosen} path="/studio" />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Monthly virtual staging credits ({studio.stagingUsage.plan})
          </p>
          <p className="mt-1 text-sm font-medium text-gray-900">
            {studio.stagingUsage.remaining} of {studio.stagingUsage.limit} remaining this month
            <span className="ml-2 text-xs font-normal text-gray-500">
              ({studio.stagingUsage.used} used · HDR lighting polish is unlimited and free)
            </span>
          </p>
        </div>
        {studio.stagingUsage.plan === 'FREE' && (
          <Link href="/account" className="action-secondary text-xs">
            Upgrade to Pro (30/mo)
          </Link>
        )}
      </div>

      {studio.properties.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-gray-900">No properties in this workspace yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">
            Add a property to shoot listing photos, stage rooms and generate tracked portal links.
          </p>
          <Link href="/properties/new" className="action-primary mt-4 inline-flex">
            New property
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {studio.properties.map((property) => (
            <Link
              key={property.id}
              href={`/properties/${property.id}/marketing`}
              className="group overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:border-brand-300 hover:shadow-sm"
            >
              <div className="relative aspect-[16/10] w-full bg-gray-100">
                {property.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={property.coverUrl}
                    alt={property.address}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-gray-400">
                    No marketing photos yet
                  </div>
                )}
                {property.listing?.published && (
                  <span className="absolute left-3 top-3 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    Listing live
                  </span>
                )}
              </div>
              <div className="p-4">
                <p className="truncate text-sm font-semibold text-gray-900">{property.address}</p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {property.agencyName ?? 'Personal'} · {property.hasTenancy ? 'Active tenancy' : 'Ready to lease'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-600">
                  <span className="rounded bg-gray-100 px-2 py-0.5">
                    {property.totalPhotos} {property.totalPhotos === 1 ? 'photo' : 'photos'}
                  </span>
                  {property.stagedCount > 0 && (
                    <span className="rounded bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
                      {property.stagedCount} staged
                    </span>
                  )}
                  {property.listing && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                      {property.listing.views} views · {property.listing.enquiries} enquiries
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
