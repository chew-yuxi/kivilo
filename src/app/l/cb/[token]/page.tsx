import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCobrokeListing } from '@/lib/listings'
import { ListingPublicView } from '@/components/listing-public-view'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const listing = await getCobrokeListing(token)
  if (!listing) return { title: 'Listing not found', robots: { index: false, follow: false } }
  const price = listing.askingPrice
    ? `${listing.currency} ${listing.askingPrice.toLocaleString('en-SG')}${listing.listingType === 'RENT' ? '/mo' : ''}`
    : null
  const description = [price, listing.address, listing.description?.slice(0, 140)]
    .filter(Boolean)
    .join(', ')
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
    robots: { index: false, follow: false },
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

export default async function CobrokeListingPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const listing = await getCobrokeListing(token)
  if (!listing) notFound()

  return <ListingPublicView listing={listing} source="cobroke" cobrokeToken={token} />
}
