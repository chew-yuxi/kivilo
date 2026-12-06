import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPublicListing, sanitizeListingSource } from '@/lib/listings'
import { ListingPublicView } from '@/components/listing-public-view'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const listing = await getPublicListing(slug)
  if (!listing) return { title: 'Listing not found' }
  const price = listing.askingPrice
    ? `${listing.currency} ${listing.askingPrice.toLocaleString('en-SG')}${listing.listingType === 'RENT' ? '/mo' : ''}`
    : null
  const description = [price, listing.address, listing.description?.slice(0, 140)]
    .filter(Boolean)
    .join(' · ')
  const previewImage =
    listing.photos[0]?.url
    ?? listing.floorPlans?.find((plan) => plan.mimeType !== 'application/pdf')?.url
  const previewAlt =
    listing.photos[0]?.roomLabel
    || listing.floorPlans?.[0]?.label
    || listing.title
  const ogImages = previewImage
    ? [{ url: previewImage, alt: previewAlt }]
    : undefined
  return {
    title: `${listing.title} | Kivilo`,
    description,
    openGraph: {
      title: listing.title,
      description,
      type: 'website',
      ...(ogImages ? { images: ogImages } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: listing.title,
      description,
      ...(previewImage ? { images: [previewImage] } : {}),
    },
  }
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
