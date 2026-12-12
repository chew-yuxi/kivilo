'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { reportProductAction } from '@/lib/product-event-reporter'

export type DemoProperty = {
  id: string
  address: string
  agencyName: string | null
  totalPhotos: number
}

type DemoRoomSlug = 'bedroom' | 'living' | 'kitchen' | 'yard'

const DEMO_ROOMS: Array<{
  slug: DemoRoomSlug
  label: string
  propertyType: string
  beforeLabel: string
  afterLabel: string
  caption: string
}> = [
  {
    slug: 'bedroom',
    label: 'Master bedroom',
    propertyType: 'HDB 4-room, Japandi',
    beforeLabel: 'Messy room',
    afterLabel: 'Japandi staged',
    caption: 'Walls, aircon, window view and beige tiles stay locked while clutter becomes a calm oak master suite.',
  },
  {
    slug: 'living',
    label: 'Living room',
    propertyType: 'Condo, Modern Condo',
    beforeLabel: 'Messy room',
    afterLabel: 'Modern staged',
    caption: 'Balcony glass and skyline stay untouched as boxes and laundry racks clear into a bright lounge.',
  },
  {
    slug: 'kitchen',
    label: 'Kitchen',
    propertyType: 'HDB / Condo, Minimalist',
    beforeLabel: 'Cluttered',
    afterLabel: 'Decluttered',
    caption: 'Cabinets, quartz counters and cooker hood stay exact while dishes, bags and cords disappear.',
  },
  {
    slug: 'yard',
    label: 'Service yard',
    propertyType: 'Condo / Landed, Declutter',
    beforeLabel: 'Cluttered',
    afterLabel: 'Clean & bright',
    caption: 'Grilles, piping and washer alcove stay intact while pails and cartons clear into a bright utility nook.',
  },
]

const WALKTHROUGH_STORAGE_KEY = 'kivilo.marketingWalkthroughSeen'

export function NewCampaignPicker({ properties }: { properties: DemoProperty[] }) {
  const [open, setOpen] = useState(false)

  if (properties.length === 0) return null

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="action-secondary w-full sm:w-auto"
      >
        New campaign
      </button>
      {open && (
        <div className="mt-2 w-full rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:absolute sm:right-0 sm:z-20 sm:w-80">
          <div className="flex items-center justify-between gap-2 pb-2">
            <p className="text-xs font-semibold text-gray-700">Choose an existing property</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-link text-xs"
            >
              Close
            </button>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {properties.map((property) => (
              <Link
                key={property.id}
                href={`/properties/${property.id}/marketing${property.totalPhotos === 0 ? '?kickoff=1' : ''}`}
                className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-xs text-ink hover:bg-gray-50"
              >
                <span className="truncate font-medium">{property.address}</span>
                <span className="ml-2 shrink-0 text-[11px] text-gray-500">
                  {property.totalPhotos > 0 ? `${property.totalPhotos} photos` : 'Start'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function MarketingDemoShowcase({
  agentId,
  autoOpen,
  showEmptyTrigger,
  ctaLabel,
  properties,
}: {
  agentId?: string
  autoOpen: boolean
  showEmptyTrigger?: boolean
  ctaLabel: string
  properties: DemoProperty[]
}) {
  const [open, setOpen] = useState(false)
  const [roomIndex, setRoomIndex] = useState(0)
  const [viewedRooms, setViewedRooms] = useState<Set<number>>(() => new Set([0]))
  const [split, setSplit] = useState(50)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    for (const room of DEMO_ROOMS) {
      for (const variant of ['before', 'after']) {
        const img = new window.Image()
        img.src = `/marketing-demo/${room.slug}-${variant}.jpg`
      }
    }
  }, [])

  useEffect(() => {
    if (!autoOpen) return
    try {
      if (window.localStorage.getItem(WALKTHROUGH_STORAGE_KEY) === '1') return
    } catch {
      // Ignore storage access restrictions.
    }
    const timer = window.setTimeout(() => {
      setOpen(true)
      if (agentId) {
        reportProductAction(agentId, 'marketing_walkthrough_viewed', {
          trigger: 'first_visit',
          slide: 0,
        })
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [agentId, autoOpen])

  function markSeen() {
    try {
      window.localStorage.setItem(WALKTHROUGH_STORAGE_KEY, '1')
    } catch {
      // Ignore storage errors.
    }
  }

  function closeModal(action: 'dismiss' | 'start_campaign') {
    markSeen()
    if (agentId) {
      reportProductAction(agentId, 'marketing_walkthrough_completed', {
        slidesViewed: Math.max(1, viewedRooms.size),
        action,
      })
    }
    setOpen(false)
  }

  function openManual() {
    setRoomIndex(0)
    setSplit(50)
    setOpen(true)
    if (agentId) {
      reportProductAction(agentId, 'marketing_walkthrough_viewed', {
        trigger: 'empty_state',
        slide: 0,
      })
    }
  }

  function updateSplitFromPointer(clientX: number, rect: DOMRect) {
    if (!rect.width) return
    const pct = Math.min(95, Math.max(5, ((clientX - rect.left) / rect.width) * 100))
    setSplit(Math.round(pct))
  }

  const active = DEMO_ROOMS[roomIndex] ?? DEMO_ROOMS[0]

  return (
    <>
      {showEmptyTrigger && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={openManual}
            className="rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-gray-50"
          >
            Preview 4-room staging walkthrough
          </button>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Marketing walkthrough"
        >
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-gray-200 bg-white p-5 text-ink shadow-xl sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                  Marketing walkthrough
                </p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">
                  Turn messy rooms into listings that lease faster
                </h2>
                <p className="mt-0.5 text-sm text-[#52525b]">
                  Original Singapore unit examples across 4 room types. Walls, windows and dimensions stay locked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => closeModal('dismiss')}
                className="rounded-full bg-[#f5f5f7] px-3 py-1.5 text-xs font-semibold text-ink hover:bg-[#e7e7ec]"
              >
                Close
              </button>
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap gap-2">
                  {DEMO_ROOMS.map((room, idx) => (
                    <button
                      key={room.slug}
                      type="button"
                      onClick={() => {
                        setRoomIndex(idx)
                        setSplit(50)
                        setViewedRooms((prev) => new Set(prev).add(idx))
                        if (agentId) {
                          reportProductAction(agentId, 'marketing_walkthrough_viewed', {
                            trigger: 'manual',
                            slide: idx,
                          })
                        }
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        idx === roomIndex
                          ? 'bg-ink text-white'
                          : 'bg-[#f5f5f7] text-[#52525b] hover:bg-[#e7e7ec]'
                      }`}
                    >
                      {room.label}
                    </button>
                  ))}
                </div>

                <div
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId)
                    updateSplitFromPointer(event.clientX, event.currentTarget.getBoundingClientRect())
                  }}
                  onPointerMove={(event) => {
                    if (event.buttons > 0 || event.currentTarget.hasPointerCapture(event.pointerId)) {
                      updateSplitFromPointer(event.clientX, event.currentTarget.getBoundingClientRect())
                    }
                  }}
                  onPointerUp={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId)
                    }
                  }}
                  onPointerCancel={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId)
                    }
                  }}
                  className="relative aspect-[4/3] w-full touch-none cursor-ew-resize overflow-hidden rounded-2xl bg-[#f5f5f7] select-none"
                >
                  <img
                    src={`/marketing-demo/${active.slug}-after.jpg`}
                    alt={`${active.label} ${active.afterLabel}`}
                    draggable={false}
                    className="pointer-events-none h-full w-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                  >
                    <img
                      src={`/marketing-demo/${active.slug}-before.jpg`}
                      alt={`${active.label} ${active.beforeLabel}`}
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
                    style={{ left: `${split}%` }}
                  />
                  <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                    {active.beforeLabel}
                  </span>
                  <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                    {active.afterLabel}
                  </span>
                </div>

                <input
                  type="range"
                  aria-label="Compare messy room and staged photo"
                  min={5}
                  max={95}
                  value={split}
                  onChange={(event) => setSplit(Number(event.target.value))}
                  className="w-full accent-brand-600"
                />

                <p className="text-xs text-[#52525b]">
                  <span className="font-semibold text-ink">{active.propertyType}:</span>{' '}
                  {active.caption}
                </p>
              </div>

              <div className="space-y-4 rounded-2xl bg-[#f5f5f7] p-5 lg:col-span-5">
                <ol className="space-y-3 text-sm">
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-ink">Stage & brighten in 10 seconds</p>
                      <p className="text-xs text-[#52525b]">
                        Free HDR lighting polish, 4 furnishing styles, plus Declutter and Blue sky & twilight.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-ink">Auto-write copy, MRT & 1 km schools</p>
                      <p className="text-xs text-[#52525b]">
                        Generate portal-ready headlines, highlights and nearby amenities in one tap.
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-ink">Blast & prove every landlord lead</p>
                      <p className="text-xs text-[#52525b]">
                        Export CEA-marked photos and track views and enquiries by portal.
                      </p>
                    </div>
                  </li>
                </ol>

                {properties.length > 0 ? (
                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setPickerOpen((v) => !v)}
                      className="action-primary w-full"
                    >
                      {ctaLabel}
                    </button>
                    {pickerOpen && (
                      <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
                        <p className="text-xs font-semibold text-ink">
                          Pick a property or add a new address:
                        </p>
                        <div className="max-h-44 space-y-1.5 overflow-y-auto">
                          <Link
                            href="/properties/new"
                            onClick={() => closeModal('start_campaign')}
                            className="block rounded-lg border border-brand-200 bg-[#fde8f1] px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                          >
                            + Add new property
                          </Link>
                          {properties.map((p) => (
                            <Link
                              key={p.id}
                              href={`/properties/${p.id}/marketing${p.totalPhotos === 0 ? '?kickoff=1' : ''}`}
                              onClick={() => closeModal('start_campaign')}
                              className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-xs text-ink hover:bg-gray-50"
                            >
                              <span className="truncate font-medium">{p.address}</span>
                              <span className="ml-2 shrink-0 text-[11px] text-[#52525b]">
                                {p.totalPhotos > 0 ? `${p.totalPhotos} photos` : 'Start'}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <Link
                    href="/properties/new"
                    onClick={() => closeModal('start_campaign')}
                    className="action-primary block w-full text-center"
                  >
                    {ctaLabel}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => closeModal('dismiss')}
                  className="w-full py-1.5 text-center text-xs font-medium text-[#52525b] hover:text-ink"
                >
                  Not now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
