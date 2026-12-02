import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAgent } from '@/lib/auth'
import { listMarketingAssets } from '@/lib/marketing-media'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { MarketingStudio } from '@/components/marketing-studio'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Marketing photos' }

export default async function PropertyMarketingPage({
  params,
}: PageProps<'/properties/[id]/marketing'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const { id } = await params

  let workspace
  try {
    workspace = await listMarketingAssets(id, agent.id)
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) notFound()
    throw error
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <Link href={`/properties/${id}`} className="text-link inline-flex min-h-11 items-center text-sm">
          {w.propertyLabel}
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight break-words">
          {w.marketingPhotos}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          {workspace.propertyAddress} · {w.marketingPhotosSubtitle}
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
    </div>
  )
}
