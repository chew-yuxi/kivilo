import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAgent } from '@/lib/auth'
import { listMarketingAssets } from '@/lib/marketing-media'
import { getPropertyListingWorkspace } from '@/lib/listings'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { MarketingStudio } from '@/components/marketing-studio'
import { ListingBlastPanel } from '@/components/listing-blast-panel'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Marketing' }

export default async function PropertyMarketingPage({
  params,
}: PageProps<'/properties/[id]/marketing'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const { id } = await params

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

  return (
    <div className="mx-auto max-w-4xl space-y-8">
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
          {workspace.propertyAddress} · {w.marketingPhotosSubtitle}
        </p>
        <p className="mt-2 inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
          {workspace.stagingUsage.unlimited
            ? 'Virtual staging credits: Unlimited'
            : workspace.stagingUsage.isTrial
              ? `Virtual staging credits: ${workspace.stagingUsage.remaining} of ${workspace.stagingUsage.limit} free trial credit left`
              : `Virtual staging credits: ${workspace.stagingUsage.remaining} of ${workspace.stagingUsage.limit} left this month (${workspace.stagingUsage.plan})`}
        </p>
      </div>

      <MarketingStudio
        propertyId={workspace.propertyId}
        propertyAddress={workspace.propertyAddress}
        agentName={agent.name}
        country={workspace.country}
        initialAssets={workspace.assets}
        branding={workspace.branding}
        stagingEnabled={workspace.stagingEnabled}
      />

      <ListingBlastPanel initial={listingWorkspace} />
    </div>
  )
}
