'use client'

import { useEffect, useRef, useState } from 'react'
import { MarkOverlay } from '@/components/mark-overlay'
import type { StoredAnnotations } from '@/lib/annotations'

export type LightboxPhoto = {
  id: string
  ref?: string
  url: string
  posterUrl: string | null
  alt: string
  caption?: string | null
  markNotes?: string[]
  annotations: StoredAnnotations | null
}

const ZOOM_STEPS = [1, 1.75, 2.5] as const

/// Interactive photo trigger and full-screen zoomable viewer for condition reports.
/// Renders the thumbnail and its vector MarkOverlay inside the same box both inline
/// and inside the zoomed lightbox so annotations stay pixel-aligned at every scale.
export function ReportPhotoLightbox({
  photo,
  figureId,
  triggerAriaLabel,
  thumbClassName = 'block w-full',
  triggerClassName = 'relative block w-full cursor-zoom-in overflow-hidden rounded border border-gray-200 text-left',
  showCaption = true,
}: {
  photo: LightboxPhoto
  figureId?: string
  triggerAriaLabel: string
  thumbClassName?: string
  triggerClassName?: string
  showCaption?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [zoomIndex, setZoomIndex] = useState(0)
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  const zoom = ZOOM_STEPS[zoomIndex]
  const markNotes = photo.markNotes ?? []

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        setZoomIndex(0)
        setBaseSize(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function close() {
    setOpen(false)
    setZoomIndex(0)
    setBaseSize(null)
  }

  function captureBaseSize(img: HTMLImageElement | null) {
    if (!img || !img.complete || img.naturalWidth <= 0) return
    const rect = img.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      setBaseSize({ width: rect.width, height: rect.height })
    }
  }

  function applyZoom(nextIndex: number) {
    const clamped = Math.max(0, Math.min(ZOOM_STEPS.length - 1, nextIndex))
    if (clamped > 0 && !baseSize) {
      captureBaseSize(imgRef.current)
    }
    if (clamped === 0) {
      setBaseSize(null)
    }
    setZoomIndex(clamped)
  }

  function toggleZoom() {
    applyZoom(zoomIndex === 0 ? 1 : 0)
  }

  const trigger = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={triggerAriaLabel}
      className={triggerClassName}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.posterUrl ?? photo.url}
        alt={photo.alt}
        loading="lazy"
        decoding="async"
        className={thumbClassName}
      />
      <MarkOverlay annotations={photo.annotations} />
    </button>
  )

  const modal = open ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.ref ? `Photo ${photo.ref} full size` : 'Report photo full size'}
      onClick={close}
      className="fixed inset-0 z-50 flex flex-col bg-black/90 p-3 backdrop-blur-md sm:p-5 print:hidden"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/10 px-3 py-2 text-white backdrop-blur-md"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs font-medium">
          {photo.ref && (
            <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 font-mono tabular-nums">
              {photo.ref}
            </span>
          )}
          {photo.caption && (
            <span className="truncate text-white/90">{photo.caption}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyZoom(zoomIndex - 1)}
            disabled={zoomIndex === 0}
            aria-label="Zoom out"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => applyZoom(0)}
            aria-label="Reset zoom"
            className="inline-flex min-h-9 items-center justify-center rounded-full border border-white/15 bg-white/10 px-2.5 text-xs font-medium tabular-nums text-white hover:bg-white/20"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => applyZoom(zoomIndex + 1)}
            disabled={zoomIndex === ZOOM_STEPS.length - 1}
            aria-label="Zoom in"
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
          >
            +
          </button>
          <a
            href={photo.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center justify-center rounded-full border border-white/15 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/20"
          >
            Open original
          </a>
          <button
            type="button"
            onClick={close}
            aria-label="Close photo viewer"
            className="inline-flex min-h-9 items-center justify-center rounded-full border border-white/20 bg-white/15 px-3 text-xs font-semibold text-white hover:bg-white/25"
          >
            Close
          </button>
        </div>
      </div>

      <div className="mt-3 flex min-h-0 flex-1 w-full overflow-auto">
        <div
          onClick={(event) => {
            event.stopPropagation()
            toggleZoom()
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              toggleZoom()
            }
          }}
          aria-label={zoomIndex === 0 ? 'Zoom in on photo' : 'Reset photo zoom'}
          className={`relative m-auto shrink-0 ${zoomIndex === 0 ? 'cursor-zoom-in' : 'cursor-zoom-out'}`}
          style={
            zoom > 1 && baseSize
              ? { width: baseSize.width * zoom, height: baseSize.height * zoom }
              : undefined
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={photo.url}
            alt={photo.alt}
            onLoad={(event) => {
              if (zoomIndex > 0 && !baseSize) {
                captureBaseSize(event.currentTarget)
              }
            }}
            className={
              zoom > 1 && baseSize
                ? 'block h-full w-full object-contain'
                : 'block max-h-[74vh] max-w-[92vw] rounded-lg object-contain'
            }
          />
          <MarkOverlay annotations={photo.annotations} />
        </div>
      </div>

      {markNotes.length > 0 && (
        <div
          onClick={(event) => event.stopPropagation()}
          className="mx-auto mt-3 w-full max-w-3xl rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs text-white/90 backdrop-blur-md"
        >
          {markNotes.map((note) => (
            <div key={note}>{note}</div>
          ))}
        </div>
      )}
    </div>
  ) : null

  if (!showCaption) {
    return (
      <>
        {trigger}
        {modal}
      </>
    )
  }

  return (
    <figure id={figureId} className="break-inside-avoid scroll-mt-16">
      {trigger}
      {(photo.caption || markNotes.length > 0) && (
        <figcaption className="mt-1 text-xs text-gray-500">
          {photo.caption && <div>{photo.caption}</div>}
          {markNotes.map((note) => (
            <div key={note}>{note}</div>
          ))}
        </figcaption>
      )}
      {modal}
    </figure>
  )
}
