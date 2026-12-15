import Link from 'next/link'
import { requireAgent } from '@/lib/auth'
import { getStudioOverview } from '@/lib/listings'
import { chosenWorkspace, WorkspaceSection } from '@/components/workspace-section'
import { MarketingDemoShowcase, NewCampaignPicker } from '@/components/marketing-demo-showcase'
import { DeleteCampaignButton } from '@/components/delete-campaign-button'
import {
  PRO_MONTHLY_STAGINGS,
  STAGING_CREDIT_PACKS,
  billingCurrencyForCountry,
  formatBillingAmount,
} from '@/lib/plan-limits'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Studio' }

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
  const allowanceRemaining = usage.needsMoreSeats ? 0 : Math.max(0, usage.limit - usage.used)
  const topupRemaining = usage.topupRemaining
  const billingCurrency = billingCurrencyForCountry(agent.country)
  const lowestPackPrice = Math.min(
    ...Object.values(STAGING_CREDIT_PACKS).map((pack) =>
      billingCurrency === 'MYR' ? pack.priceMyr : pack.priceSgd,
    ),
  )
  const lowestPackPriceLabel = formatBillingAmount(lowestPackPrice, billingCurrency)
  const billingHref = chosen.filters.agencyId
    ? `/account?agencyId=${encodeURIComponent(chosen.filters.agencyId)}#billing`
    : '/account#billing'
  const seatsHref = chosen.filters.agencyId
    ? `/account?agencyId=${encodeURIComponent(chosen.filters.agencyId)}#plans`
    : '/account#plans'

  const ctaLabel = usage.unlimited
    ? 'Start a marketing campaign'
    : usage.isTrial && usage.remaining > 0
      ? `Try on your own photo (${usage.remaining} ${usage.remaining === 1 ? 'credit' : 'credits'} left)`
      : 'Start a marketing campaign'

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{w.studio}</h1>
          <p className="mt-1 text-sm text-gray-600">
            {agent.country === 'MY'
              ? 'Stage rooms virtually, generate portal copy with nearby MRT/LRT and amenities, and prove every landlord lead.'
              : 'Stage rooms virtually, generate portal copy with nearby MRT and schools, and prove every landlord lead.'}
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

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f5f5f7] px-5 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
            Virtual staging credits ({usage.unlimited ? 'UNLIMITED' : usage.plan})
          </p>
          <p className="mt-1 text-sm font-medium text-ink tabular-nums">
            {usage.unlimited ? (
              <>Unlimited staging credits enabled</>
            ) : usage.needsMoreSeats ? (
              <>Add team seats to unlock monthly staging credits</>
            ) : usage.isTrial ? (
              allowanceRemaining > 0 && topupRemaining > 0 ? (
                <>
                  {allowanceRemaining} trial + {topupRemaining} pack credits left ({usage.remaining} total)
                </>
              ) : allowanceRemaining === 0 && topupRemaining > 0 ? (
                <>
                  {topupRemaining} credit-pack {topupRemaining === 1 ? 'credit' : 'credits'} left (never expire)
                </>
              ) : (
                <>
                  {allowanceRemaining} of {usage.limit} free trial {allowanceRemaining === 1 ? 'credit' : 'credits'} left
                </>
              )
            ) : topupRemaining > 0 ? (
              <>
                {allowanceRemaining} monthly + {topupRemaining} pack credits left (pack credits never expire)
              </>
            ) : (
              <>
                {allowanceRemaining} of {usage.limit} monthly {allowanceRemaining === 1 ? 'credit' : 'credits'} left
              </>
            )}
            <span className="ml-2 text-xs font-normal text-[#52525b]">
              (HDR lighting polish is unlimited and free)
            </span>
          </p>
        </div>
        {!usage.unlimited && (
          <div className="action-group w-full sm:w-auto">
            {usage.needsMoreSeats && (
              <Link href={seatsHref} className="action-primary min-h-11 px-4 py-2 text-xs sm:w-auto">
                Add team seats
              </Link>
            )}
            {usage.plan === 'FREE' && !usage.needsMoreSeats && (
              <Link href={seatsHref} className="action-secondary min-h-11 px-4 py-2 text-xs">
                Upgrade to Pro ({PRO_MONTHLY_STAGINGS}/mo)
              </Link>
            )}
            <Link href={billingHref} className="action-secondary min-h-11 px-4 py-2 text-xs">
              Buy credit pack (from {lowestPackPriceLabel})
            </Link>
          </div>
        )}
      </div>

      {campaigns.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-[#f5f5f7] p-4 text-center">
            <p className="text-2xl font-bold text-ink tabular-nums">{totalViews}</p>
            <p className="text-xs text-[#52525b]">Listing views</p>
          </div>
          <div className="rounded-2xl bg-[#f5f5f7] p-4 text-center">
            <p className="text-2xl font-bold text-ink tabular-nums">{totalStaged}</p>
            <p className="text-xs text-[#52525b]">Staged photos</p>
          </div>
          <div className="rounded-2xl bg-[#f5f5f7] p-4 text-center">
            <p className="text-2xl font-bold text-ink tabular-nums">{totalLeads}</p>
            <p className="text-xs text-[#52525b]">Enquiries</p>
          </div>
        </div>
      )}

      <MarketingDemoShowcase
        agentId={agent.id}
        autoOpen={campaigns.length === 0 && totalStaged === 0}
        showEmptyTrigger={campaigns.length === 0}
        ctaLabel={ctaLabel}
        properties={studio.properties.map((p) => ({
          id: p.id,
          address: p.address,
          agencyName: p.agencyName,
          totalPhotos: p.totalPhotos,
        }))}
      />

      {campaigns.length === 0 ? (
        <section className="rounded-2xl bg-[#f5f5f7] p-6 text-center">
          <h2 className="text-base font-semibold text-ink">No active marketing campaigns yet</h2>
          <p className="mt-1 text-sm text-[#52525b]">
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
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#52525b]">
            Active campaigns ({campaigns.length})
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((property) => (
              <div
                key={property.id}
                className="group flex flex-col overflow-hidden rounded-2xl bg-[#f5f5f7] transition hover:bg-[#ececf0]"
              >
                <Link
                  href={`/properties/${property.id}/marketing`}
                  className="flex-1"
                >
                  <div className="relative aspect-[16/10] w-full bg-[#e6e6eb]">
                    {property.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={property.coverUrl}
                        alt={property.address}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-zinc-600">
                        No marketing photos yet
                      </div>
                    )}
                    {property.listing?.published && (
                      <span className="absolute left-3 top-3 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        Listing live
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <p className="truncate text-sm font-semibold text-ink">{property.address}</p>
                    <p className="mt-0.5 text-xs text-[#52525b]">
                      {property.agencyName ?? 'Personal'}, {property.hasTenancy ? 'Active tenancy' : 'Ready to lease'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-[#52525b]">
                      <span className="rounded-full bg-white px-2.5 py-0.5">
                        {property.totalPhotos} {property.totalPhotos === 1 ? 'photo' : 'photos'}
                      </span>
                      {property.stagedCount > 0 && (
                        <span className="rounded-full bg-[#fde8f1] px-2.5 py-0.5 font-medium text-brand-700">
                          {property.stagedCount} staged
                        </span>
                      )}
                      {property.pendingStagingCount > 0 && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                          Staging {property.pendingStagingCount} left
                        </span>
                      )}
                      {property.listing && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800">
                          {property.listing.views} views, {property.listing.enquiries} enquiries
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
                <div className="flex items-center justify-between border-t border-black/[0.06] px-4 py-1.5">
                  <Link
                    href={`/properties/${property.id}/marketing`}
                    className="inline-flex min-h-11 items-center text-xs font-semibold text-brand-700 hover:underline"
                  >
                    Manage campaign
                  </Link>
                  <DeleteCampaignButton
                    propertyId={property.id}
                    address={property.address}
                    compact
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
