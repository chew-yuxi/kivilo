import Link from 'next/link'
import type { listTenancies } from '@/lib/maintenance'
import type { listOwnedProperties } from '@/lib/owned-properties'

type OwnedHome = Awaited<ReturnType<typeof listOwnedProperties>>[number]
type PartyTenancy = Awaited<ReturnType<typeof listTenancies>>[number]

function TenancyHomesList({
  tenancies,
  party,
  intl,
}: {
  tenancies: PartyTenancy[]
  party: 'LANDLORD' | 'TENANT'
  intl: string
}) {
  const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString(intl, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' })

  return (
    <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#f5f5f7]">
      {tenancies.map((tenancy) => {
        const counterparty = party === 'LANDLORD' ? `Tenant: ${tenancy.tenant}` : `Landlord: ${tenancy.landlord}`
        const meta = [
          tenancy.postalCode,
          counterparty,
          `${shortDate(tenancy.startDate)} to ${shortDate(tenancy.endDate)}`,
          tenancy.agent ? `Agent: ${tenancy.agent}` : null,
          tenancy.maintenanceCases > 0
            ? `${tenancy.maintenanceCases} ${tenancy.maintenanceCases === 1 ? 'repair' : 'repairs'}`
            : null,
        ].filter(Boolean).join(', ')
        const reportLabel = tenancy.latestReport
          ? tenancy.latestReport.awaitingMySignature
            ? `Sign ${tenancy.latestReport.kind === 'CHECK_OUT' ? 'check-out' : 'check-in'}`
            : `View ${tenancy.latestReport.kind === 'CHECK_OUT' ? 'check-out' : 'check-in'}`
          : null

        return (
          <li key={tenancy.id} className="space-y-2.5 px-5 py-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink break-words">{tenancy.property}</p>
              <p className="mt-0.5 text-xs text-gray-500">{meta}</p>
              {tenancy.inspections === 0 && (
                <p className="mt-1 text-xs text-gray-600">
                  Active tenancy, no handover report attached.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tenancy.latestReport && reportLabel && (
                <Link
                  href={`/sign/${tenancy.latestReport.id}`}
                  className={tenancy.latestReport.awaitingMySignature ? 'action-primary' : 'action-secondary'}
                >
                  {reportLabel}
                </Link>
              )}
              <Link href={`/tenancies/${tenancy.id}/documents`} className="action-secondary">
                Documents
              </Link>
              <a
                href="https://kivilo.app/app"
                target="_blank"
                rel="noreferrer"
                className="text-link inline-flex min-h-9 items-center text-xs"
              >
                Open in Kivilo app for repairs
              </a>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function PartyHomesSection({
  owned,
  landlordTenancies,
  tenantTenancies,
  intl,
}: {
  owned: OwnedHome[]
  landlordTenancies: PartyTenancy[]
  tenantTenancies: PartyTenancy[]
  intl: string
}) {
  const hasOwned = owned.length > 0 || landlordTenancies.length > 0
  const hasRented = tenantTenancies.length > 0
  if (!hasOwned && !hasRented) return null

  return (
    <div className="space-y-8">
      {hasOwned && (
        <section aria-label="Homes I own" className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Homes I own</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Properties where you are the owner, including pre-lease homes and active tenancies.
            </p>
          </div>
          {owned.length > 0 && (
            <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#f5f5f7]">
              {owned.map((home) => {
                const specs = [
                  home.bedrooms != null ? `${home.bedrooms} bed` : null,
                  home.bathrooms != null ? `${home.bathrooms} bath` : null,
                  home.areaSqft != null ? `${home.areaSqft} sqft` : null,
                ].filter(Boolean).join(', ')
                const managedBy = [home.agentName ? `Agent: ${home.agentName}` : null, home.agencyName]
                  .filter(Boolean)
                  .join(', ')
                const details = [
                  home.listingPublished ? 'Listed' : 'No tenant yet',
                  specs || null,
                  managedBy || null,
                  home.listingPublished ? `${home.listingViews} views` : null,
                  home.listingPublished && home.listingEnquiries > 0 ? `${home.listingEnquiries} enquiries` : null,
                ].filter(Boolean).join(', ')

                return (
                  <li key={home.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink break-words">{home.address}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{details}</p>
                    </div>
                    {home.listingPublished && home.listingSlug && (
                      <Link href={`/l/${home.listingSlug}`} className="action-secondary">
                        View public listing
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {landlordTenancies.length > 0 && (
            <TenancyHomesList tenancies={landlordTenancies} party="LANDLORD" intl={intl} />
          )}
        </section>
      )}

      {hasRented && (
        <section aria-label="Homes I rent" className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Homes I rent</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              Active and past rentals linked to your email.
            </p>
          </div>
          <TenancyHomesList tenancies={tenantTenancies} party="TENANT" intl={intl} />
        </section>
      )}
    </div>
  )
}
