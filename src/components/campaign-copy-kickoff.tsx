'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type GeneratedKickoffResult = {
  headline: string
  description: string
  summary: string
  amenities: {
    mrt: string[]
    schools: string[]
    shopping: string[]
    conveniences: string[]
  }
  verified: boolean
  verificationNote: string | null
  sources: string[]
  savedDraft?: boolean
}

export function CampaignCopyKickoff({
  propertyId,
  propertyAddress,
  country,
  currency,
  hasDescription,
  autoOpen,
  initialListingType,
  initialAskingPrice,
}: {
  propertyId: string
  propertyAddress: string
  country: string
  currency: string
  hasDescription: boolean
  autoOpen: boolean
  initialListingType: string
  initialAskingPrice: number | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(autoOpen && !hasDescription)
  const [savedInSession, setSavedInSession] = useState(false)
  const [listingType, setListingType] = useState<'RENT' | 'SALE'>(
    initialListingType === 'SALE' ? 'SALE' : 'RENT',
  )
  const [askingPrice, setAskingPrice] = useState(initialAskingPrice?.toString() ?? '')
  const [highlights, setHighlights] = useState('')
  const [generating, setGenerating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [result, setResult] = useState<GeneratedKickoffResult | null>(null)

  const isSg = country === 'SG'

  async function handleGenerate() {
    if (generating) return
    const trimmedPrice = askingPrice.trim().replace(/[\s,]/g, '')
    let parsedPrice: number | null = null
    if (trimmedPrice) {
      const n = Number(trimmedPrice)
      if (!Number.isInteger(n) || n <= 0 || n > 500_000_000) {
        setErrorMsg('Enter a whole number above 0 for asking price.')
        return
      }
      parsedPrice = n
    }

    setGenerating(true)
    setErrorMsg(null)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/listing/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          listingType,
          askingPrice: parsedPrice,
          highlights: highlights.trim() || null,
          saveDraft: true,
        }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string }
        setErrorMsg(body.message ?? 'Could not draft listing copy right now. Please try again.')
        return
      }
      const generated = (await response.json()) as GeneratedKickoffResult
      setResult(generated)
      setSavedInSession(true)
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Could not reach the server. Check your connection and try again.',
      )
    } finally {
      setGenerating(false)
    }
  }

  function finishToPhotos() {
    setOpen(false)
    router.refresh()
  }

  function finishToListingTab() {
    setOpen(false)
    router.push(`/properties/${propertyId}/marketing?tab=listing`)
    router.refresh()
  }

  return (
    <>
      {!hasDescription && !savedInSession && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f5f5f7] px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-ink">
              {isSg
                ? 'Draft verified listing copy & nearby MRT (free)'
                : 'Draft listing copy (free)'}
            </p>
            <p className="mt-0.5 text-xs text-[#52525b]">
              {isSg
                ? 'Pulls verified walk times, 1 km schools, malls and amenities from OneMap and MOE data. Uses 0 staging credits.'
                : 'Drafts a clean headline and summary from your unit details. Uses 0 staging credits.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setResult(null)
              setErrorMsg(null)
              setOpen(true)
            }}
            className="action-primary text-xs"
          >
            Draft listing copy
          </button>
        </div>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Draft your listing description"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            {result === null ? (
              <div className="space-y-4 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-ink">
                      Draft your listing description?
                    </h2>
                    <p className="mt-0.5 text-sm font-medium text-gray-800">{propertyAddress}</p>
                  </div>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => setOpen(false)}
                    className="text-link text-sm font-medium"
                  >
                    Skip
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-gray-600">
                  {isSg
                    ? 'Pull verified nearby MRT walk times, 1 km schools, malls and amenities from official Singapore map data. Free: 3/day (0 staging credits), Pro: unlimited.'
                    : 'Draft a crisp headline and description from your unit details and highlights. Free: 3/day (0 staging credits), Pro: unlimited.'}
                </p>

                <div className="grid grid-cols-2 gap-1 rounded-full bg-gray-100 p-1">
                  {(['RENT', 'SALE'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={generating}
                      onClick={() => setListingType(option)}
                      className={`min-h-10 rounded-full text-xs font-semibold transition ${
                        listingType === option
                          ? 'bg-white text-[#db2777] shadow-sm'
                          : 'text-gray-600 hover:text-ink'
                      }`}
                    >
                      {option === 'RENT' ? 'For Rent' : 'For Sale'}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700">
                    Asking price ({currency}, optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={generating}
                    value={askingPrice}
                    onChange={(e) => setAskingPrice(e.target.value)}
                    placeholder={listingType === 'RENT' ? '6800' : '2400000'}
                    className="field mt-1 w-full"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700">
                    Key highlights (optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={4000}
                    disabled={generating}
                    value={highlights}
                    onChange={(e) => setHighlights(e.target.value)}
                    placeholder="High floor, unblocked view, newly renovated"
                    className="field mt-1 w-full"
                  />
                </div>

                {errorMsg && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                    {errorMsg}
                  </p>
                )}

                <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerate()}
                    className="action-primary flex-1"
                  >
                    {generating
                      ? isSg
                        ? 'Checking OneMap & drafting...'
                        : 'Drafting listing copy...'
                      : 'Generate listing copy'}
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => setOpen(false)}
                    className="action-secondary flex-1"
                  >
                    Skip for now
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 p-6">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg font-semibold text-ink">Listing draft saved</h2>
                  <button
                    type="button"
                    onClick={finishToPhotos}
                    className="text-link text-sm font-medium"
                  >
                    Close
                  </button>
                </div>

                {result.verified ? (
                  <p className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                    Verified with OneMap &amp; MOE data
                  </p>
                ) : (
                  result.verificationNote && (
                    <p className="rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
                      {result.verificationNote}
                    </p>
                  )
                )}

                <div className="space-y-2 rounded-xl bg-[#f5f5f7] p-4">
                  <p className="text-base font-semibold text-ink">{result.headline}</p>
                  {result.amenities.mrt.length > 0 && (
                    <p className="text-sm font-medium text-gray-800">
                      MRT: {result.amenities.mrt[0]}
                    </p>
                  )}
                  {result.amenities.schools.length > 0 && (
                    <p className="text-sm text-gray-600">
                      Schools: {result.amenities.schools.slice(0, 2).join(', ')}
                    </p>
                  )}
                  <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap pt-1 font-sans text-[15px] leading-relaxed text-gray-800">
                    {result.description}
                  </pre>
                </div>

                <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse">
                  <button
                    type="button"
                    onClick={finishToPhotos}
                    className="action-primary flex-1"
                  >
                    Add &amp; stage photos
                  </button>
                  <button
                    type="button"
                    onClick={finishToListingTab}
                    className="action-secondary flex-1"
                  >
                    Edit listing &amp; publish
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
