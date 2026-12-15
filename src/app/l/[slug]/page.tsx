import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { buildListingShareMetadata, getPublicListing, sanitizeListingSource } from '@/lib/listings'
import { ListingPublicView } from '@/components/listing-public-view'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const listing = await getPublicListing(slug)
  return buildListingShareMetadata(listing)
}

export default async function PublicListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const query = await searchParams
  const listing = await getPublicListing(slug)
  if (!listing) notFound()

  const rawSource =
    (typeof query.src === 'string' && query.src) ||
    (typeof query.utm_source === 'string' && query.utm_source) ||
    'direct'
  const source = sanitizeListingSource(rawSource)

  return <ListingPublicView listing={listing} source={source} />
}
