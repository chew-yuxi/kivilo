import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAgent } from '@/lib/auth'
import { listMarketingAssets } from '@/lib/marketing-media'
import { getPropertyListingWorkspace } from '@/lib/listings'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { MarketingStudio } from '@/components/marketing-studio'
import { CampaignCopyKickoff } from '@/components/campaign-copy-kickoff'
import { ListingBlastPanel } from '@/components/listing-blast-panel'
import { DeleteCampaignButton } from '@/components/delete-campaign-button'
import { ViewTabs } from '@/components/view-tabs'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Marketing' }

export default async function PropertyMarketingPage({
  params,
  searchParams,
}: PageProps<'/properties/[id]/marketing'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const [{ id }, query] = await Promise.all([params, searchParams])
  const tab = query.tab === 'listing' ? 'listing' : 'photos'
  const promptUpload = query.promptUpload === '1'

  let workspace
  let listingWorkspace
  try {
    ;[workspace, listingWorkspace] = await Promise.all([
      listMarketingAssets(id, agent.id),
      getPropertyListingWorkspace(id, agent.id),
    ])
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) notFound()
    throw error
  }

  const workspaceAgencyId =
    'agencyId' in workspace && typeof workspace.agencyId === 'string'
      ? workspace.agencyId
      : null

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-4">
            <Link href="/studio" className="text-link inline-flex min-h-11 items-center text-sm">
              Marketing
            </Link>
            <Link href={`/properties/${id}`} className="text-link inline-flex min-h-11 items-center text-sm">
              {w.propertyLabel}
            </Link>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight break-words">
            {w.marketingPhotos}
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            {workspace.propertyAddress}, {w.marketingPhotosSubtitle}
          </p>
        </div>
        {(workspace.assets.length > 0 || listingWorkspace.listing.id !== null) && (
          <DeleteCampaignButton
            propertyId={id}
            address={workspace.propertyAddress}
            redirectToStudio
          />
        )}
      </div>

      <ViewTabs label="Marketing sections">
        <Link
          href={`/properties/${id}/marketing`}
          aria-current={tab === 'photos' ? 'page' : undefined}
        >
          Photos
        </Link>
        <Link
          href={`/properties/${id}/marketing?tab=listing`}
          aria-current={tab === 'listing' ? 'page' : undefined}
        >
          Listing &amp; blast
        </Link>
      </ViewTabs>

      {tab === 'photos' ? (
        <div className="space-y-6">
          <CampaignCopyKickoff
            propertyId={workspace.propertyId}
            propertyAddress={workspace.propertyAddress}
            country={workspace.country}
            currency={listingWorkspace.currency}
            hasDescription={workspace.hasListingDescription}
            autoOpen={query.kickoff === '1' && !promptUpload}
            initialListingType={workspace.listingType}
            initialAskingPrice={workspace.listingAskingPrice}
          />
          <MarketingStudio
            propertyId={workspace.propertyId}
            propertyAddress={workspace.propertyAddress}
            agentName={agent.name}
            country={workspace.country}
            agencyId={workspaceAgencyId}
            promptUpload={promptUpload}
            initialAssets={workspace.assets}
            initialStagingJobs={workspace.stagingJobs}
            initialUsage={workspace.stagingUsage}
            initialFloorPlans={workspace.floorPlans ?? []}
            canEditFloorPlans={workspace.canEditFloorPlans ?? false}
            branding={workspace.branding}
            stagingEnabled={workspace.stagingEnabled}
          />
        </div>
      ) : (
        <ListingBlastPanel
          key={`${listingWorkspace.listing.id ?? 'new'}:${listingWorkspace.listing.description ?? ''}`}
          initial={listingWorkspace}
        />
      )}
    </div>
  )
}
