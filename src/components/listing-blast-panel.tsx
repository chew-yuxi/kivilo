'use client'

import { useRef, useState } from 'react'
import { usePwa } from '@/components/locale'
import { FloorPlanMap } from '@/components/floor-plan-map'
import { WhatsAppShareButton } from '@/components/whatsapp-share-button'
import type { PropertyFloorPlanView } from '@/lib/floor-plan-schema'
import { listingBlastWhatsAppUrl } from '@/lib/whatsapp'

export type ListingWorkspaceData = {
  propertyId: string
  propertyAddress: string
  country: string
  currency: string
  listing: {
    id: string | null
    slug: string | null
    published: boolean
    listingType: string
    title: string
    askingPrice: number | null
    bedrooms: number | null
    bathrooms: number | null
    areaSqft: number | null
    furnishing: string | null
    availableFrom: string | null
    description: string | null
    whatsappNumber: string | null
    agentName: string | null
    agentCea: string | null
    agencyName: string | null
    agencyLicence?: string | null
    agencyPhone?: string | null
    agencyAddress?: string | null
    publicAddress?: string
    portalHeadline?: string | null
    authorityConfirmedAt?: string | null
    authorityFormCode?: string | null
    closedReason?: string | null
    closedAt?: string | null
    withdrawalNoticeCopy?: string | null
    publicUrl: string | null
    cobrokeUrl?: string | null
  }
  channels: Array<{
    key: string
    label: string
    kind?: 'share' | 'portal'
    portalUrl: string | null
    portalCta: string | null
    trackedUrl: string | null
    portalCopy: string | null
  }>
  analytics: {
    totalViews: number
    uniqueVisitors: number
    photoClicks: number
    whatsappClicks: number
    callClicks: number
    enquiriesCount: number
    bySource: Array<{
      source: string
      label: string
      views: number
      uniqueVisitors: number
      photoClicks: number
      whatsappClicks: number
      callClicks: number
      enquiries: number
    }>
  }
  enquiries: Array<{
    id: string
    source: string
    sourceLabel: string
    name: string
    contact: string
    message: string | null
    createdAt: string
  }>
  floorPlans?: PropertyFloorPlanView[]
  canEditFloorPlans?: boolean
}

export function ListingBlastPanel({
  initial,
}: {
  initial: ListingWorkspaceData
}) {
  const w = usePwa()
  const [data, setData] = useState<ListingWorkspaceData>(initial)
  const [floorPlans, setFloorPlans] = useState<PropertyFloorPlanView[]>(initial.floorPlans ?? [])
  const [title, setTitle] = useState(initial.listing.title)
  const [listingType, setListingType] = useState(initial.listing.listingType)
  const [askingPrice, setAskingPrice] = useState(initial.listing.askingPrice?.toString() ?? '')
  const [bedrooms, setBedrooms] = useState(initial.listing.bedrooms?.toString() ?? '')
  const [bathrooms, setBathrooms] = useState(initial.listing.bathrooms?.toString() ?? '')
  const [areaSqft, setAreaSqft] = useState(initial.listing.areaSqft?.toString() ?? '')
  const [furnishing, setFurnishing] = useState(initial.listing.furnishing ?? '')
  const [availableFrom, setAvailableFrom] = useState(initial.listing.availableFrom ?? '')
  const [description, setDescription] = useState(initial.listing.description ?? '')
  const [whatsappNumber, setWhatsappNumber] = useState(initial.listing.whatsappNumber ?? '')
  const [agentName, setAgentName] = useState(initial.listing.agentName ?? '')
  const [agentCea, setAgentCea] = useState(initial.listing.agentCea ?? '')
  const [agencyName, setAgencyName] = useState(initial.listing.agencyName ?? '')
  const [agencyLicence, setAgencyLicence] = useState(initial.listing.agencyLicence ?? '')
  const [agencyPhone, setAgencyPhone] = useState(initial.listing.agencyPhone ?? '')
  const [agencyAddress, setAgencyAddress] = useState(initial.listing.agencyAddress ?? '')
  const [confirmExternalAuthority, setConfirmExternalAuthority] = useState(
    initial.listing.authorityFormCode === 'EXTERNAL_SIGNED' &&
      Boolean(initial.listing.authorityConfirmedAt),
  )
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [verificationNote, setVerificationNote] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const inFlightRef = useRef<'generate' | 'save' | null>(null)

  async function generateCopy() {
    if (inFlightRef.current !== null) return
    inFlightRef.current = 'generate'
    setGenerating(true)
    setStatusMsg(null)
    setVerificationNote(null)
    setErrorMsg(null)
    try {
      const response = await fetch(`/api/v1/properties/${data.propertyId}/listing/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          listingType,
          askingPrice: askingPrice.trim() ? Number(askingPrice) : null,
          bedrooms: bedrooms.trim() ? Number(bedrooms) : null,
          bathrooms: bathrooms.trim() ? Number(bathrooms) : null,
          areaSqft: areaSqft.trim() ? Number(areaSqft) : null,
          furnishing: furnishing || null,
          highlights: description.trim() || null,
        }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string }
        setErrorMsg(body.message ?? 'Could not generate description right now. Please try again.')
        return
      }
      const generated = (await response.json()) as {
        headline: string
        description: string
        verified?: boolean
        verificationNote?: string | null
      }
      if (generated.headline) setTitle(generated.headline)
      if (generated.description) setDescription(generated.description)
      if (!generated.verified && generated.verificationNote) {
        setVerificationNote(generated.verificationNote)
      }
      setStatusMsg(
        generated.verified
          ? 'Verified with OneMap and MOE data. Review before publishing.'
          : 'Drafted description from your property details. Review before publishing.',
      )
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.')
    } finally {
      inFlightRef.current = null
      setGenerating(false)
    }
  }

  async function saveListing(publishedOverride?: boolean) {
    if (inFlightRef.current !== null) return
    inFlightRef.current = 'save'
    setSaving(true)
    setStatusMsg(null)
    setErrorMsg(null)
    try {
      const response = await fetch(`/api/v1/properties/${data.propertyId}/listing`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          published: publishedOverride ?? data.listing.published,
          ...(publishedOverride === true && data.listing.closedReason ? { reopenClosed: true } : {}),
          listingType,
          title: title.trim() || data.listing.publicAddress || data.propertyAddress,
          askingPrice: askingPrice.trim() ? Number(askingPrice) : null,
          bedrooms: bedrooms.trim() ? Number(bedrooms) : null,
          bathrooms: bathrooms.trim() ? Number(bathrooms) : null,
          areaSqft: areaSqft.trim() ? Number(areaSqft) : null,
          furnishing: furnishing || null,
          availableFrom: availableFrom || null,
          description: description.trim() || null,
          whatsappNumber: whatsappNumber.trim() || null,
          agentName: agentName.trim() || null,
          agentCea: agentCea.trim() || null,
          agencyName: agencyName.trim() || null,
          agencyLicence: agencyLicence.trim() || null,
          agencyPhone: agencyPhone.trim() || null,
          agencyAddress: agencyAddress.trim() || null,
          confirmExternalAuthority,
        }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string }
        setErrorMsg(body.message ?? 'Could not save listing. Check the fields and try again.')
        return
      }
      const updated = (await response.json()) as ListingWorkspaceData
      setData(updated)
      setConfirmExternalAuthority(
        updated.listing.authorityFormCode === 'EXTERNAL_SIGNED' &&
          Boolean(updated.listing.authorityConfirmedAt),
      )
      if (updated.floorPlans) setFloorPlans(updated.floorPlans)
      setStatusMsg(updated.listing.published ? 'Listing is live and ready to share.' : 'Listing saved as draft.')
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not reach the server. Check your connection and try again.')
    } finally {
      inFlightRef.current = null
      setSaving(false)
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000)
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Shareable listing &amp; portal blast</h2>
          <p className="mt-1 text-sm text-gray-500">
            {data.country === 'MY'
              ? 'Publish a Kivilo listing link, copy tracked links for PropertyGuru MY, iProperty, EdgeProp MY, Mudah.my and WhatsApp, and see which channel brings enquiries.'
              : 'Publish a Kivilo listing link, copy tracked links for PropertyGuru, 99.co, EdgeProp and WhatsApp, and see which channel brings enquiries.'}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            data.listing.published ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
          }`}
        >
          {data.listing.published ? 'Published' : 'Draft'}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-gray-600">Headline</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="field mt-1 w-full"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">Listing type</label>
          <select
            value={listingType}
            onChange={(e) => {
              const next = e.target.value
              setListingType(next)
              if (
                data.listing.authorityFormCode === 'EXTERNAL_SIGNED' &&
                Boolean(data.listing.authorityConfirmedAt) &&
                next !== data.listing.listingType
              ) {
                setConfirmExternalAuthority(false)
              }
            }}
            className="field mt-1 w-full"
          >
            <option value="RENT">For Rent</option>
            <option value="SALE">For Sale</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">
            Asking price ({data.currency})
          </label>
          <input
            type="number"
            min={0}
            value={askingPrice}
            onChange={(e) => setAskingPrice(e.target.value)}
            placeholder={listingType === 'RENT' ? '6800' : '2400000'}
            className="field mt-1 w-full"
          />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <div>
            <label className="block text-xs font-medium text-gray-600">Beds</label>
            <input type="number" min={0} value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} className="field mt-1 w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600">Baths</label>
            <input type="number" min={0} value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} className="field mt-1 w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600">Size (sqft)</label>
            <input type="number" min={100} value={areaSqft} onChange={(e) => setAreaSqft(e.target.value)} className="field mt-1 w-full" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">Furnishing</label>
          <select value={furnishing} onChange={(e) => setFurnishing(e.target.value)} className="field mt-1 w-full">
            <option value="">Not specified</option>
            <option value="FULLY_FURNISHED">Fully furnished</option>
            <option value="PARTIALLY_FURNISHED">Partially furnished</option>
            <option value="UNFURNISHED">Unfurnished</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">Available from</label>
          <input type="date" value={availableFrom} onChange={(e) => setAvailableFrom(e.target.value)} className="field mt-1 w-full" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">WhatsApp / contact number</label>
          <input type="text" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+65 9123 4567" className="field mt-1 w-full" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">Agent name</label>
          <input type="text" value={agentName} onChange={(e) => setAgentName(e.target.value)} className="field mt-1 w-full" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">
            {data.country === 'MY' ? 'BOVAEP REN / REA / PEA tag' : 'CEA registration'}
          </label>
          <input
            type="text"
            value={agentCea}
            onChange={(e) => {
              const next = e.target.value
              setAgentCea(next)
              if (
                data.listing.authorityFormCode === 'EXTERNAL_SIGNED' &&
                Boolean(data.listing.authorityConfirmedAt) &&
                next.trim().toLowerCase() !== (data.listing.agentCea ?? '').trim().toLowerCase()
              ) {
                setConfirmExternalAuthority(false)
              }
            }}
            placeholder={data.country === 'MY' ? 'REN12345' : 'R012345A'}
            className="field mt-1 w-full"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">
            {data.country === 'MY' ? 'Real estate firm name' : 'Agency name'}
          </label>
          <input
            type="text"
            value={agencyName}
            onChange={(e) => {
              const next = e.target.value
              setAgencyName(next)
              if (
                data.listing.authorityFormCode === 'EXTERNAL_SIGNED' &&
                Boolean(data.listing.authorityConfirmedAt) &&
                next.trim().toLowerCase() !== (data.listing.agencyName ?? '').trim().toLowerCase()
              ) {
                setConfirmExternalAuthority(false)
              }
            }}
            placeholder={data.country === 'MY' ? 'Kivilo Realty Sdn Bhd' : 'Harbour Homes'}
            className="field mt-1 w-full"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">
            {data.country === 'MY' ? 'Firm registration (E / VE / VEPM)' : 'Agency licence'}
          </label>
          <input
            type="text"
            value={agencyLicence}
            onChange={(e) => setAgencyLicence(e.target.value)}
            placeholder={data.country === 'MY' ? 'E(1)1234' : 'L3008022J'}
            className="field mt-1 w-full"
          />
        </div>
        {data.country === 'MY' && (
          <>
            <div>
              <label className="block text-xs font-medium text-gray-600">Firm office phone</label>
              <input
                type="text"
                value={agencyPhone}
                onChange={(e) => setAgencyPhone(e.target.value)}
                placeholder="+60 3 2123 4567"
                className="field mt-1 w-full"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-gray-600">Firm address (optional)</label>
              <input
                type="text"
                value={agencyAddress}
                onChange={(e) => setAgencyAddress(e.target.value)}
                placeholder="Level 12, Menara KL, 50450 Kuala Lumpur"
                className="field mt-1 w-full"
              />
            </div>
          </>
        )}
        <div className="sm:col-span-2 rounded-xl border border-gray-200 bg-gray-50 p-3.5">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm font-medium text-gray-900">
            <input
              type="checkbox"
              checked={confirmExternalAuthority}
              onChange={(e) => setConfirmExternalAuthority(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span>I hold signed written owner authority to market this property</span>
          </label>
          <p className="mt-1 pl-6.5 text-xs text-gray-500">
            {data.country === 'MY'
              ? 'Required before publishing under BOVAEP advertising rules.'
              : listingType === 'SALE'
                ? 'Required before publishing a sale listing.'
                : data.listing.authorityFormCode === 'FORM_3' ||
                    data.listing.authorityFormCode === 'FORM_7'
                  ? `Active CEA ${data.listing.authorityFormCode === 'FORM_7' ? 'Form 7' : 'Form 3'} on file. Tick this box if you also hold external written authority.`
                  : 'Required for publishing unless an in-force CEA Form 3 or Form 7 landlord agreement is completed on Kivilo.'}
          </p>
        </div>
        <div className="sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-medium text-gray-600">Highlights &amp; description</label>
            <button
              type="button"
              disabled={generating || saving}
              onClick={() => void generateCopy()}
              className="text-link inline-flex min-h-11 items-center text-xs font-semibold disabled:opacity-50"
            >
              {generating ? 'Checking OneMap and MOE data...' : 'Generate verified description (free)'}
            </button>
          </div>
          <textarea
            rows={7}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Bright corner unit, 5 min walk to MRT, unblocked city view..."
            className="field mt-1 w-full"
          />
          <p className="mt-1 text-xs text-gray-500">
            Verified via OneMap and MOE data. Free: 3/day (0 staging credits), Pro: unlimited.
          </p>
        </div>
      </div>

      {verificationNote && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {verificationNote}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {statusMsg}
        </p>
      )}

      <div className="action-group">
        <button
          type="button"
          disabled={saving || generating}
          onClick={() => void saveListing(true)}
          className="action-primary"
        >
          {saving ? 'Saving...' : data.listing.published ? 'Save & update listing' : 'Publish listing'}
        </button>
        {data.listing.published ? (
          <>
            <button
              type="button"
              disabled={saving || generating}
              onClick={() => void saveListing(false)}
              className="action-secondary"
            >
              Unpublish
            </button>
            {data.listing.publicUrl && (
              <>
                <WhatsAppShareButton
                  href={listingBlastWhatsAppUrl({
                    address: data.listing.publicAddress ?? data.propertyAddress,
                    listingUrl:
                      data.channels.find((ch) => ch.key === 'whatsapp')?.trackedUrl ??
                      data.listing.publicUrl,
                    title:
                      data.listing.portalHeadline ||
                      data.listing.publicAddress ||
                      data.propertyAddress,
                    listingType,
                    country: data.country,
                    agentName: agentName.trim() || data.listing.agentName,
                    agentCea: agentCea.trim() || data.listing.agentCea,
                    whatsappNumber: whatsappNumber.trim() || data.listing.whatsappNumber,
                    agencyName: agencyName.trim() || data.listing.agencyName,
                    agencyLicence: agencyLicence.trim() || data.listing.agencyLicence || null,
                    agencyPhone: agencyPhone.trim() || data.listing.agencyPhone || null,
                  })}
                />
                <a
                  href={data.listing.publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="action-secondary"
                >
                  Preview public page
                </a>
                {data.listing.cobrokeUrl && (
                  <button
                    type="button"
                    onClick={() => void copyText('cobroke:hero', data.listing.cobrokeUrl!)}
                    className="action-secondary"
                  >
                    {copiedKey === 'cobroke:hero' ? 'Copied co-broke link' : 'Copy co-broke link'}
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          <button
            type="button"
            disabled={saving || generating}
            onClick={() => void saveListing(false)}
            className="action-secondary"
          >
            Save draft
          </button>
        )}
      </div>

      {(floorPlans.length > 0 || data.canEditFloorPlans) && (
        <div className="space-y-3 border-t border-gray-200 pt-5">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">{w.floorPlans}</h3>
            <p className="mt-0.5 text-xs text-gray-500">
              {floorPlans.length > 0 ? w.floorPlanListingNote : w.floorPlanListingEmpty}
            </p>
          </div>
          <FloorPlanMap
            propertyId={data.propertyId}
            initialFloorPlans={floorPlans}
            canEdit={Boolean(data.canEditFloorPlans)}
            compactEmpty
            onFloorPlansChange={(nextPlans) => {
              setFloorPlans(nextPlans)
              setData((prev) => ({ ...prev, floorPlans: nextPlans }))
            }}
          />
        </div>
      )}

      {data.listing.slug && (() => {
        const shareChannels = data.channels.filter((ch) => (ch.kind ?? (ch.trackedUrl ? 'share' : 'portal')) === 'share')
        const portalChannels = data.channels.filter((ch) => (ch.kind ?? (ch.trackedUrl ? 'share' : 'portal')) === 'portal')
        return (
          <div className="space-y-5 border-t border-gray-200 pt-5">
            {!data.listing.published && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950">
                Publish this listing first so share and co-broke links work.
              </p>
            )}

            {shareChannels.length > 0 && (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Share links (tracked)</h3>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Share your Kivilo listing page on WhatsApp, social posts, or with co-broke agents using an unbranded link.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {shareChannels.map((ch) => (
                    <div key={ch.key} className="rounded-xl border border-gray-200 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-gray-900">{ch.label}</p>
                      </div>
                      {ch.trackedUrl && (
                        <p className="mt-1 truncate text-xs text-gray-500">{ch.trackedUrl}</p>
                      )}
                      <div className="action-group mt-2.5">
                        {ch.key === 'whatsapp' && ch.trackedUrl && data.listing.published && (
                          <WhatsAppShareButton
                            href={listingBlastWhatsAppUrl({
                              address: data.listing.publicAddress ?? data.propertyAddress,
                              listingUrl: ch.trackedUrl,
                              title:
                                data.listing.portalHeadline ||
                                data.listing.publicAddress ||
                                data.propertyAddress,
                              listingType,
                              country: data.country,
                              agentName: agentName.trim() || data.listing.agentName,
                              agentCea: agentCea.trim() || data.listing.agentCea,
                              whatsappNumber: whatsappNumber.trim() || data.listing.whatsappNumber,
                              agencyName: agencyName.trim() || data.listing.agencyName,
                              agencyLicence:
                                agencyLicence.trim() || data.listing.agencyLicence || null,
                              agencyPhone: agencyPhone.trim() || data.listing.agencyPhone || null,
                            })}
                            compact
                          />
                        )}
                        {ch.trackedUrl && (
                          <button
                            type="button"
                            disabled={!data.listing.published}
                            onClick={() => void copyText(`link:${ch.key}`, ch.trackedUrl!)}
                            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {copiedKey === `link:${ch.key}` ? 'Copied link' : 'Copy link'}
                          </button>
                        )}
                        {ch.portalCopy && (
                          <button
                            type="button"
                            disabled={!data.listing.published}
                            onClick={() => void copyText(`copy:${ch.key}`, ch.portalCopy!)}
                            className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {copiedKey === `copy:${ch.key}` ? 'Copied text' : 'Copy caption'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {portalChannels.length > 0 && (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Portal copy kit</h3>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Clean description without external links or contact lines so PropertyGuru, 99.co, and iProperty never flag your listing.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {portalChannels.map((ch) => (
                    <div key={ch.key} className="rounded-xl border border-gray-200 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-gray-900">{ch.label}</p>
                        {ch.portalUrl && ch.portalCta && (
                          <a
                            href={ch.portalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-link inline-flex min-h-11 items-center text-xs font-semibold"
                          >
                            {ch.portalCta} ↗
                          </a>
                        )}
                      </div>
                      <div className="action-group mt-2.5">
                        {ch.portalCopy && (
                          <button
                            type="button"
                            onClick={() => void copyText(`copy:${ch.key}`, ch.portalCopy!)}
                            className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100"
                          >
                            {copiedKey === `copy:${ch.key}` ? 'Copied clean text' : 'Copy clean text'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {data.listing.slug && (
        <div className="space-y-4 border-t border-gray-200 pt-5">
          <h3 className="text-sm font-semibold text-gray-900">Listing analytics</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-gray-50 p-3.5">
              <p className="text-xs text-gray-500">Views</p>
              <p className="mt-1 text-xl font-bold text-gray-900">{data.analytics.totalViews}</p>
              <p className="text-xs text-gray-500">{data.analytics.uniqueVisitors} unique</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-3.5">
              <p className="text-xs text-gray-500">Photo clicks</p>
              <p className="mt-1 text-xl font-bold text-gray-900">{data.analytics.photoClicks}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-3.5">
              <p className="text-xs text-gray-500">WhatsApp &amp; Calls</p>
              <p className="mt-1 text-xl font-bold text-gray-900">
                {data.analytics.whatsappClicks + data.analytics.callClicks}
              </p>
            </div>
            <div className="rounded-xl bg-brand-50 p-3.5">
              <p className="text-xs text-brand-700">Enquiries</p>
              <p className="mt-1 text-xl font-bold text-brand-700">{data.analytics.enquiriesCount}</p>
            </div>
          </div>

          {data.analytics.bySource.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Channel</th>
                    <th className="px-3 py-2 font-medium">Views</th>
                    <th className="px-3 py-2 font-medium">Unique</th>
                    <th className="px-3 py-2 font-medium">WhatsApp/Call</th>
                    <th className="px-3 py-2 font-medium">Enquiries</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.analytics.bySource.map((row) => (
                    <tr key={row.source}>
                      <td className="px-3 py-2 font-medium text-gray-900">{row.label}</td>
                      <td className="px-3 py-2">{row.views}</td>
                      <td className="px-3 py-2">{row.uniqueVisitors}</td>
                      <td className="px-3 py-2">{row.whatsappClicks + row.callClicks}</td>
                      <td className="px-3 py-2 font-semibold text-brand-700">{row.enquiries}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.enquiries.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Recent enquiries
              </h4>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                {data.enquiries.map((e) => (
                  <li key={e.id} className="p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-gray-900">
                        {e.name} <span className="font-normal text-gray-500">({e.contact})</span>
                      </p>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                        {e.sourceLabel}
                      </span>
                    </div>
                    {e.message && <p className="mt-1 text-xs text-gray-600">{e.message}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
