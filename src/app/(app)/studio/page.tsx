import Link from 'next/link'
import { requireAgent } from '@/lib/auth'
import { getStudioOverview } from '@/lib/listings'
import { chosenWorkspace, WorkspaceSection } from '@/components/workspace-section'
import { MarketingDemoShowcase, NewCampaignPicker } from '@/components/marketing-demo-showcase'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Marketing' }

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

  const campaigns = studio.properties.filter(
    (property) => property.totalPhotos > 0 || property.listing !== null,
  )
  const totalViews = campaigns.reduce((sum, item) => sum + (item.listing?.views ?? 0), 0)
  const totalStaged = campaigns.reduce((sum, item) => sum + item.stagedCount, 0)
  const totalLeads = campaigns.reduce((sum, item) => sum + (item.listing?.enquiries ?? 0), 0)
  const usage = studio.stagingUsage

  const ctaLabel = usage.unlimited
    ? 'Start a marketing campaign'
    : usage.isTrial && usage.remaining > 0
      ? 'Try on your own photo (1 free)'
      : 'Start a marketing campaign'

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Marketing</h1>
          <p className="mt-1 text-sm text-gray-500">
            Stage rooms virtually, generate portal copy with nearby MRT and schools, and prove every landlord lead.
          </p>
        </div>
        <div className="action-group w-full sm:w-auto">
          <NewCampaignPicker
            properties={studio.properties.map((p) => ({
              id: p.id,
              address: p.address,
              agencyName: p.agencyName,
              totalPhotos: p.totalPhotos,
            }))}
          />
          <Link href="/properties/new" className="action-primary">
            New property
          </Link>
        </div>
      </div>

      <WorkspaceSection w={w} agentId={agent.id} chosen={chosen} path="/studio" />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Virtual staging credits ({usage.unlimited ? 'UNLIMITED' : usage.plan})
          </p>
          <p className="mt-1 text-sm font-medium text-gray-900">
            {usage.unlimited ? (
              <>Unlimited staging credits enabled</>
            ) : usage.isTrial ? (
              <>
                {usage.remaining} of {usage.limit} free trial credit left
              </>
            ) : (
              <>
                {usage.remaining} of {usage.limit} remaining this month
              </>
            )}
            <span className="ml-2 text-xs font-normal text-gray-500">
              (HDR lighting polish is unlimited and free)
            </span>
          </p>
        </div>
        {!usage.unlimited && usage.plan === 'FREE' && (
          <Link href="/account" className="action-secondary text-xs">
            Upgrade to Pro (60/mo)
          </Link>
        )}
      </div>

      {campaigns.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center">
            <p className="text-2xl font-bold text-gray-900">{totalViews}</p>
            <p className="text-xs text-gray-500">Listing views</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center">
            <p className="text-2xl font-bold text-gray-900">{totalStaged}</p>
            <p className="text-xs text-gray-500">Staged photos</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-center">
            <p className="text-2xl font-bold text-gray-900">{totalLeads}</p>
            <p className="text-xs text-gray-500">Enquiries</p>
          </div>
        </div>
      )}

      <MarketingDemoShowcase
        defaultOpen={campaigns.length === 0 || totalStaged === 0}
        ctaLabel={ctaLabel}
        properties={studio.properties.map((p) => ({
          id: p.id,
          address: p.address,
          agencyName: p.agencyName,
          totalPhotos: p.totalPhotos,
        }))}
      />

      {campaigns.length === 0 ? (
        <section className="rounded-xl border border-gray-200 bg-white p-6 text-center">
          <h2 className="text-base font-semibold text-gray-900">No active marketing campaigns yet</h2>
          <p className="mt-1 text-sm text-gray-600">
            {studio.properties.length > 0
              ? 'Choose an existing property under New campaign above, or add a new property to stage rooms and publish a tracked listing.'
              : 'Add a property to enhance room photos, stage empty spaces, and publish a tracked listing link.'}
          </p>
          <div className="mt-4">
            <Link href="/properties/new" className="action-secondary inline-flex">
              Add a property
            </Link>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Active campaigns ({campaigns.length})
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((property) => (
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
        </section>
      )}
    </div>
  )
}
