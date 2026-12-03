'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useState } from 'react'

export type DemoProperty = {
  id: string
  address: string
  agencyName: string | null
  totalPhotos: number
}

export function NewCampaignPicker({ properties }: { properties: DemoProperty[] }) {
  const [open, setOpen] = useState(false)

  if (properties.length === 0) return null

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="action-secondary"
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
                href={`/properties/${property.id}/marketing`}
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
  defaultOpen,
  ctaLabel,
  properties,
}: {
  defaultOpen: boolean
  ctaLabel: string
  properties: DemoProperty[]
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [room, setRoom] = useState<'bedroom' | 'living'>('bedroom')
  const [split, setSplit] = useState(50)
  const [pickerOpen, setPickerOpen] = useState(false)

  function updateSplitFromPointer(clientX: number, rect: DOMRect) {
    if (!rect.width) return
    const pct = Math.min(95, Math.max(5, ((clientX - rect.left) / rect.width) * 100))
    setSplit(Math.round(pct))
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          {open ? 'Hide interactive demo' : 'See interactive demo'}
        </button>
      </div>

      {open && (
        <section className="overflow-hidden rounded-2xl bg-gray-900 p-5 text-white sm:p-6">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-brand-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Live demo
                </span>
                <span className="text-xs text-gray-300">
                  Drag slider to compare real room-locked staging
                </span>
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
                className="relative aspect-[4/3] w-full touch-none cursor-ew-resize overflow-hidden rounded-xl bg-black select-none"
              >
                <img
                  src={`/marketing-demo/${room}-after.jpg`}
                  alt="HD (2K) staged"
                  draggable={false}
                  className="pointer-events-none h-full w-full object-cover"
                />
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                >
                  <img
                    src={`/marketing-demo/${room}-before.jpg`}
                    alt="Empty unit"
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
                  style={{ left: `${split}%` }}
                />
                <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                  Empty unit
                </span>
                <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                  HD (2K) staged
                </span>
              </div>

              <input
                type="range"
                aria-label="Compare empty unit and staged photo"
                min={5}
                max={95}
                value={split}
                onChange={(event) => setSplit(Number(event.target.value))}
                className="w-full accent-brand-600"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRoom('bedroom')
                    setSplit(50)
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    room === 'bedroom'
                      ? 'bg-white text-gray-900'
                      : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                  }`}
                >
                  Master bedroom
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoom('living')
                    setSplit(50)
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    room === 'living'
                      ? 'bg-white text-gray-900'
                      : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                  }`}
                >
                  Living room
                </button>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-white">
                  Turn empty rooms into listings that lease faster
                </h2>
                <p className="mt-1 text-sm text-gray-300">
                  Walls, windows and room dimensions stay locked. Built for Singapore condos, HDB and landed homes.
                </p>
              </div>

              <ol className="space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                    1
                  </span>
                  <div>
                    <p className="font-semibold text-white">Stage & brighten in 10 seconds</p>
                    <p className="text-xs text-gray-300">
                      Free HDR lighting polish, 4 furnishing styles, plus Declutter and Blue sky &amp; twilight.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-white">Auto-write copy, MRT & 1 km schools</p>
                    <p className="text-xs text-gray-300">
                      Generate portal-ready headlines, highlights and nearby amenities in one click.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                    3
                  </span>
                  <div>
                    <p className="font-semibold text-white">Blast & prove every landlord lead</p>
                    <p className="text-xs text-gray-300">
                      Export CEA-marked photos and track views and enquiries by portal.
                    </p>
                  </div>
                </li>
              </ol>

              {properties.length > 0 ? (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPickerOpen((v) => !v)}
                    className="action-primary w-full"
                  >
                    {ctaLabel}
                  </button>
                  {pickerOpen && (
                    <div className="rounded-xl bg-gray-800 p-3 space-y-2">
                      <p className="text-xs font-semibold text-gray-300">
                        Pick a property or add a new address:
                      </p>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto">
                        <Link
                          href="/properties/new"
                          className="block rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
                        >
                          + Add new property
                        </Link>
                        {properties.map((p) => (
                          <Link
                            key={p.id}
                            href={`/properties/${p.id}/marketing`}
                            className="flex items-center justify-between rounded-lg bg-gray-900/70 px-3 py-2 text-xs text-white hover:bg-gray-900"
                          >
                            <span className="truncate font-medium">{p.address}</span>
                            <span className="ml-2 shrink-0 text-[11px] text-gray-400">
                              {p.totalPhotos > 0 ? `${p.totalPhotos} photos` : 'Start'}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <Link href="/properties/new" className="action-primary block w-full text-center">
                  {ctaLabel}
                </Link>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
