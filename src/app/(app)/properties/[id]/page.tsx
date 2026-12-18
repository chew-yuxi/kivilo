import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'
import { CheckOutButton } from '@/components/check-out-button'
import { LandlordInviteButton, PartyInviteButton } from '@/components/landlord-invite-button'
import { NewTenancyCard } from '@/components/new-tenancy-card'
import { StartTenancyInspectionButton } from '@/components/start-tenancy-inspection-button'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { requireAgent } from '@/lib/auth'
import { contactSuggestions } from '@/lib/contacts'
import { propertyOverview } from '@/lib/property-work'
import { StatusBadge } from '@/components/status-badge'
import { PropertyStagePill } from '@/components/property-stage-pill'
import { PropertyDetailsCard } from '@/components/property-details-card'
import { FloorPlanMap } from '@/components/floor-plan-map'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Property' }


/// Everything at one address the viewer works, as the app's property page: every term's
/// reports, newest first, and the way to its documents, history and settings.
export default async function PropertyPage({
  params,
  searchParams,
}: PageProps<'/properties/[id]'>) {
  const agent = await requireAgent()
  const m = messages(await requestLocale(agent))
  const w = m.pwa
  const shortDate = (iso: string) => new Date(iso).toLocaleDateString(m.intl, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' })
  const [{ id }, query] = await Promise.all([params, searchParams])
  const addTenancy = query.addTenancy === '1'
  const isRenewalGoal = query.goal === 'renewal'
  const nextAction = query.next === 'check_out' ? 'check_out' : undefined
  let property
  let contacts
  try {
    ;[property, contacts] = await Promise.all([
      propertyOverview(id, agent.id),
      contactSuggestions(agent.id),
    ])
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) notFound()
    throw error
  }
  const current = property.terms[0] ?? null
  const renewableTerm = property.terms.find((term) => term.canRenew) ?? null
  if (isRenewalGoal && renewableTerm) {
    redirect(`/renewals/${encodeURIComponent(renewableTerm.tenancyId)}`)
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <Link href="/properties" className="text-link inline-flex min-h-11 items-center text-sm">{w.backToProperties}</Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight break-words">{property.address}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {[
            current ? current.tenant : property.landlordName ? `Landlord: ${property.landlordName}` : null,
            current?.agencyName ?? property.agencyName ?? 'Personal',
          ].filter(Boolean).join(', ')}
        </p>
        {property.landlordEmail ? (
          <p className="mt-1 text-xs text-gray-500">
            Appears in their Homes I own when they sign in with {property.landlordEmail}.
          </p>
        ) : !current && property.landlordName ? (
          <p className="mt-1 text-xs text-gray-500">
            Add their email in Property details so this home appears in their Homes I own.
          </p>
        ) : null}
        {property.canInviteLandlord && property.landlordEmail && property.landlordName && (
          <LandlordInviteButton
            propertyId={property.id}
            address={property.address}
            landlordName={property.landlordName}
            landlordEmail={property.landlordEmail}
            initialInvitedAt={property.landlordInvitedAt}
          />
        )}
        {current && (
          property.tenantEmail ? (
            <p className="mt-1 text-xs text-gray-500">
              Appears in their Homes I rent when they sign in with {property.tenantEmail}.
            </p>
          ) : current.canEditDetails ? (
            <p className="mt-1 text-xs text-gray-500">
              Add the tenant email in Tenancy details so this home appears in their Homes I rent.
            </p>
          ) : null
        )}
        {property.canInviteTenant && property.tenantEmail && property.tenantName && (
          <PartyInviteButton
            role="TENANT"
            propertyId={property.id}
            address={property.address}
            partyName={property.tenantName}
            partyEmail={property.tenantEmail}
            initialInvitedAt={property.tenantInvitedAt}
          />
        )}
        <div className="mt-3">
          <PropertyStagePill stage={property.stage} label={w.propertyStageLabels[property.stage]} />
        </div>
        <div className="action-group mt-4">
          {property.nextInspectionId && property.state !== 'TRASHED' && (
            <Link href={`/inspections/${property.nextInspectionId}`} className="action-primary">
              {w.open} {property.nextInspectionKind === 'CHECK_OUT' ? 'check-out' : 'check-in'}
            </Link>
          )}
          {property.canOpenMarketing && (
            <Link
              href={`/properties/${property.id}/marketing${property.marketingPhotoCount === 0 && !property.listing ? '?kickoff=1' : ''}`}
              className={property.nextInspectionId ? 'action-secondary' : 'action-primary'}
            >
              Marketing &amp; listing
            </Link>
          )}
          {!current && property.state === 'ACTIVE' && (
            <Link href={`/inspections/new?propertyId=${encodeURIComponent(property.id)}`} className="action-secondary">
              {w.newCheckIn}
            </Link>
          )}
        </div>
      </div>

      <PropertyDetailsCard
        property={{
          id: property.id,
          line1: property.line1,
          unit: property.unit,
          postalCode: property.postalCode,
          propertyType: property.propertyType,
          country: property.country,
          bedrooms: property.bedrooms,
          bathrooms: property.bathrooms,
          areaSqft: property.areaSqft,
          landlordName: property.landlordName,
          landlordEmail: property.landlordEmail,
          canEditLandlord: !current,
          canEditPropertyDetails: property.canEditPropertyDetails,
          propertyDetailsLockedReason: property.propertyDetailsLockedReason,
        }}
        contacts={contacts}
      />

      {property.state === 'TRASHED' && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5" role="status">
          <h2 className="font-semibold text-ink">In Recently deleted</h2>
          <p className="mt-1 text-sm text-amber-950">
            This property is hidden from active work and its reports cannot be opened until it is restored.
          </p>
          <Link href={`/properties/${property.id}/settings`} className="action-primary mt-3 inline-flex w-auto">
            {w.propertySettings}
          </Link>
        </section>
      )}

      {(!current || isRenewalGoal) && property.state === 'ACTIVE' && (
        <NewTenancyCard
          propertyId={property.id}
          country={property.country}
          currency={property.currency}
          defaultLandlordName={property.landlordName}
          defaultLandlordEmail={property.landlordEmail}
          contacts={contacts}
          initialOpen={addTenancy || isRenewalGoal}
          initialIsRenewal={isRenewalGoal}
          afterCreateNext={nextAction}
        />
      )}

      {!current && property.state !== 'TRASHED' && (
        <section className="rounded-2xl bg-[#f5f5f7] p-5">
          <h2 className="font-semibold text-ink">Ready to market &amp; lease</h2>
          <p className="mt-1 text-sm text-[#52525b]">
            Upload and stage listing photos, publish a tracked link for PropertyGuru, 99.co or PropNex, or start a check-in once a tenant signs.
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-[#52525b]">
            <span>{property.marketingPhotoCount} marketing {property.marketingPhotoCount === 1 ? 'photo' : 'photos'}</span>
            {property.listing?.published && (
              <span className="font-semibold text-emerald-700">
                Listing live, {property.listing.views} views, {property.listing.enquiries} enquiries
              </span>
            )}
          </div>
        </section>
      )}

      {property.terms.map((term) => (
        <section key={term.tenancyId} aria-label={term === current ? 'Current tenancy' : 'Earlier tenancy'}>
          <h2 className="font-semibold">{term === current ? w.currentTenancy : w.earlierTenancy}</h2>
          <p className="mt-1 text-sm text-[#52525b]">
            {[term.tenant, `${shortDate(term.startDate)} ${w.labelTo} ${shortDate(term.endDate)}`, term.leadAgentName].filter(Boolean).join(', ')}
          </p>
          {term.reports.length > 0 ? (
            <ul className="mt-3 divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-[#f5f5f7]">
              {term.reports.map((report) => (
                <li key={report.id}>
                  {property.state === 'TRASHED' ? (
                    <div className="flex items-center gap-4 px-5 py-4 text-gray-500">
                      <span className="min-w-0 flex-1 text-sm font-medium">
                        {report.kind === 'CHECK_IN' ? 'Check-in' : 'Check-out'}
                      </span>
                      <StatusBadge status={report.status} />
                    </div>
                  ) : (
                    <Link href={`/inspections/${report.id}`} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-[#ececf0]">
                      <span className="min-w-0 flex-1 text-sm font-medium">
                        {report.kind === 'CHECK_IN' ? 'Check-in' : 'Check-out'}
                      </span>
                      <StatusBadge status={report.status} />
                      <span aria-hidden="true" className="text-xl text-gray-500">›</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-2xl bg-[#f5f5f7] px-5 py-4 text-sm text-[#52525b]">
              Active tenancy without a handover report yet.
            </p>
          )}
          <div className="action-group mt-3">
            {term.canStartCheckIn && (
              <StartTenancyInspectionButton tenancyId={term.tenancyId} kind="CHECK_IN" label="Start check-in" />
            )}
            {term.startCheckOutFrom ? (
              <CheckOutButton compact baselineId={term.startCheckOutFrom} existingCheckOutId={null} />
            ) : term.canStartCheckOut ? (
              <StartTenancyInspectionButton tenancyId={term.tenancyId} kind="CHECK_OUT" label={w.startCheckOut} />
            ) : null}
            {term.canOpenDocuments && (
              <Link href={`/tenancies/${term.tenancyId}/documents`} className="action-secondary">{w.documents}</Link>
            )}
            {term.canRenew && (
              <Link href={`/renewals/${term.tenancyId}`} className="action-secondary">
                Renew lease
              </Link>
            )}
            {property.country === 'SG' && property.state !== 'TRASHED' && term.monthlyRent !== null && (
              <Link
                href={`/properties/${property.id}/cea?tenancyId=${encodeURIComponent(term.tenancyId)}`}
                className="action-secondary"
              >
                CEA Forms &amp; Compliance
              </Link>
            )}
          </div>
        </section>
      ))}

      {property.state !== 'TRASHED' && (property.floorPlans.length > 0 || property.canEditFloorPlans) && (
        <section aria-label={w.floorPlans}>
          <h2 className="font-semibold">{w.floorPlans}</h2>
          <div className="mt-3">
            <FloorPlanMap
              propertyId={property.id}
              initialFloorPlans={property.floorPlans}
              canEdit={property.canEditFloorPlans}
            />
          </div>
        </section>
      )}

      <section aria-label={w.more}>
        <h2 className="font-semibold">{w.more}</h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {property.canOpenMarketing && (
            <Link href={`/properties/${property.id}/marketing`} className="action-secondary">{w.marketingPhotos}</Link>
          )}
          <Link href={`/properties/${property.id}/history`} className="action-secondary">{w.history}</Link>
          <Link href={`/properties/${property.id}/settings`} className="action-secondary">{w.settingsAndDangerZone}</Link>
        </div>
      </section>
    </div>
  )
}
