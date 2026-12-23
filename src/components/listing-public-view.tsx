'use client'

import { useEffect, useRef, useState } from 'react'
import { KiviloMark } from '@/components/kivilo-mark'
import { formatAgencyLicenceTag, formatAgentRegistrationTag } from '@/lib/listing-compliance'

type PublicPhoto = {
  id: string
  roomLabel: string
  variant: string
  isVirtuallyStaged: boolean
  url: string
  posterUrl: string | null
  originalUrl?: string | null
}

type PublicFloorPlan = {
  id: string
  label: string
  mimeType: string
  width: number | null
  height: number | null
  areaSqm: number | null
  url: string
  posterUrl: string | null
}

type PublicCobrokeAttribution = {
  name: string
  cea: string
  phone: string
  agencyName: string
  agencyLicence: string
  agencyPhone?: string | null
}

type PublicStatutoryAttribution = {
  agentName: string | null
  agentCea: string | null
  agentPhone?: string | null
  agencyName: string | null
  agencyLicence: string | null
  agencyPhone: string | null
}

type PublicListingData = {
  id: string
  slug: string
  title: string
  address: string
  postalCode: string
  propertyType: string
  country: string
  currency: string
  listingType: string
  askingPrice: number | null
  bedrooms: number | null
  bathrooms: number | null
  areaSqft: number | null
  furnishing: string | null
  floorLevel?: string | null
  availableFrom: string | null
  description: string | null
  closedReason?: string | null
  closedAt?: string | null
  whatsappNumber: string | null
  agentName: string | null
  agentCea: string | null
  agencyName: string | null
  agencyLicence?: string | null
  agencyPhone?: string | null
  cobrokeAttribution?: PublicCobrokeAttribution | null
  statutoryAttribution?: PublicStatutoryAttribution | null
  photos: PublicPhoto[]
  floorPlans?: PublicFloorPlan[]
}

function cleanWhatsAppDigits(raw: string | null, country: string): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 7) return null
  if (digits.length === 8 && country === 'SG') return `65${digits}`
  if (digits.startsWith('0') && country === 'MY') return `60${digits.slice(1)}`
  return digits
}

function formatCeaTag(raw: string | null | undefined, country: string): string | null {
  return formatAgentRegistrationTag(raw, country)
}

function formatLicenceTag(raw: string | null | undefined, country: string): string | null {
  return formatAgencyLicenceTag(raw, country)
}

function closedStatusBadge(reason: string): string {
  switch (reason) {
    case 'RENTED':
      return 'Leased'
    case 'SOLD':
      return 'Sold'
    case 'OPTION_ISSUED':
      return 'Option issued'
    default:
      return 'No longer available'
  }
}

export function ListingPublicView({
  listing,
  source,
  cobrokeToken,
}: {
  listing: PublicListingData
  source: string
  cobrokeToken?: string
}) {
  const isCobroke = Boolean(cobrokeToken)
  const isClosed = Boolean(listing.closedReason)
  const cobrokeGrant = isCobroke ? (listing.cobrokeAttribution ?? null) : null
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [showOriginal, setShowOriginal] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [selectedPlanIndex, setSelectedPlanIndex] = useState(0)
  const [planLightboxOpen, setPlanLightboxOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const viewedRef = useRef(false)
  const galleryRef = useRef<HTMLElement>(null)

  const floorPlans = listing.floorPlans ?? []
  const activePlan = floorPlans[Math.min(selectedPlanIndex, Math.max(0, floorPlans.length - 1))] ?? null

  function track(kind: 'VIEW' | 'PHOTO_CLICK' | 'WHATSAPP_CLICK' | 'CALL_CLICK' | 'SHARE_COPY', assetId?: string) {
    if (isClosed) return
    const endpoint = cobrokeToken
      ? `/api/public/listings/cb/${encodeURIComponent(cobrokeToken)}/events`
      : `/api/public/listings/${encodeURIComponent(listing.slug)}/events`
    fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ kind, source, ...(assetId ? { assetId } : {}) }),
    }).catch(() => {})
  }

  function selectPhoto(index: number) {
    setSelectedIndex(index)
    setShowOriginal(false)
    const nextPhoto = listing.photos[index]
    if (nextPhoto) track('PHOTO_CLICK', nextPhoto.id)
  }

  function stepPhoto(delta: number) {
    if (listing.photos.length <= 1) return
    const nextIndex = (selectedIndex + delta + listing.photos.length) % listing.photos.length
    selectPhoto(nextIndex)
  }

  useEffect(() => {
    if (isClosed || viewedRef.current) return
    viewedRef.current = true
    track('VIEW')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.slug, source, isClosed])

  useEffect(() => {
    if (!lightboxOpen && !planLightboxOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxOpen(false)
        setPlanLightboxOpen(false)
      } else if (lightboxOpen && e.key === 'ArrowLeft') stepPhoto(-1)
      else if (lightboxOpen && e.key === 'ArrowRight') stepPhoto(1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightboxOpen, planLightboxOpen, selectedIndex, listing.photos.length])

  async function handleCopyShare() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      track('SHARE_COPY')
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Clipboard unavailable on insecure context.
    }
  }

  if (isClosed && listing.closedReason) {
    return (
      <div className="min-h-screen bg-white text-ink">
        <header className="border-b border-black/[0.06] bg-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
            {isCobroke ? (
              <span className="text-sm font-semibold tracking-tight text-ink">
                Property showcase
              </span>
            ) : (
              <a
                href="https://kivilo.app/?utm_source=listing&utm_medium=header"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 text-ink hover:opacity-80"
              >
                <KiviloMark size={24} />
                <span className="text-[15px] font-bold tracking-tight">Kivilo</span>
              </a>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
          <div className="rounded-2xl border border-gray-200 bg-[#f5f5f7] p-8 text-center">
            <span className="inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-700 border border-gray-200">
              {closedStatusBadge(listing.closedReason)}
            </span>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight text-gray-900">
              This property is no longer available
            </h1>
            <p className="mt-2 text-sm font-medium text-gray-800">{listing.title}</p>
            <p className="mt-1 text-sm text-gray-600">{listing.address}</p>
            <p className="mt-4 text-xs leading-relaxed text-gray-500">
              Marketing for this listing has ended. Check with your agent for similar homes currently available.
            </p>
          </div>
        </main>
      </div>
    )
  }

  const activePhoto = listing.photos[selectedIndex] ?? listing.photos[0] ?? null
  const canCompareOriginal = Boolean(activePhoto?.isVirtuallyStaged && activePhoto?.originalUrl)
  const displayedPhotoUrl =
    activePhoto
      ? (canCompareOriginal && showOriginal && activePhoto.originalUrl ? activePhoto.originalUrl : activePhoto.url)
      : null

  const waDigits = cleanWhatsAppDigits(listing.whatsappNumber, listing.country)
  const waText = encodeURIComponent(
    `Hi${listing.agentName ? ` ${listing.agentName}` : ''}, I am interested in ${listing.title} (${listing.address}).`,
  )
  const whatsappUrl = !isCobroke && waDigits ? `https://wa.me/${waDigits}?text=${waText}` : null
  const telUrl =
    !isCobroke && listing.whatsappNumber
      ? `tel:${listing.whatsappNumber.replace(/[^\d+]/g, '')}`
      : null

  const cobrokeWaDigits = cobrokeGrant ? cleanWhatsAppDigits(cobrokeGrant.phone, listing.country) : null
  const cobrokeWaText = cobrokeGrant
    ? encodeURIComponent(
        `Hi ${cobrokeGrant.name}, I am interested in ${listing.title} (${listing.address}).`,
      )
    : ''
  const cobrokeWhatsappUrl =
    cobrokeGrant && cobrokeWaDigits ? `https://wa.me/${cobrokeWaDigits}?text=${cobrokeWaText}` : null
  const cobrokeTelUrl =
    cobrokeGrant && cobrokeGrant.phone
      ? `tel:${cobrokeGrant.phone.replace(/[^\d+]/g, '')}`
      : null

  const furnishingLabel =
    listing.furnishing === 'FULLY_FURNISHED'
      ? 'Fully furnished'
      : listing.furnishing === 'PARTIALLY_FURNISHED'
        ? 'Partially furnished'
        : listing.furnishing === 'UNFURNISHED'
          ? 'Unfurnished'
          : null

  const quietStatutoryLine = (() => {
    const stat = listing.statutoryAttribution
    if (!stat) return null
    const agentDetails = [
      formatCeaTag(stat.agentCea, listing.country),
      stat.agentPhone?.trim() || null,
    ].filter((part): part is string => Boolean(part))
    const agentSegment = stat.agentName?.trim()
      ? agentDetails.length > 0
        ? `${stat.agentName.trim()} (${agentDetails.join(', ')})`
        : stat.agentName.trim()
      : agentDetails.join(', ') || null

    const agencyDetails = [
      formatLicenceTag(stat.agencyLicence, listing.country),
      listing.country === 'MY' && stat.agencyPhone?.trim()
        ? `Office ${stat.agencyPhone.trim()}`
        : null,
    ].filter((part): part is string => Boolean(part))
    const agencySegment = stat.agencyName?.trim()
      ? agencyDetails.length > 0
        ? `${stat.agencyName.trim()} (${agencyDetails.join(', ')})`
        : stat.agencyName.trim()
      : agencyDetails.join(', ') || null

    const segments = [agentSegment, agencySegment].filter((part): part is string => Boolean(part))
    return segments.length > 0 ? segments.join(', ') : null
  })()

  async function handleEnquiry(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    if (!name.trim() || !contact.trim()) {
      setError('Enter your name and phone or email.')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(`/api/public/listings/${encodeURIComponent(listing.slug)}/enquiries`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          contact: contact.trim(),
          message: message.trim() || null,
          source,
          ...(website.trim() ? { website: website.trim() } : {}),
        }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string }
        setError(body.message ?? `Could not send your enquiry right now (HTTP ${response.status}).`)
        return
      }
      setSubmitted(true)
      setName('')
      setContact('')
      setMessage('')
    } catch {
      setError('Could not send your enquiry right now. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-white text-ink">
      <header className="border-b border-black/[0.06] bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center">
            {isCobroke ? (
              <span className="truncate text-sm font-semibold tracking-tight text-ink">
                {cobrokeGrant?.agencyName || listing.title}
              </span>
            ) : (
              <>
                <a
                  href="https://kivilo.app/?utm_source=listing&utm_medium=header"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 text-ink hover:opacity-80"
                >
                  <KiviloMark size={24} />
                  <span className="text-[15px] font-bold tracking-tight">Kivilo</span>
                </a>
                {listing.agencyName && (
                  <span className="truncate text-xs text-[#52525b]">, {listing.agencyName}</span>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopyShare}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#f5f5f7] px-4 py-2 text-xs font-semibold text-ink hover:bg-[#ececf0]"
          >
            {copied ? 'Link copied' : 'Share'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        {activePhoto && displayedPhotoUrl ? (
          <section ref={galleryRef} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="relative aspect-[16/10] w-full bg-gray-900">
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(true)
                  track('PHOTO_CLICK', activePhoto.id)
                }}
                aria-label={`Open ${activePhoto.roomLabel} full size`}
                className="block h-full w-full cursor-zoom-in"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayedPhotoUrl}
                  alt={
                    canCompareOriginal && showOriginal
                      ? `${activePhoto.roomLabel} (Original)`
                      : activePhoto.roomLabel
                  }
                  className="h-full w-full object-cover"
                />
              </button>
              {listing.photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepPhoto(-1)}
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-lg font-semibold text-white backdrop-blur-sm hover:bg-black/80"
                  >
                    &#8249;
                  </button>
                  <button
                    type="button"
                    onClick={() => stepPhoto(1)}
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-lg font-semibold text-white backdrop-blur-sm hover:bg-black/80"
                  >
                    &#8250;
                  </button>
                </>
              )}
              <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                  {activePhoto.roomLabel}
                </span>
                {activePhoto.isVirtuallyStaged && (
                  <span className="rounded-full bg-brand-600/90 px-3 py-1 text-xs font-semibold text-white">
                    {canCompareOriginal && showOriginal ? 'Original photo' : 'Virtually staged'}
                  </span>
                )}
              </div>
              {canCompareOriginal && (
                <div
                  role="group"
                  aria-label="Compare staged and original photo"
                  className="absolute bottom-3 left-3 inline-flex rounded-full border border-white/20 bg-black/75 p-0.5 text-xs font-semibold text-white backdrop-blur-sm"
                >
                  <button
                    type="button"
                    aria-pressed={!showOriginal}
                    onClick={() => setShowOriginal(false)}
                    className={`min-h-8 rounded-full px-3 py-1 transition ${
                      !showOriginal ? 'bg-white text-gray-900' : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Staged
                  </button>
                  <button
                    type="button"
                    aria-pressed={showOriginal}
                    onClick={() => setShowOriginal(true)}
                    className={`min-h-8 rounded-full px-3 py-1 transition ${
                      showOriginal ? 'bg-white text-gray-900' : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Original
                  </button>
                </div>
              )}
              <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
                {selectedIndex + 1} / {listing.photos.length}
              </div>
            </div>
            {listing.photos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto p-3">
                {listing.photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => selectPhoto(index)}
                    className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      index === selectedIndex ? 'border-brand-600' : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.posterUrl ?? photo.url}
                      alt={photo.roomLabel}
                      className="h-full w-full object-cover"
                    />
                    {photo.isVirtuallyStaged && (
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[11px] font-semibold text-white">
                        Staged
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500">
            {floorPlans.length > 0 ? 'Photos coming soon. Explore the floor plan below.' : 'Photos coming soon'}
          </div>
        )}

        <div className={isCobroke && !cobrokeGrant ? 'space-y-5' : 'grid gap-6 md:grid-cols-3'}>
          <div className={isCobroke && !cobrokeGrant ? 'space-y-5' : 'space-y-5 md:col-span-2'}>
            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
                  {listing.listingType === 'SALE' ? 'For Sale' : 'For Rent'}
                </span>
                {furnishingLabel && (
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                    {furnishingLabel}
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
                {listing.title}
              </h1>
              <p className="mt-1 text-sm text-gray-600">{listing.address}</p>

              {listing.askingPrice != null && (
                <p className="mt-4 text-2xl font-bold tabular-nums text-brand-600">
                  {listing.currency} {listing.askingPrice.toLocaleString('en-SG')}
                  {listing.listingType === 'RENT' && (
                    <span className="text-sm font-normal text-gray-500"> / month</span>
                  )}
                </p>
              )}

              <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-gray-100 pt-4 text-sm tabular-nums">
                <div>
                  <dt className="text-xs text-gray-500">Bedrooms</dt>
                  <dd className="font-semibold">{listing.bedrooms ?? '-'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Bathrooms</dt>
                  <dd className="font-semibold">{listing.bathrooms ?? '-'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Size</dt>
                  <dd className="font-semibold">
                    {listing.areaSqft ? `${listing.areaSqft.toLocaleString('en-SG')} sqft` : '-'}
                  </dd>
                </div>
              </dl>

              {listing.availableFrom && (
                <p className="mt-3 text-xs text-gray-500">
                  Available from{' '}
                  {new Date(`${listing.availableFrom}T00:00:00Z`).toLocaleDateString('en-SG', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </p>
              )}

              {listing.description && (
                <div className="mt-5 border-t border-gray-100 pt-4">
                  <h2 className="text-sm font-semibold text-gray-900">About this property</h2>
                  <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-gray-700">
                    {listing.description}
                  </p>
                </div>
              )}

              {listing.photos.some((p) => p.isVirtuallyStaged) && (
                <p className="mt-5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Photos marked &ldquo;Virtually staged&rdquo; show illustrative furnishing only. Architectural layout and fixtures remain unchanged.
                </p>
              )}
            </div>

            {activePlan && (
              <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">
                      {floorPlans.length > 1 ? 'Floor plans' : 'Floor plan'}
                    </h2>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {activePlan.label}
                      {activePlan.areaSqm ? ` (${Math.round(activePlan.areaSqm)} sqm)` : ''}
                    </p>
                  </div>
                  {activePlan.mimeType === 'application/pdf' ? (
                    <a
                      href={activePlan.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="action-secondary"
                    >
                      Open floor plan PDF
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPlanLightboxOpen(true)}
                      className="action-secondary"
                    >
                      View full size
                    </button>
                  )}
                </div>

                {floorPlans.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {floorPlans.map((plan, index) => (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanIndex(index)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          index === selectedPlanIndex
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        {plan.label}
                      </button>
                    ))}
                  </div>
                )}

                {activePlan.mimeType === 'application/pdf' ? (
                  <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">
                    Floor plan uploaded as a PDF document. Open the file above to inspect measurements and layout.
                  </div>
                ) : (
                  <div
                    style={{
                      aspectRatio:
                        activePlan.width && activePlan.height
                          ? `${activePlan.width} / ${activePlan.height}`
                          : '4 / 3',
                    }}
                    className="relative w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50"
                  >
                    <button
                      type="button"
                      onClick={() => setPlanLightboxOpen(true)}
                      aria-label={`Open ${activePlan.label} full size`}
                      className="block h-full w-full cursor-zoom-in"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activePlan.posterUrl ?? activePlan.url}
                        alt={activePlan.label}
                        className="h-full w-full object-contain select-none"
                      />
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>

          {isCobroke ? (
            cobrokeGrant ? (
              <aside className="space-y-4">
                <div className="rounded-2xl border border-gray-200 bg-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Presented by
                  </p>
                  <p className="mt-1 text-base font-semibold text-gray-900">
                    {cobrokeGrant.name}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-600">
                    {[
                      formatCeaTag(cobrokeGrant.cea, listing.country),
                      cobrokeGrant.agencyName,
                      formatLicenceTag(cobrokeGrant.agencyLicence, listing.country),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-gray-600">
                    {cobrokeGrant.phone}
                  </p>
                  {listing.country === 'MY' && cobrokeGrant.agencyPhone && (
                    <p className="mt-0.5 text-xs tabular-nums text-gray-500">
                      Office {cobrokeGrant.agencyPhone}
                    </p>
                  )}
                  <div className="mt-4 flex flex-col gap-2">
                    {cobrokeWhatsappUrl && (
                      <a
                        href={cobrokeWhatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => track('WHATSAPP_CLICK')}
                        className="action-primary w-full justify-center text-center"
                      >
                        WhatsApp agent
                      </a>
                    )}
                    {cobrokeTelUrl && (
                      <a
                        href={cobrokeTelUrl}
                        onClick={() => track('CALL_CLICK')}
                        className="action-secondary w-full justify-center text-center"
                      >
                        Call agent
                      </a>
                    )}
                  </div>
                </div>
              </aside>
            ) : (
              <div className="space-y-2 rounded-2xl bg-[#f5f5f7] px-5 py-4 text-center">
                <p className="text-sm text-[#52525b]">
                  Shared for viewing. Contact your agent to arrange a viewing.
                </p>
                {quietStatutoryLine && (
                  <p className="text-xs text-gray-500">
                    Listed by {quietStatutoryLine}
                  </p>
                )}
              </div>
            )
          ) : (
            <aside className="space-y-4">
              <div className="rounded-2xl border border-gray-200 bg-white p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Listed by
                </p>
                <p className="mt-1 text-base font-semibold text-gray-900">
                  {listing.agentName || 'Property Agent'}
                </p>
                {(listing.agencyName || listing.agentCea || listing.agencyLicence) && (
                  <p className="mt-0.5 text-xs text-gray-600">
                    {[
                      formatCeaTag(listing.agentCea, listing.country),
                      listing.agencyName,
                      formatLicenceTag(listing.agencyLicence, listing.country),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
                {listing.whatsappNumber && (
                  <p className="mt-1 text-xs tabular-nums text-gray-600">
                    {listing.whatsappNumber}
                  </p>
                )}
                {listing.country === 'MY' && listing.agencyPhone && (
                  <p className="mt-0.5 text-xs tabular-nums text-gray-500">
                    Office {listing.agencyPhone}
                  </p>
                )}

                <div className="mt-4 flex flex-col gap-2">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track('WHATSAPP_CLICK')}
                      className="action-primary w-full justify-center text-center"
                    >
                      WhatsApp agent
                    </a>
                  )}
                  {telUrl && (
                    <a
                      href={telUrl}
                      onClick={() => track('CALL_CLICK')}
                      className="action-secondary w-full justify-center text-center"
                    >
                      Call agent
                    </a>
                  )}
                </div>

                <form onSubmit={handleEnquiry} className="mt-5 space-y-3 border-t border-gray-100 pt-4">
                  <p className="text-sm font-semibold text-gray-900">Book a viewing</p>
                  {submitted ? (
                    <p className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                      Enquiry sent. The agent will get back to you shortly.
                    </p>
                  ) : (
                    <>
                      <input
                        type="text"
                        name="website"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        className="sr-only"
                      />
                      <div className="space-y-1">
                        <label htmlFor="enquiry-name" className="block text-xs font-medium text-gray-700">
                          Your name
                        </label>
                        <input
                          id="enquiry-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your name"
                          className="field w-full"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="enquiry-contact" className="block text-xs font-medium text-gray-700">
                          Phone or email
                        </label>
                        <input
                          id="enquiry-contact"
                          type="text"
                          required
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          placeholder="Phone or email"
                          className="field w-full"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="enquiry-message" className="block text-xs font-medium text-gray-700">
                          Message (optional)
                        </label>
                        <textarea
                          id="enquiry-message"
                          rows={3}
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          placeholder="Preferred viewing dates or questions"
                          className="field w-full"
                        />
                      </div>
                      {error && <p className="text-xs text-red-600">{error}</p>}
                      <button
                        type="submit"
                        disabled={submitting}
                        className={whatsappUrl ? 'action-secondary w-full' : 'action-primary w-full'}
                      >
                        {submitting ? 'Sending...' : 'Send enquiry'}
                      </button>
                    </>
                  )}
                </form>
              </div>
            </aside>
          )}
        </div>
      </main>
      {!isCobroke && (
        <footer className="mx-auto max-w-4xl border-t border-black/[0.06] px-4 py-6 text-center text-xs text-gray-500 sm:px-6">
          <a
            href="https://kivilo.app/virtual-staging?utm_source=listing&utm_medium=footer"
            target="_blank"
            rel="noopener noreferrer"
            className="text-gray-600 underline underline-offset-2 hover:text-gray-900"
          >
            Staged and hosted on Kivilo. Free for property agents.
          </a>
        </footer>
      )}
      {lightboxOpen && activePhoto && displayedPhotoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Property photo viewer"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-5xl flex-col items-center"
          >
            <div className="mb-3 flex w-full items-center justify-between gap-2 text-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                  {activePhoto.roomLabel}
                </span>
                {activePhoto.isVirtuallyStaged && (
                  <span className="rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold">
                    {canCompareOriginal && showOriginal ? 'Original photo' : 'Virtually staged'}
                  </span>
                )}
                {canCompareOriginal && (
                  <div
                    role="group"
                    aria-label="Compare staged and original photo"
                    className="inline-flex rounded-full border border-white/20 bg-white/10 p-0.5 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      aria-pressed={!showOriginal}
                      onClick={() => setShowOriginal(false)}
                      className={`min-h-8 rounded-full px-3 py-1 transition ${
                        !showOriginal ? 'bg-white text-gray-900' : 'text-white/85 hover:text-white'
                      }`}
                    >
                      Staged
                    </button>
                    <button
                      type="button"
                      aria-pressed={showOriginal}
                      onClick={() => setShowOriginal(true)}
                      className={`min-h-8 rounded-full px-3 py-1 transition ${
                        showOriginal ? 'bg-white text-gray-900' : 'text-white/85 hover:text-white'
                      }`}
                    >
                      Original
                    </button>
                  </div>
                )}
                <span className="text-xs tabular-nums text-gray-300">
                  {selectedIndex + 1} / {listing.photos.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close photo viewer"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/15 px-3 text-sm font-medium text-white hover:bg-white/25"
              >
                Close
              </button>
            </div>
            <div className="relative flex max-h-[78vh] w-full items-center justify-center">
              {listing.photos.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepPhoto(-1)}
                  aria-label="Previous photo"
                  className="absolute left-2 z-10 flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/70 text-xl font-semibold text-white hover:bg-black"
                >
                  &#8249;
                </button>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayedPhotoUrl}
                alt={
                  canCompareOriginal && showOriginal
                    ? `${activePhoto.roomLabel} (Original)`
                    : activePhoto.roomLabel
                }
                className="max-h-[78vh] max-w-full rounded-xl object-contain"
              />
              {listing.photos.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepPhoto(1)}
                  aria-label="Next photo"
                  className="absolute right-2 z-10 flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/70 text-xl font-semibold text-white hover:bg-black"
                >
                  &#8250;
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {planLightboxOpen && activePlan && activePlan.mimeType !== 'application/pdf' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Floor plan viewer"
          onClick={() => setPlanLightboxOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-5xl flex-col items-center"
          >
            <div className="mb-3 flex w-full items-center justify-between text-white">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                {activePlan.label}
                {activePlan.areaSqm ? ` (${Math.round(activePlan.areaSqm)} sqm)` : ''}
              </span>
              <button
                type="button"
                onClick={() => setPlanLightboxOpen(false)}
                aria-label="Close floor plan viewer"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/15 px-3 text-sm font-medium text-white hover:bg-white/25"
              >
                Close
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activePlan.url}
              alt={activePlan.label}
              className="max-h-[80vh] max-w-full rounded-xl bg-white object-contain"
            />
          </div>
        </div>
      )}
    </div>
  )
}
