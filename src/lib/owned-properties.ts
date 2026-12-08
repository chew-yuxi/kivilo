import { db } from '@/lib/db'
import { propertyLabel } from '@/lib/format'
import { propertyState } from '@/lib/property-management'
import { createDownloadUrl } from '@/lib/storage'

/// Pre-lease (or un-tenanted) properties owned by this landlord (`Property.landlordId`),
/// excluding properties where they already appear via `GET /api/v1/tenancies?party=LANDLORD`.
/// Returns only landlord-safe summary fields; never exposes agent drafts or other emails.
export async function listOwnedProperties(stakeholderId: string) {
  const properties = await db.property.findMany({
    where: {
      landlordId: stakeholderId,
      trashedAt: null,
      tenancies: { none: { landlordId: stakeholderId } },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      line1: true,
      unit: true,
      postalCode: true,
      country: true,
      type: true,
      bedrooms: true,
      bathrooms: true,
      areaSqft: true,
      archivedAt: true,
      trashedAt: true,
      createdBy: { select: { name: true } },
      agency: { select: { name: true } },
      _count: { select: { marketingAssets: true, floorPlans: true } },
      marketingAssets: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        take: 3,
        select: { variant: true, storagePath: true, posterPath: true },
      },
      listing: {
        select: {
          slug: true,
          published: true,
          _count: { select: { events: { where: { kind: 'VIEW' } }, enquiries: true } },
        },
      },
    },
  })

  return Promise.all(
    properties.map(async (property) => {
      const preferred =
        property.marketingAssets.find((asset) => asset.variant === 'STAGED')
        ?? property.marketingAssets.find((asset) => asset.variant === 'ENHANCED')
        ?? property.marketingAssets[0]
      const coverUrl = preferred
        ? await createDownloadUrl(preferred.posterPath ?? preferred.storagePath)
        : null
      return {
        id: property.id,
        address: propertyLabel(property),
        country: property.country,
        propertyType: property.type,
        state: propertyState(property),
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        areaSqft: property.areaSqft,
        agentName: property.createdBy?.name ?? null,
        agencyName: property.agency?.name ?? null,
        coverUrl,
        marketingPhotoCount: property._count.marketingAssets,
        floorPlanCount: property._count.floorPlans,
        listingSlug: property.listing?.slug ?? null,
        listingPublished: property.listing?.published ?? false,
        listingViews: property.listing?._count.events ?? 0,
        listingEnquiries: property.listing?._count.enquiries ?? 0,
      }
    }),
  )
}
