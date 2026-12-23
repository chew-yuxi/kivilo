import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { buildListingShareMetadata, loadPublicCobrokeListing } from '@/lib/listings'
import { ListingPublicView } from '@/components/listing-public-view'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const listing = await loadPublicCobrokeListing(token)
  return buildListingShareMetadata(listing, { unbranded: true })
}

export default async function CobrokeListingPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const listing = await loadPublicCobrokeListing(token)
  if (!listing) notFound()

  return <ListingPublicView listing={listing} source="cobroke" cobrokeToken={token} />
}
