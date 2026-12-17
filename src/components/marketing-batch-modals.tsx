'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { PRO_MONTHLY_STAGINGS, STAGING_CREDIT_COST } from '@/lib/plan-limits'
import type {
  MarketingAssetView,
  StagingJobView,
  StagingUsageView,
} from '@/lib/marketing-media'
import type { MarketingStagingStyle } from '@/generated/prisma'

export const STAGING_STYLE_OPTIONS: Array<{ value: MarketingStagingStyle; label: string }> = [
  { value: 'MODERN_CONDO', label: 'Modern condo' },
  { value: 'JAPANDI', label: 'Japandi' },
  { value: 'LUXURY_GCB', label: 'Luxury GCB' },
  { value: 'MINIMALIST', label: 'Minimalist' },
  { value: 'DECLUTTER_ONLY', label: 'Declutter only' },
  { value: 'DAY_TO_DUSK', label: 'Blue sky & twilight' },
]

export type StagingQualityTier = 'STANDARD' | 'STUDIO_HD'

export type ComposerSlot = {
  slotId: string
  localPreviewUrl: string | null
  name: string
  uploadStatus: 'uploading' | 'ready' | 'error'
  uploadError?: string
  asset?: MarketingAssetView
  roomLabel: string
  action: 'stage' | 'skip'
  style: MarketingStagingStyle
  reason: string | null
  manualOverride: boolean
}

export type ReviewPair = {
  root: MarketingAssetView
  staged: MarketingAssetView
}

export function stagingStyleOptions(
  country?: string,
): Array<{ value: MarketingStagingStyle; label: string }> {
  if (country !== 'MY') return STAGING_STYLE_OPTIONS
  return STAGING_STYLE_OPTIONS.map((item) =>
    item.value === 'LUXURY_GCB' ? { ...item, label: 'Luxury bungalow' } : item,
  )
}

export function styleLabel(style: MarketingStagingStyle, country?: string): string {
  return (
    stagingStyleOptions(country).find((item) => item.value === style)?.label ?? style
  )
}

export function BatchComposerModal({
  open,
  country,
  slots,
  defaultStyle,
  quality,
  smartMode,
  usage,
  stagingEnabled,
  autoSubmitArmed,
  submitting,
  error,
  onChangeDefaultStyle,
  onChangeQuality,
  onToggleSmartMode,
  onUpdateSlot,
  onCapToAffordable,
  onSubmit,
  onDisarm,
  onClose,
}: {
  open: boolean
  country?: string
  slots: ComposerSlot[]
  defaultStyle: MarketingStagingStyle
  quality: StagingQualityTier
  smartMode: boolean
  usage: StagingUsageView
  stagingEnabled: boolean
  autoSubmitArmed: boolean
  submitting: boolean
  error?: string | null
  onChangeDefaultStyle: (style: MarketingStagingStyle) => void
  onChangeQuality: (quality: StagingQualityTier) => void
  onToggleSmartMode: (smart: boolean) => void
  onUpdateSlot: (slotId: string, action: 'stage' | 'skip', style?: MarketingStagingStyle) => void
  onCapToAffordable: (maxAffordable: number) => void
  onSubmit: () => void
  onDisarm: () => void
  onClose: () => void
}) {
  if (!open) return null

  const uploadingCount = slots.filter((s) => s.uploadStatus === 'uploading').length
  const failedUploadCount = slots.filter((s) => s.uploadStatus === 'error').length
  const enabledSlots = slots.filter(
    (s) => s.uploadStatus !== 'error' && s.action === 'stage',
  )
  const readyEnabledCount = enabledSlots.filter((s) => s.uploadStatus === 'ready').length
  const skippedCount = slots.filter(
    (s) => s.uploadStatus !== 'error' && s.action === 'skip',
  ).length

  const effectiveCount = Math.min(enabledSlots.length, 30)
  const costPerPhoto = STAGING_CREDIT_COST[quality]
  const totalCredits = effectiveCount * costPerPhoto
  const canAffordStandard = usage.unlimited || usage.remaining >= STAGING_CREDIT_COST.STANDARD
  const canAffordHd = usage.unlimited || usage.remaining >= STAGING_CREDIT_COST.STUDIO_HD
  const maxAffordable = usage.unlimited ? 30 : Math.floor(usage.remaining / costPerPhoto)
  const hasShortfall = !usage.unlimited && effectiveCount > 0 && totalCredits > usage.remaining
  const tooManySelected = enabledSlots.length > 30

  const styleOptions = stagingStyleOptions(country)
  const photoWord = effectiveCount === 1 ? 'photo' : 'photos'
  const creditWord = totalCredits === 1 ? 'credit' : 'credits'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Batch virtual staging"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Batch virtual staging</h2>
            <p className="text-xs text-gray-600">
              {uploadingCount > 0
                ? `Uploading ${slots.length - uploadingCount} of ${slots.length} photos in background. Pick styles now and queue.`
                : 'Runs in the background. Safe to leave this page and come back later.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-link text-sm font-medium"
          >
            Close
          </button>
        </div>

        <div className="border-b border-gray-100 bg-gray-50 px-5 py-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="batch-default-style" className="block text-xs font-medium text-gray-700">
                Default room style
              </label>
              <select
                id="batch-default-style"
                disabled={submitting}
                value={defaultStyle}
                onChange={(event) =>
                  onChangeDefaultStyle(event.target.value as MarketingStagingStyle)
                }
                className="field mt-1"
              >
                {styleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="batch-quality" className="block text-xs font-medium text-gray-700">
                Photo quality
              </label>
              <select
                id="batch-quality"
                disabled={submitting}
                value={quality}
                onChange={(event) => onChangeQuality(event.target.value as StagingQualityTier)}
                className="field mt-1"
              >
                <option value="STANDARD" disabled={!canAffordStandard}>
                  Standard (Fast, 1 credit)
                </option>
                <option value="STUDIO_HD" disabled={!canAffordHd}>
                  HD (2K detail, 2 credits){!canAffordHd ? ' (needs 2 credits)' : ''}
                </option>
              </select>
            </div>
            <div className="flex flex-col justify-between">
              <span className="text-xs font-medium text-gray-700">Room plan</span>
              <div className="mt-1 inline-flex rounded-xl border border-gray-200 bg-white p-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onToggleSmartMode(true)}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    smartMode ? 'bg-ink text-white' : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  Smart defaults
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onToggleSmartMode(false)}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    !smartMode ? 'bg-ink text-white' : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  Stage all
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {failedUploadCount > 0 && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              {failedUploadCount} {failedUploadCount === 1 ? 'photo' : 'photos'} failed to upload and will be excluded from this batch.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {slots.map((slot) => {
              const previewUrl = slot.asset?.posterUrl ?? slot.asset?.url ?? slot.localPreviewUrl
              const isStage = slot.action === 'stage' && slot.uploadStatus !== 'error'
              const isUploading = slot.uploadStatus === 'uploading'
              const isError = slot.uploadStatus === 'error'
              const selectValue = isStage ? slot.style : '__SKIP__'

              return (
                <div
                  key={slot.slotId}
                  className={`overflow-hidden rounded-xl border bg-white transition ${
                    isError
                      ? 'border-red-300 opacity-60'
                      : isStage
                        ? 'border-brand-600 ring-2 ring-brand-600'
                        : 'border-gray-200 opacity-75'
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-gray-100">
                    {previewUrl && (
                      <img
                        src={previewUrl}
                        alt={slot.roomLabel}
                        className="h-full w-full object-cover"
                      />
                    )}
                    <span className="absolute top-2 left-2 max-w-[75%] truncate rounded-full bg-black/75 px-2 py-0.5 text-xs font-semibold text-white">
                      {isUploading ? 'Detecting room...' : isError ? 'Upload failed' : slot.roomLabel}
                    </span>
                    {slot.reason && !isUploading && !isError && (
                      <span className="absolute bottom-2 left-2 rounded-full bg-white/95 px-2 py-0.5 text-xs font-semibold text-gray-800 shadow-sm">
                        {slot.reason}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    {isError ? (
                      <p className="text-xs text-red-700">{slot.uploadError ?? 'Failed'}</p>
                    ) : (
                      <select
                        aria-label={`Action for ${slot.roomLabel}`}
                        disabled={submitting}
                        value={selectValue}
                        onChange={(event) => {
                          const val = event.target.value
                          if (val === '__SKIP__') {
                            onUpdateSlot(slot.slotId, 'skip')
                          } else {
                            onUpdateSlot(slot.slotId, 'stage', val as MarketingStagingStyle)
                          }
                        }}
                        className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs font-medium text-ink"
                      >
                        {styleOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="__SKIP__">Skip (save credit)</option>
                      </select>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="space-y-3 border-t border-gray-200 bg-white px-5 py-4">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}
          {hasShortfall && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <span>
                {maxAffordable > 0
                  ? `Needs ${totalCredits} credits and you have ${usage.remaining} left.`
                  : usage.isTrial
                    ? `Your free staging credit is used. Upgrade to Pro for ${PRO_MONTHLY_STAGINGS} credits every month.`
                    : `Needs ${costPerPhoto} credits per photo and you have ${usage.remaining} left.`}
              </span>
              {maxAffordable > 0 ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onCapToAffordable(maxAffordable)}
                  className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                >
                  Stage first {maxAffordable} instead
                </button>
              ) : (
                <Link href="/account" className="text-link font-semibold">
                  Upgrade to Pro
                </Link>
              )}
            </div>
          )}

          {tooManySelected && (
            <p className="text-xs text-amber-800">
              Only the first 30 active photos will be queued in this batch.
            </p>
          )}

          {autoSubmitArmed && uploadingCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-rose-50 px-3.5 py-2 text-xs text-ink">
              <span>
                Queued to start automatically once {uploadingCount} remaining {uploadingCount === 1 ? 'upload finishes' : 'uploads finish'}.
              </span>
              <button
                type="button"
                onClick={onDisarm}
                className="text-link font-semibold"
              >
                Cancel auto-start
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-gray-700 tabular-nums">
              <span className="font-semibold text-ink">
                {effectiveCount} {photoWord}, {totalCredits} {creditWord}
              </span>
              {' '}
              ({usage.unlimited ? 'Unlimited plan' : `${Math.max(0, usage.remaining - totalCredits)} left after`})
              {skippedCount > 0 && `, ${skippedCount} skipped`}
            </div>
            <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onClose}
                className="action-secondary w-full sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  submitting ||
                  !stagingEnabled ||
                  hasShortfall ||
                  effectiveCount === 0 ||
                  (uploadingCount === 0 && readyEnabledCount === 0)
                }
                onClick={onSubmit}
                className="action-primary sm:w-auto"
              >
                {submitting
                  ? 'Queueing batch...'
                  : effectiveCount === 0
                    ? 'Select photos to stage'
                    : autoSubmitArmed && uploadingCount > 0
                      ? `Queued: stage ${effectiveCount} ${photoWord}`
                      : uploadingCount > 0
                        ? `Upload & stage ${effectiveCount} ${photoWord}`
                        : usage.unlimited
                          ? `Stage ${effectiveCount} ${photoWord}`
                          : `Stage ${effectiveCount} ${photoWord} (${totalCredits} ${creditWord})`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function BatchReviewModal({
  open,
  country,
  pairs,
  latestJobBySource,
  stagingEnabled,
  canAffordActive,
  zipProgress,
  error,
  onRegenerate,
  onDownloadZip,
  onClose,
}: {
  open: boolean
  country?: string
  pairs: ReviewPair[]
  latestJobBySource: Map<string, StagingJobView>
  stagingEnabled: boolean
  canAffordActive: boolean
  zipProgress: { done: number; total: number } | null
  error?: string | null
  onRegenerate: (rootId: string, style: MarketingStagingStyle) => Promise<void>
  onDownloadZip: (includedAssets: MarketingAssetView[]) => Promise<void>
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [slider, setSlider] = useState(50)
  const [excludedRootIds, setExcludedRootIds] = useState<Set<string>>(() => new Set())
  const [regenBusyId, setRegenBusyId] = useState<string | null>(null)

  const safeIndex = pairs.length > 0 ? Math.min(index, pairs.length - 1) : 0
  const current = pairs[safeIndex] ?? null

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowLeft' && pairs.length > 1) {
        setIndex((cur) => (cur - 1 + pairs.length) % pairs.length)
      } else if (event.key === 'ArrowRight' && pairs.length > 1) {
        setIndex((cur) => (cur + 1) % pairs.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, pairs.length, onClose])

  if (!open || !current) return null

  const includedAssets = pairs
    .filter((pair) => !excludedRootIds.has(pair.root.id))
    .map((pair) => pair.staged)
  const isCurrentIncluded = !excludedRootIds.has(current.root.id)
  const activeJob = latestJobBySource.get(current.root.id)
  const isRestaging =
    regenBusyId === current.root.id ||
    activeJob?.status === 'QUEUED' ||
    activeJob?.status === 'PROCESSING'
  const currentStyle: MarketingStagingStyle =
    (current.staged.stagingStyle as MarketingStagingStyle | null) ?? 'MODERN_CONDO'

  function updateSlider(clientX: number, rect: DOMRect) {
    if (!rect.width) return
    setSlider(Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))))
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review and export staged photos"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-800 bg-gray-950 text-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">
              Review staged: {current.root.roomLabel}
            </h2>
            <p className="text-xs text-gray-400 tabular-nums">
              {safeIndex + 1} of {pairs.length} staged ({styleLabel(currentStyle, country)})
            </p>
          </div>
          <div
            className={
              pairs.length > 1
                ? 'grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:shrink-0'
                : 'flex shrink-0 items-center gap-2'
            }
          >
            {pairs.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setIndex((safeIndex - 1 + pairs.length) % pairs.length)}
                  className="inline-flex items-center justify-center rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => setIndex((safeIndex + 1) % pairs.length)}
                  className="inline-flex items-center justify-center rounded-lg border border-gray-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800"
                >
                  Next
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-300 hover:bg-gray-800"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-red-400/50 bg-red-950/70 px-3.5 py-2.5 text-xs text-red-100">
              {error}
            </div>
          )}
          <div
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              updateSlider(event.clientX, event.currentTarget.getBoundingClientRect())
            }}
            onPointerMove={(event) => {
              if (event.buttons > 0 || event.currentTarget.hasPointerCapture(event.pointerId)) {
                updateSlider(event.clientX, event.currentTarget.getBoundingClientRect())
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
              src={current.root.url}
              alt="Original"
              draggable={false}
              className="pointer-events-none h-full w-full object-contain"
            />
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 0 0 ${slider}%)` }}
            >
              <img
                src={current.staged.url}
                alt="Virtually staged"
                draggable={false}
                className="h-full w-full object-contain"
              />
            </div>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
              style={{ left: `${slider}%` }}
            />
            <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/75 px-2.5 py-1 text-xs font-semibold text-white">
              Original
            </span>
            <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white">
              {styleLabel(currentStyle, country)}
            </span>
          </div>

          <input
            type="range"
            aria-label="Compare before and after"
            min={0}
            max={100}
            value={slider}
            onChange={(event) => setSlider(Number(event.target.value))}
            className="w-full"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setExcludedRootIds((cur) => {
                    const next = new Set(cur)
                    if (next.has(current.root.id)) next.delete(current.root.id)
                    else next.add(current.root.id)
                    return next
                  })
                }}
                className={`inline-flex items-center justify-center rounded-xl border px-3 py-2 text-center text-xs font-semibold transition ${
                  isCurrentIncluded
                    ? 'border-emerald-500 bg-emerald-950/60 text-emerald-200'
                    : 'border-gray-700 bg-gray-900 text-gray-300'
                }`}
              >
                {isCurrentIncluded ? 'Included in ZIP' : 'Excluded from ZIP'}
              </button>
              <button
                type="button"
                disabled={!stagingEnabled || !canAffordActive || isRestaging}
                onClick={async () => {
                  setRegenBusyId(current.root.id)
                  try {
                    await onRegenerate(current.root.id, currentStyle)
                  } finally {
                    setRegenBusyId(null)
                  }
                }}
                className="inline-flex items-center justify-center rounded-xl border border-gray-700 bg-gray-900 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {isRestaging ? 'Re-staging...' : 'Regenerate photo'}
              </button>
            </div>
            <span className="text-xs text-gray-400">
              Use arrow keys to step through photos
            </span>
          </div>

          {pairs.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {pairs.map((pair, idx) => {
                const isSelected = idx === safeIndex
                const isExcluded = excludedRootIds.has(pair.root.id)
                return (
                  <button
                    key={pair.staged.id}
                    type="button"
                    onClick={() => setIndex(idx)}
                    className={`relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      isSelected ? 'border-brand-600' : 'border-gray-800'
                    } ${isExcluded ? 'opacity-40' : ''}`}
                  >
                    <img
                      src={pair.staged.posterUrl ?? pair.staged.url}
                      alt={pair.root.roomLabel}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 text-[11px] font-semibold text-white">
                      {isExcluded ? 'Off' : 'ZIP'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-800 px-5 py-3.5">
          <span className="text-xs text-gray-300 tabular-nums">
            {includedAssets.length} of {pairs.length} included (
            {country === 'MY' ? 'disclosure-labeled JPEGs' : 'watermarked CEA-safe JPEGs'})
          </span>
          <button
            type="button"
            disabled={includedAssets.length === 0 || zipProgress !== null}
            onClick={() => void onDownloadZip(includedAssets)}
            className="action-primary"
          >
            {zipProgress
              ? `Building ZIP ${zipProgress.done} of ${zipProgress.total}...`
              : `Download ZIP (${includedAssets.length} ${includedAssets.length === 1 ? 'photo' : 'photos'})`}
          </button>
        </div>
      </div>
    </div>
  )
}
