'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { downscale } from '@/lib/downscale'
import { usePwa } from '@/components/locale'
import { buildSmartBatchPlan, smartBatchActionForRoom } from '@/lib/marketing-batch-defaults'
import { buildStoreZip } from '@/lib/zip'
import {
  BatchComposerModal,
  BatchReviewModal,
  stagingStyleOptions,
  styleLabel,
  type ComposerSlot,
  type ReviewPair,
  type StagingQualityTier,
} from '@/components/marketing-batch-modals'
import { PRO_MONTHLY_STAGINGS, STAGING_CREDIT_COST } from '@/lib/plan-limits'
import { FloorPlanMap } from '@/components/floor-plan-map'
import type { PropertyFloorPlanView } from '@/lib/floor-plan-schema'
import type {
  MarketingAssetView,
  MarketingWorkspaceView,
  RoomDetectionResult,
  StagingJobView,
  StagingUsageView,
} from '@/lib/marketing-media'
import type { MarketingStagingStyle } from '@/generated/prisma'

type BrandingSummary = {
  agencyName: string
  agencyLicence: string | null
  ceaRegistration: string | null
  phone: string | null
  logoUrl: string | null
} | null

type WatermarkPlacement = 'bottom-right' | 'bottom-left' | 'diagonal'

const ROOM_PRESETS = [
  'Living room',
  'Master bedroom',
  'Bedroom',
  'Dining room',
  'Kitchen',
  'Bathroom',
  'Balcony',
  'Study',
  'Exterior',
] as const

const STAGING_ADJUSTMENT_PRESETS = [
  {
    label: 'Match original fixtures',
    note: 'Match the window grilles, door gates, and permanent fixtures to the exact colors and finishes in the original photo.',
  },
  {
    label: 'Less furniture',
    note: 'Use lighter, more minimal furniture with wider open floor space and remove extra decor.',
  },
  {
    label: 'Fix lighting & shadows',
    note: 'Make the natural daylight and furniture shadows more realistic and evenly balanced.',
  },
  {
    label: 'Keep flooring exact',
    note: 'Restore the exact flooring material, grain, and color from the original photo.',
  },
] as const

type StagingQuality = StagingQualityTier

function effectiveQualityFallback(q: StagingQuality, u: StagingUsageView): StagingQuality {
  const canHd = u.unlimited || u.remaining >= STAGING_CREDIT_COST.STUDIO_HD
  const canStd = u.unlimited || u.remaining >= STAGING_CREDIT_COST.STANDARD
  return q === 'STUDIO_HD' && !canHd && canStd ? 'STANDARD' : q
}

export function MarketingStudio({
  propertyId,
  propertyAddress,
  agentName,
  country,
  initialAssets,
  initialStagingJobs = [],
  initialUsage,
  initialFloorPlans = [],
  canEditFloorPlans = false,
  branding,
  stagingEnabled,
}: {
  propertyId: string
  propertyAddress: string
  agentName: string
  country: string
  initialAssets: MarketingAssetView[]
  initialStagingJobs?: StagingJobView[]
  initialUsage: StagingUsageView
  initialFloorPlans?: PropertyFloorPlanView[]
  canEditFloorPlans?: boolean
  branding: BrandingSummary
  stagingEnabled: boolean
}) {
  const w = usePwa()
  const [assets, setAssets] = useState<MarketingAssetView[]>(initialAssets)
  const [floorPlans, setFloorPlans] = useState<PropertyFloorPlanView[]>(initialFloorPlans)
  const [includeFloorPlansInZip, setIncludeFloorPlansInZip] = useState(true)
  const [stagingJobs, setStagingJobs] = useState<StagingJobView[]>(initialStagingJobs)
  const [usage, setUsage] = useState<StagingUsageView>(initialUsage)
  const [roomPreset, setRoomPreset] = useState<string>('Auto')
  const [customRoom, setCustomRoom] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [dismissedBatchId, setDismissedBatchId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [mismatchPrompt, setMismatchPrompt] = useState<{
    assetId: string
    currentLabel: string
    suggestedLabel: string
  } | null>(null)
  const [stagingStyle, setStagingStyle] = useState<MarketingStagingStyle>('MODERN_CONDO')
  const [stagingQuality, setStagingQuality] = useState<StagingQuality>('STANDARD')
  const [includeBranding, setIncludeBranding] = useState(true)
  const [placement, setPlacement] = useState<WatermarkPlacement>('bottom-right')
  const [opacity, setOpacity] = useState(0.85)
  const [compareGroupId, setCompareGroupId] = useState<string | null>(null)
  const [compareTargetId, setCompareTargetId] = useState<string | null>(null)
  const [sliderPercent, setSliderPercent] = useState(50)
  const [adjustTarget, setAdjustTarget] = useState<{
    variant: MarketingAssetView
    rootId: string
    rootUrl: string
  } | null>(null)
  const [adjustNote, setAdjustNote] = useState('')
  const [adjustPresets, setAdjustPresets] = useState<string[]>([])
  const [adjustFocusPoint, setAdjustFocusPoint] = useState<{ x: number; y: number } | null>(null)
  const [adjustShowOriginal, setAdjustShowOriginal] = useState(false)
  const [adjustQuality, setAdjustQuality] = useState<StagingQuality>('STANDARD')
  const [dragActive, setDragActive] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerSlots, setComposerSlots] = useState<ComposerSlot[]>([])
  const [composerSmartMode, setComposerSmartMode] = useState(true)
  const [autoSubmitArmed, setAutoSubmitArmed] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [reviewPairFilterIds, setReviewPairFilterIds] = useState<Set<string> | null>(null)
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrlsRef = useRef<Set<string>>(new Set())
  const uploadingRef = useRef(false)
  const batchSubmittingRef = useRef(false)
  const actionLockRef = useRef(false)

  const revokePreviewUrls = useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url)
    }
    previewUrlsRef.current.clear()
  }, [])

  useEffect(() => () => revokePreviewUrls(), [revokePreviewUrls])

  const effectiveQuality = effectiveQualityFallback(stagingQuality, usage)
  const composerQuality = effectiveQuality
  const styleOptions = stagingStyleOptions(country)
  const canAffordActive =
    usage.unlimited || usage.remaining >= STAGING_CREDIT_COST[effectiveQuality]

  const activeRoomLabel = roomPreset === '__custom__'
    ? customRoom.trim() || 'Room'
    : roomPreset

  const imageFloorPlans = useMemo(
    () => floorPlans.filter((plan) => plan.mimeType !== 'application/pdf'),
    [floorPlans],
  )

  const roomPresets = useMemo(() => {
    const seen = new Set<string>()
    const merged: string[] = []
    for (const plan of floorPlans) {
      for (const pin of plan.pins) {
        const label = pin.label.trim()
        const key = label.toLowerCase()
        if (label && !seen.has(key)) {
          seen.add(key)
          merged.push(label)
        }
      }
    }
    for (const preset of ROOM_PRESETS) {
      const key = preset.toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        merged.push(preset)
      }
    }
    return merged
  }, [floorPlans])

  // Group derived variants under their original photo, then group originals by room.
  const roomGroups = useMemo(() => {
    const byId = new Map(assets.map((asset) => [asset.id, asset]))
    const derivatives = new Map<string, MarketingAssetView[]>()
    const roots: MarketingAssetView[] = []

    for (const asset of assets) {
      if (asset.sourceAssetId && byId.has(asset.sourceAssetId)) {
        const list = derivatives.get(asset.sourceAssetId) ?? []
        list.push(asset)
        derivatives.set(asset.sourceAssetId, list)
      } else {
        roots.push(asset)
      }
    }

    const byRoom = new Map<
      string,
      Array<{ root: MarketingAssetView; variants: MarketingAssetView[] }>
    >()
    for (const root of roots) {
      const list = byRoom.get(root.roomLabel) ?? []
      list.push({ root, variants: derivatives.get(root.id) ?? [] })
      byRoom.set(root.roomLabel, list)
    }
    return [...byRoom.entries()]
  }, [assets])

  const allRootIds = useMemo(
    () => roomGroups.flatMap(([, items]) => items.map((item) => item.root.id)),
    [roomGroups],
  )
  const unstagedRootIds = useMemo(
    () =>
      roomGroups.flatMap(([, items]) =>
        items
          .filter((item) => !item.variants.some((variant) => variant.variant === 'STAGED'))
          .map((item) => item.root.id),
      ),
    [roomGroups],
  )
  const activeSelectedIds = useMemo(
    () => allRootIds.filter((id) => selectedIds.has(id)),
    [allRootIds, selectedIds],
  )

  const hasActiveJobs = useMemo(
    () => stagingJobs.some((job) => job.status === 'QUEUED' || job.status === 'PROCESSING'),
    [stagingJobs],
  )

  const latestJobBySource = useMemo(() => {
    const map = new Map<string, StagingJobView>()
    for (const job of stagingJobs) {
      const existing = map.get(job.sourceAssetId)
      if (!existing) {
        map.set(job.sourceAssetId, job)
        continue
      }
      const existingActive = existing.status === 'QUEUED' || existing.status === 'PROCESSING'
      const candidateActive = job.status === 'QUEUED' || job.status === 'PROCESSING'
      if (!existingActive && candidateActive) {
        map.set(job.sourceAssetId, job)
      } else if (existingActive && candidateActive && job.status === 'PROCESSING') {
        map.set(job.sourceAssetId, job)
      }
    }
    return map
  }, [stagingJobs])

  const latestBatchSummary = useMemo(() => {
    if (stagingJobs.length === 0) return null
    const grouped = new Map<string, StagingJobView[]>()
    for (const job of stagingJobs) {
      const list = grouped.get(job.batchId) ?? []
      list.push(job)
      grouped.set(job.batchId, list)
    }
    let chosen: StagingJobView[] | null = null
    for (const batchJobs of grouped.values()) {
      if (batchJobs.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING')) {
        chosen = batchJobs
        break
      }
      if (!chosen) chosen = batchJobs
    }
    if (!chosen || chosen.length === 0) return null
    const completed = chosen.filter((j) => j.status === 'COMPLETED').length
    const failedJobs = chosen.filter((j) => j.status === 'FAILED')
    const queued = chosen.filter((j) => j.status === 'QUEUED').length
    const processing = chosen.filter((j) => j.status === 'PROCESSING').length
    const distinctStyles = new Set(chosen.map((j) => j.style))
    const completedAssetIds = chosen
      .map((j) => (j.status === 'COMPLETED' ? j.resultAssetId : null))
      .filter((id): id is string => Boolean(id))
    return {
      batchId: chosen[0].batchId,
      style: chosen[0].style,
      mixedStyles: distinctStyles.size > 1,
      qualityTier: chosen[0].qualityTier,
      total: chosen.length,
      completed,
      completedAssetIds,
      failed: failedJobs.length,
      failedSourceIds: failedJobs.map((j) => j.sourceAssetId),
      doneCount: completed + failedJobs.length,
      queued,
      processing,
      hasActive: queued + processing > 0,
    }
  }, [stagingJobs])

  const allStagedPairs = useMemo<ReviewPair[]>(() => {
    const result: ReviewPair[] = []
    for (const [, items] of roomGroups) {
      for (const { root, variants } of items) {
        const latestStaged = [...variants].reverse().find((v) => v.variant === 'STAGED')
        if (latestStaged) {
          result.push({ root, staged: latestStaged })
        }
      }
    }
    return result
  }, [roomGroups])

  const visibleReviewPairs = useMemo<ReviewPair[]>(() => {
    if (!reviewPairFilterIds || reviewPairFilterIds.size === 0) return allStagedPairs
    const filtered = allStagedPairs.filter((pair) => reviewPairFilterIds.has(pair.staged.id))
    return filtered.length > 0 ? filtered : allStagedPairs
  }, [allStagedPairs, reviewPairFilterIds])

  useEffect(() => {
    if (!hasActiveJobs) return
    let cancelled = false
    const poll = async () => {
      try {
        const res = await fetch(`/api/v1/properties/${propertyId}/marketing`)
        if (!res.ok || cancelled) return
        const fresh = (await res.json()) as MarketingWorkspaceView
        if (cancelled) return
        setAssets(fresh.assets)
        setStagingJobs(fresh.stagingJobs ?? [])
        setUsage(fresh.stagingUsage)
      } catch {
        // Silent retry on next interval.
      }
    }
    const timer = window.setInterval(() => void poll(), 3000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [hasActiveJobs, propertyId])

  const comparePair = useMemo(() => {
    if (!compareGroupId) return null
    const root = assets.find((asset) => asset.id === compareGroupId)
    if (!root) return null
    const variants = assets.filter((asset) => asset.sourceAssetId === root.id)
    if (variants.length === 0) return null
    const target = variants.find((item) => item.id === compareTargetId) ?? variants[variants.length - 1]
    return { root, variants, target }
  }, [assets, compareGroupId, compareTargetId])

  async function handleFiles(files: FileList | File[] | null) {
    if (!files || uploadingRef.current) return
    const fileList = Array.from(files).slice(0, 30)
    if (fileList.length === 0) return

    uploadingRef.current = true
    setUploading(true)
    setUploadProgress({ done: 0, total: fileList.length })
    setError(null)
    setNotice(null)

    const isMulti = fileList.length >= 2
    const initialSort =
      assets.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1
    let initialSlots: ComposerSlot[] = []

    if (isMulti) {
      revokePreviewUrls()
      initialSlots = fileList.map((file, idx) => {
        const previewUrl =
          typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
        if (previewUrl) previewUrlsRef.current.add(previewUrl)
        return {
          slotId: `drop-${Date.now()}-${idx}`,
          localPreviewUrl: previewUrl,
          name: file.name,
          uploadStatus: 'uploading',
          roomLabel: activeRoomLabel === 'Auto' ? 'Detecting...' : activeRoomLabel,
          action: 'stage',
          style: stagingStyle,
          reason: null,
          manualOverride: false,
        }
      })
      setComposerSlots(initialSlots)
      setComposerSmartMode(true)
      setAutoSubmitArmed(false)
      setComposerOpen(true)
    }

    try {
      const createdByIndex = new Map<number, MarketingAssetView>()
      let cursor = 0
      const workerCount = Math.min(4, fileList.length)
      const uploadOne = async (file: File, fileIndex: number) => {
        const slotId = initialSlots[fileIndex]?.slotId
        try {
          const needsReencode = !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
          const shrunk = await downscale(file, { always: needsReencode })
          const uploadBlob = shrunk ?? file
          const mimeType = shrunk ? 'image/jpeg' : (file.type || 'image/jpeg')

          const urlResponse = await fetch(`/api/v1/properties/${propertyId}/marketing/upload-url`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ mimeType, roomLabel: activeRoomLabel }),
          })
          if (!urlResponse.ok) {
            const data = await urlResponse.json().catch(() => ({}))
            throw new Error(data.message ?? 'Could not prepare upload.')
          }
          const { assetId, storagePath, signedUrl } = (await urlResponse.json()) as {
            assetId: string
            storagePath: string
            signedUrl: string
          }

          const putResponse = await fetch(signedUrl, {
            method: 'PUT',
            headers: { 'content-type': mimeType },
            body: uploadBlob,
          })
          if (!putResponse.ok) throw new Error('Could not upload photo to storage.')

          const regResponse = await fetch(`/api/v1/properties/${propertyId}/marketing`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              assetId,
              storagePath,
              mimeType,
              roomLabel: activeRoomLabel,
              sortOrder: initialSort + fileIndex,
            }),
          })
          if (!regResponse.ok) {
            const data = await regResponse.json().catch(() => ({}))
            throw new Error(data.message ?? 'Could not save uploaded photo.')
          }
          const createdAsset = (await regResponse.json()) as MarketingAssetView
          createdByIndex.set(fileIndex, createdAsset)
          setAssets((current) => [...current, createdAsset])
          if (slotId) {
            setComposerSlots((current) =>
              current.map((slot) => {
                if (slot.slotId !== slotId) return slot
                if (slot.manualOverride) {
                  return {
                    ...slot,
                    uploadStatus: 'ready',
                    asset: createdAsset,
                    roomLabel: createdAsset.roomLabel,
                  }
                }
                const smart = smartBatchActionForRoom(createdAsset.roomLabel, stagingStyle)
                return {
                  ...slot,
                  uploadStatus: 'ready',
                  asset: createdAsset,
                  roomLabel: createdAsset.roomLabel,
                  action: composerSmartMode ? smart.action : 'stage',
                  style: (composerSmartMode && smart.style) || stagingStyle,
                  reason: composerSmartMode ? smart.reason : null,
                }
              }),
            )
          }
        } catch (uploadErr) {
          const message =
            uploadErr instanceof Error ? uploadErr.message : 'Upload failed.'
          if (slotId) {
            setComposerSlots((current) =>
              current.map((slot) =>
                slot.slotId === slotId
                  ? { ...slot, uploadStatus: 'error', uploadError: message }
                  : slot,
              ),
            )
          } else {
            throw uploadErr
          }
        } finally {
          setUploadProgress((cur) => (cur ? { done: cur.done + 1, total: cur.total } : null))
        }
      }

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < fileList.length) {
            const nextIndex = cursor
            cursor += 1
            await uploadOne(fileList[nextIndex], nextIndex)
          }
        }),
      )

      const orderedCreated = [...createdByIndex.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, item]) => item)

      if (!isMulti && orderedCreated.length === 1) {
        const first = orderedCreated[0]
        const detection = first.roomDetection
        if (detection && detection.confidence === 'low') {
          setNotice(
            `Added 1 photo labeled Room (uncertain: try ${detection.alternatives.join(', ')}). Click Rename to confirm.`,
          )
        } else if (detection) {
          setNotice(
            `Added 1 photo (detected as ${first.roomLabel}; click Rename if needed).`,
          )
        } else {
          setNotice(`Added 1 photo (${first.roomLabel}).`)
        }
      } else if (isMulti) {
        setComposerSlots((current) => {
          const readySlots = current.filter((s) => s.uploadStatus === 'ready')
          if (
            readySlots.length > 0 &&
            readySlots.every((s) => s.action === 'skip' && !s.manualOverride)
          ) {
            return current.map((s) =>
              s.uploadStatus === 'ready' && !s.manualOverride
                ? { ...s, action: 'stage', style: stagingStyle, reason: null }
                : s,
            )
          }
          return current
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.')
    } finally {
      uploadingRef.current = false
      setUploading(false)
      setUploadProgress(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleEnhance(asset: MarketingAssetView) {
    if (actionLockRef.current) return
    if (assets.some((item) => item.sourceAssetId === asset.id && item.variant === 'ENHANCED')) {
      return
    }
    actionLockRef.current = true
    setBusyId(`enhance:${asset.id}`)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch(
        `/api/v1/properties/${propertyId}/marketing/${asset.id}/enhance`,
        { method: 'POST' },
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message ?? 'Could not enhance this photo.')
      const created = data as MarketingAssetView
      setAssets((current) => [...current, created])
      setCompareGroupId(created.sourceAssetId ?? asset.id)
      setCompareTargetId(created.id)
      setSliderPercent(50)
      setNotice('Enhanced lighting copy created. Original photo stays untouched.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enhance this photo.')
    } finally {
      actionLockRef.current = false
      setBusyId(null)
    }
  }

  async function handleRename(assetId: string, nextLabel: string): Promise<string | null> {
    const trimmed = nextLabel.trim()
    if (!trimmed) return null
    setBusyId(`rename:${assetId}`)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch(
        `/api/v1/properties/${propertyId}/marketing/${assetId}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ roomLabel: trimmed }),
        },
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message ?? 'Could not rename this room.')
      const updated = data as MarketingAssetView
      setAssets((current) =>
        current.map((item) =>
          item.id === assetId || item.sourceAssetId === assetId
            ? { ...item, roomLabel: updated.roomLabel }
            : item,
        ),
      )
      setRenamingId(null)
      setRenameDraft('')
      setMismatchPrompt((cur) => (cur?.assetId === assetId ? null : cur))
      setNotice(`Room renamed to ${updated.roomLabel}.`)
      return updated.roomLabel
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename this room.')
      return null
    } finally {
      setBusyId(null)
    }
  }

  function openAdjustModal(variant: MarketingAssetView, rootId: string) {
    const preferredQuality: StagingQuality =
      variant.qualityTier === 'STUDIO_HD' ? 'STUDIO_HD' : 'STANDARD'
    const rootAsset = assets.find((a) => a.id === rootId)
    setAdjustTarget({
      variant,
      rootId,
      rootUrl: rootAsset?.posterUrl ?? rootAsset?.url ?? variant.posterUrl ?? variant.url,
    })
    setAdjustNote('')
    setAdjustPresets([])
    setAdjustFocusPoint(null)
    setAdjustShowOriginal(false)
    setAdjustQuality(effectiveQualityFallback(preferredQuality, usage))
    setError(null)
  }

  function composeAdjustmentNote(selectedLabels: string[], typed: string): string {
    const presetNotes = STAGING_ADJUSTMENT_PRESETS
      .filter((preset) => selectedLabels.includes(preset.label))
      .map((preset) => preset.note)
    const parts = [...presetNotes, ...(typed.trim() ? [typed.trim()] : [])]
    return parts.join(' ').slice(0, 400).trim()
  }

  async function handleSubmitAdjustment() {
    if (!adjustTarget) return
    const combinedNote = composeAdjustmentNote(adjustPresets, adjustNote)
    if (combinedNote.length < 3 || actionLockRef.current) return
    actionLockRef.current = true
    const target = adjustTarget
    const qualityToUse = effectiveQualityFallback(adjustQuality, usage)
    setBusyId(`adjust:${target.variant.id}`)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch(
        `/api/v1/properties/${propertyId}/marketing/${target.variant.id}/stage`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            style: target.variant.stagingStyle ?? stagingStyle,
            quality: qualityToUse,
            adjustmentNote: combinedNote,
            ...(adjustFocusPoint ? { focusPoint: adjustFocusPoint } : {}),
          }),
        },
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.message ?? 'Could not adjust this staged photo.')
      }
      const created = data as MarketingAssetView
      const freshRes = await fetch(`/api/v1/properties/${propertyId}/marketing`)
      if (freshRes.ok) {
        const fresh = (await freshRes.json()) as MarketingWorkspaceView
        setAssets(fresh.assets)
        setStagingJobs(fresh.stagingJobs)
        setUsage(fresh.stagingUsage)
      } else {
        setAssets((current) => [...current, created])
      }
      setAdjustTarget(null)
      setAdjustNote('')
      setAdjustPresets([])
      setAdjustFocusPoint(null)
      setAdjustShowOriginal(false)
      setCompareGroupId(target.rootId)
      setCompareTargetId(created.id)
      setSliderPercent(50)
      setNotice('Adjusted look saved alongside your previous version.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not adjust this staged photo.')
    } finally {
      actionLockRef.current = false
      setBusyId(null)
    }
  }

  const submitBatchItems = useCallback(
    async (
      items: Array<{ assetId: string; style: MarketingStagingStyle }>,
      qualityOverride?: StagingQuality,
    ): Promise<boolean> => {
      if (items.length === 0 || batchSubmittingRef.current) return false
      batchSubmittingRef.current = true
      const qualityToUse = qualityOverride ?? effectiveQualityFallback(stagingQuality, usage)
      setBusyId(items.length === 1 ? `stage:${items[0].assetId}` : 'stage:batch')
      setError(null)
      setNotice(null)
      setMismatchPrompt(null)
      try {
        const response = await fetch(
          `/api/v1/properties/${propertyId}/marketing/stage-batch`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              items: items.slice(0, 30),
              quality: qualityToUse,
            }),
          },
        )
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message ?? 'Virtual staging failed.')
        const payload = data as {
          batchId: string
          jobs: StagingJobView[]
          stagingUsage: StagingUsageView
        }
        const returnedMap = new Map(payload.jobs.map((job) => [job.id, job]))
        setStagingJobs((current) => [
          ...payload.jobs,
          ...current.filter((job) => !returnedMap.has(job.id)),
        ])
        setUsage(payload.stagingUsage)
        if (!payload.stagingUsage.unlimited && payload.stagingUsage.remaining < STAGING_CREDIT_COST.STUDIO_HD) {
          setStagingQuality('STANDARD')
        }
        setDismissedBatchId(null)
        setSelectedIds(new Set())
        const count = payload.jobs.length
        setNotice(
          `Staging ${count} ${count === 1 ? 'photo' : 'photos'} in the background. You can leave this page and come back later.`,
        )
        return true
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Virtual staging failed.')
        return false
      } finally {
        batchSubmittingRef.current = false
        setBusyId(null)
      }
    },
    [propertyId, stagingQuality, usage],
  )

  async function performBatchStage(
    targetAssetIds: string[],
    options: { style?: MarketingStagingStyle; quality?: StagingQuality } = {},
  ) {
    const styleToUse = options.style ?? stagingStyle
    await submitBatchItems(
      targetAssetIds.map((assetId) => ({ assetId, style: styleToUse })),
      options.quality,
    )
  }

  function openExistingComposer() {
    const byId = new Map(assets.map((item) => [item.id, item]))
    const targetIds =
      activeSelectedIds.length > 0
        ? activeSelectedIds
        : unstagedRootIds.length > 0
          ? unstagedRootIds
          : allRootIds
    const roots = targetIds
      .slice(0, 30)
      .map((id) => byId.get(id))
      .filter((item): item is MarketingAssetView => Boolean(item))
    if (roots.length === 0) return

    revokePreviewUrls()
    const useSmart = activeSelectedIds.length === 0
    const plan = buildSmartBatchPlan(roots, stagingStyle)
    setComposerSmartMode(useSmart)
    setAutoSubmitArmed(false)
    setComposerSlots(
      roots.map((root) => {
        const decision = plan[root.id]
        return {
          slotId: root.id,
          localPreviewUrl: null,
          name: `${root.roomLabel}.jpg`,
          uploadStatus: 'ready',
          asset: root,
          roomLabel: root.roomLabel,
          action: useSmart ? decision.action : 'stage',
          style: (useSmart && decision.style) || stagingStyle,
          reason: useSmart ? decision.reason : null,
          manualOverride: false,
        }
      }),
    )
    setComposerOpen(true)
  }

  function closeComposer() {
    setComposerOpen(false)
    setAutoSubmitArmed(false)
    revokePreviewUrls()
  }

  const handleComposerSubmit = useCallback(async () => {
    const uploadingCount = composerSlots.filter((s) => s.uploadStatus === 'uploading').length
    if (uploadingCount > 0) {
      setAutoSubmitArmed(true)
      return
    }
    setAutoSubmitArmed(false)
    const items = composerSlots
      .filter((s) => s.uploadStatus === 'ready' && s.action === 'stage' && s.asset)
      .slice(0, 30)
      .map((s) => ({ assetId: s.asset!.id, style: s.style }))
    if (items.length === 0) return
    const ok = await submitBatchItems(items)
    if (ok) {
      setComposerOpen(false)
      revokePreviewUrls()
    }
  }, [composerSlots, revokePreviewUrls, submitBatchItems])

  useEffect(() => {
    if (!composerOpen || !autoSubmitArmed) return
    if (composerSlots.some((s) => s.uploadStatus === 'uploading')) return
    const timer = window.setTimeout(() => {
      void handleComposerSubmit()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [autoSubmitArmed, composerOpen, composerSlots, handleComposerSubmit])

  async function handleStage(asset: MarketingAssetView) {
    if (actionLockRef.current || batchSubmittingRef.current) return
    actionLockRef.current = true
    setBusyId(`detect:${asset.id}`)
    setError(null)
    setNotice(null)
    setMismatchPrompt(null)
    try {
      try {
        const detectRes = await fetch(
          `/api/v1/properties/${propertyId}/marketing/${asset.id}/detect-room`,
          { method: 'POST' },
        )
        if (detectRes.ok) {
          const detection = (await detectRes.json()) as RoomDetectionResult
          if (detection.mismatch) {
            setMismatchPrompt({
              assetId: asset.id,
              currentLabel: asset.roomLabel,
              suggestedLabel: detection.suggestedLabel,
            })
            setBusyId(null)
            return
          }
        }
      } catch {
        // Fail open so transient detection failures never block staging.
      }
      await performBatchStage([asset.id])
    } finally {
      actionLockRef.current = false
    }
  }

  function updateSliderFromPointer(clientX: number, rect: DOMRect) {
    if (!rect.width) return
    const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))
    setSliderPercent(Math.round(pct))
  }

  async function handleDelete(asset: MarketingAssetView) {
    if (actionLockRef.current) return
    actionLockRef.current = true
    setBusyId(`delete:${asset.id}`)
    setError(null)
    try {
      const response = await fetch(
        `/api/v1/properties/${propertyId}/marketing/${asset.id}`,
        { method: 'DELETE' },
      )
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message ?? `Could not delete this photo (HTTP ${response.status}).`)
      }
      setAssets((current) => current.filter((item) => item.id !== asset.id))
      setConfirmDeleteId(null)
      if (compareTargetId === asset.id || compareGroupId === asset.id) {
        setCompareGroupId(null)
        setCompareTargetId(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this photo.')
    } finally {
      actionLockRef.current = false
      setBusyId(null)
    }
  }

  async function renderExportedImageBlob(sourceUrl: string, isStaged: boolean): Promise<Blob> {
    const response = await fetch(sourceUrl)
    if (!response.ok) throw new Error(`Could not download photo for export (HTTP ${response.status}).`)
    const blob = await response.blob()
    const objectUrl = URL.createObjectURL(blob)
    try {
      const image = new Image()
      image.src = objectUrl
      await image.decode()

      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)

      const shortSide = Math.min(canvas.width, canvas.height)
      const margin = Math.max(16, Math.round(shortSide * 0.03))
      const regPrefix = country === 'MY' ? 'REN' : 'CEA'
      const line1 = [
        agentName.trim(),
        branding?.ceaRegistration ? `${regPrefix} ${branding.ceaRegistration}` : null,
      ].filter(Boolean).join(' ')
      const line2 = [branding?.agencyName?.trim(), branding?.phone?.trim()].filter(Boolean).join(' ')
      const primaryLine = line1 || line2
      const secondaryLine = line1 ? line2 : ''

      if (includeBranding && primaryLine) {
        ctx.save()
        ctx.globalAlpha = opacity
        const titleSize = Math.max(18, Math.round(shortSide * 0.028))
        const subSize = Math.max(14, Math.round(shortSide * 0.022))

        if (placement === 'diagonal') {
          ctx.translate(canvas.width / 2, canvas.height / 2)
          ctx.rotate(-Math.PI / 6)
          ctx.textAlign = 'center'
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
          ctx.font = `600 ${Math.round(titleSize * 1.4)}px -apple-system, BlinkMacSystemFont, sans-serif`
          ctx.fillText(primaryLine, 0, 0)
          if (secondaryLine) {
            ctx.font = `500 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`
            ctx.fillText(secondaryLine, 0, Math.round(titleSize * 1.4))
          }
        } else {
          ctx.font = `600 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`
          const w1 = ctx.measureText(primaryLine).width
          ctx.font = `500 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`
          const w2 = secondaryLine ? ctx.measureText(secondaryLine).width : 0
          const padX = Math.round(titleSize * 0.75)
          const padY = Math.round(titleSize * 0.5)
          const boxW = Math.max(w1, w2) + padX * 2
          const boxH = padY * 2 + titleSize + (secondaryLine ? subSize + 8 : 0)
          const reserveStagedHeight = isStaged && placement === 'bottom-right' ? subSize + 28 : 0
          const x = placement === 'bottom-left' ? margin : canvas.width - margin - boxW
          const y = canvas.height - margin - boxH - reserveStagedHeight

          ctx.fillStyle = 'rgba(17, 24, 39, 0.78)'
          ctx.beginPath()
          ctx.roundRect(x, y, boxW, boxH, 10)
          ctx.fill()

          ctx.fillStyle = '#FFFFFF'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'top'
          ctx.font = `600 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`
          ctx.fillText(primaryLine, x + padX, y + padY)
          if (secondaryLine) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)'
            ctx.font = `500 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`
            ctx.fillText(secondaryLine, x + padX, y + padY + titleSize + 6)
          }
        }
        ctx.restore()
      }

      if (isStaged) {
        const pillFont = Math.max(14, Math.round(shortSide * 0.022))
        ctx.save()
        ctx.font = `600 ${pillFont}px -apple-system, BlinkMacSystemFont, sans-serif`
        const label = 'Virtually staged'
        const pillW = ctx.measureText(label).width + pillFont * 1.4
        const pillH = pillFont * 1.9
        const px = canvas.width - margin - pillW
        const py = canvas.height - margin - pillH
        ctx.fillStyle = 'rgba(17, 24, 39, 0.88)'
        ctx.beginPath()
        ctx.roundRect(px, py, pillW, pillH, pillH / 2)
        ctx.fill()
        ctx.fillStyle = '#FFFFFF'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, px + pillW / 2, py + pillH / 2)
        ctx.restore()
      }

      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Could not export image.'))),
          'image/jpeg',
          0.92,
        ),
      )
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }

  function renderExportedBlob(asset: MarketingAssetView): Promise<Blob> {
    return renderExportedImageBlob(asset.url, asset.variant === 'STAGED')
  }

  async function handleWatermarkExport(asset: MarketingAssetView) {
    setBusyId(`export:${asset.id}`)
    setError(null)
    try {
      const outBlob = await renderExportedBlob(asset)
      const dlUrl = URL.createObjectURL(outBlob)
      const link = document.createElement('a')
      const safeRoom = asset.roomLabel.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()
      const safeAddr = propertyAddress.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 32)
      link.href = dlUrl
      link.download = `${safeAddr}-${safeRoom}-${asset.variant.toLowerCase()}.jpg`
      link.click()
      URL.revokeObjectURL(dlUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export photo.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDownloadZip(includedAssets: MarketingAssetView[]) {
    const exportedFloorPlans = includeFloorPlansInZip ? imageFloorPlans : []
    const totalCount = includedAssets.length + exportedFloorPlans.length
    if (totalCount === 0 || zipProgress !== null) return
    setError(null)
    setZipProgress({ done: 0, total: totalCount })
    try {
      const entries: Array<{ name: string; bytes: Uint8Array }> = []
      const safeAddr = propertyAddress.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 32) || 'kivilo'
      for (let i = 0; i < includedAssets.length; i++) {
        const asset = includedAssets[i]
        const blob = await renderExportedBlob(asset)
        const buf = new Uint8Array(await blob.arrayBuffer())
        const safeRoom = asset.roomLabel.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() || 'room'
        entries.push({
          name: `${safeRoom}-${asset.variant.toLowerCase()}.jpg`,
          bytes: buf,
        })
        setZipProgress({ done: i + 1, total: totalCount })
      }
      for (let i = 0; i < exportedFloorPlans.length; i++) {
        const plan = exportedFloorPlans[i]
        const blob = await renderExportedImageBlob(plan.url, false)
        const buf = new Uint8Array(await blob.arrayBuffer())
        const safePlan = plan.label.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() || `level-${i + 1}`
        entries.push({
          name: `floor-plan-${safePlan}.jpg`,
          bytes: buf,
        })
        setZipProgress({ done: includedAssets.length + i + 1, total: totalCount })
      }
      const zipBytes = buildStoreZip(entries)
      const zipBuffer = new ArrayBuffer(zipBytes.byteLength)
      new Uint8Array(zipBuffer).set(zipBytes)
      const zipBlob = new Blob([zipBuffer], { type: 'application/zip' })
      const dlUrl = URL.createObjectURL(zipBlob)
      const link = document.createElement('a')
      link.href = dlUrl
      link.download = `${safeAddr}-staged-photos.zip`
      link.click()
      URL.revokeObjectURL(dlUrl)
      const fpNote = exportedFloorPlans.length > 0
        ? ` and ${exportedFloorPlans.length} floor ${exportedFloorPlans.length === 1 ? 'plan' : 'plans'}`
        : ''
      setNotice(`Downloaded ${includedAssets.length} staged ${includedAssets.length === 1 ? 'photo' : 'photos'}${fpNote} as ZIP.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build ZIP download.')
    } finally {
      setZipProgress(null)
    }
  }

  async function handleExportFloorPlan(plan: PropertyFloorPlanView) {
    if (plan.mimeType === 'application/pdf') return
    setBusyId(`export-fp:${plan.id}`)
    setError(null)
    try {
      const outBlob = await renderExportedImageBlob(plan.url, false)
      const dlUrl = URL.createObjectURL(outBlob)
      const link = document.createElement('a')
      const safeLabel = plan.label.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() || 'floor-plan'
      const safeAddr = propertyAddress.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 32)
      link.href = dlUrl
      link.download = `${safeAddr}-${safeLabel}.jpg`
      link.click()
      URL.revokeObjectURL(dlUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export floor plan.')
    } finally {
      setBusyId(null)
    }
  }

  function toggleSelected(assetId: string) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(assetId)) next.delete(assetId)
      else next.add(assetId)
      return next
    })
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-medium tabular-nums text-gray-700">
          {usage.unlimited
            ? 'Virtual staging credits: Unlimited'
            : usage.isTrial
              ? `Virtual staging credits: ${usage.remaining} free trial ${usage.remaining === 1 ? 'credit' : 'credits'} left`
              : `Virtual staging credits: ${usage.remaining} of ${usage.limit} left this month (${usage.plan})`}
        </p>
        {!usage.unlimited && usage.plan === 'FREE' && (
          <Link href="/account#plans" className="text-link inline-flex min-h-11 items-center text-xs font-medium">
            Upgrade to Pro ({PRO_MONTHLY_STAGINGS}/mo) or buy credits
          </Link>
        )}
      </div>

      {!usage.unlimited && usage.plan === 'FREE' && usage.used > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#111114] px-5 py-4 text-white">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">
              {usage.remaining > 0
                ? `Like the staged result? ${usage.remaining} free ${usage.remaining === 1 ? 'credit' : 'credits'} left.`
                : 'Your free staging credits are used.'}
            </p>
            <p className="text-xs text-gray-300">
              Upgrade to Pro (S$49/mo) for {PRO_MONTHLY_STAGINGS} monthly credits plus unlimited active properties, or grab a S$24 credit pack.
            </p>
          </div>
          <Link href="/account#plans" className="action-primary shrink-0">
            See plans &amp; packs
          </Link>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* Drop & Go Upload Zone + Batch Actions */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          className="hidden"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <div
          onDragOver={(event) => {
            event.preventDefault()
            if (!dragActive) setDragActive(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDragActive(false)
            }
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragActive(false)
            if (uploading || uploadingRef.current) return
            void handleFiles(event.dataTransfer.files)
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition ${
            dragActive
              ? 'border-brand-600 bg-rose-50/70'
              : 'border-gray-300 bg-gray-50/70'
          }`}
        >
          <p className="text-sm font-semibold text-ink">
            {uploading && uploadProgress
              ? `Uploading ${Math.min(uploadProgress.done + 1, uploadProgress.total)} of ${uploadProgress.total}...`
              : 'Drop up to 30 property photos here'}
          </p>
          <p className="mt-1 text-xs text-gray-600">
            Auto-detects rooms. Pick styles per room and queue while they upload.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className={roomGroups.length === 0 ? 'action-primary' : 'action-secondary'}
            >
              {uploading ? 'Uploading...' : w.marketingUploadPhotos}
            </button>
            <label className="inline-flex items-center gap-2 text-xs text-gray-600">
              <span>{w.marketingRoomLabel}:</span>
              <select
                aria-label={w.marketingRoomLabel}
                value={roomPreset}
                onChange={(event) => setRoomPreset(event.target.value)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="Auto">Auto-detect room</option>
                {roomPresets.map((room) => (
                  <option key={room} value={room}>{room}</option>
                ))}
                <option value="__custom__">{w.marketingCustomRoom}</option>
              </select>
            </label>
          </div>
          {roomPreset === '__custom__' && (
            <div className="mt-3 w-full max-w-xs">
              <input
                type="text"
                aria-label={w.marketingCustomRoom}
                value={customRoom}
                onChange={(event) => setCustomRoom(event.target.value)}
                placeholder="e.g. Study or Master bedroom"
                className="field"
              />
            </div>
          )}
        </div>

        {roomGroups.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="action-group w-full sm:w-auto">
              <button
                type="button"
                disabled={busyId !== null || !stagingEnabled}
                onClick={openExistingComposer}
                className="action-primary sm:w-auto"
              >
                {activeSelectedIds.length > 0
                  ? `Stage ${Math.min(activeSelectedIds.length, 30)} selected`
                  : 'Batch stage photos'}
              </button>
              {allStagedPairs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReviewPairFilterIds(null)
                    setReviewOpen(true)
                  }}
                  className="action-secondary"
                >
                  Review &amp; export ({allStagedPairs.length} staged)
                </button>
              )}
              {activeSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-link px-1 text-xs font-medium"
                >
                  Clear {activeSelectedIds.length} selected
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span>Single-shot style:</span>
              <select
                id="marketing-style-select"
                aria-label={w.marketingStagingStyle}
                value={stagingStyle}
                onChange={(event) => setStagingStyle(event.target.value as MarketingStagingStyle)}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-ink"
              >
                {styleOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        <details className="rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-2.5 text-xs text-gray-700">
          <summary className="cursor-pointer font-medium text-ink">
            Export &amp; watermark settings ({includeBranding ? `Branded, ${placement}` : 'Clean'})
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-gray-200 pt-3 text-xs text-gray-600">
            <div className="flex items-center gap-2">
              <span>Export:</span>
              <div className="inline-flex rounded-xl bg-gray-200/70 p-1" role="group" aria-label="Export watermark mode">
                <button
                  type="button"
                  onClick={() => setIncludeBranding(true)}
                  aria-pressed={includeBranding}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                    includeBranding ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-600 hover:text-ink'
                  }`}
                >
                  Branded
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeBranding(false)}
                  aria-pressed={!includeBranding}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                    !includeBranding ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-600 hover:text-ink'
                  }`}
                >
                  Clean
                </button>
              </div>
            </div>
            {includeBranding && (
              <>
                <label className="flex items-center gap-2">
                  <span>Watermark:</span>
                  <select
                    value={placement}
                    onChange={(event) => setPlacement(event.target.value as WatermarkPlacement)}
                    className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="bottom-right">Bottom right</option>
                    <option value="bottom-left">Bottom left</option>
                    <option value="diagonal">Subtle diagonal</option>
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <span>Opacity {Math.round(opacity * 100)}%</span>
                  <input
                    type="range"
                    min={0.3}
                    max={1}
                    step={0.05}
                    value={opacity}
                    onChange={(event) => setOpacity(Number(event.target.value))}
                  />
                </label>
              </>
            )}
            {imageFloorPlans.length > 0 && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeFloorPlansInZip}
                  onChange={(event) => setIncludeFloorPlansInZip(event.target.checked)}
                />
                <span>Include floor plans in ZIP export</span>
              </label>
            )}
          </div>
        </details>

        {(floorPlans.length > 0 || canEditFloorPlans) && (
          <div className="space-y-3 border-t border-gray-100 pt-3">
            <FloorPlanMap
              propertyId={propertyId}
              initialFloorPlans={floorPlans}
              canEdit={canEditFloorPlans}
              compactEmpty
              onFloorPlansChange={setFloorPlans}
            />
            {imageFloorPlans.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {imageFloorPlans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleExportFloorPlan(plan)}
                    className="action-secondary"
                  >
                    {busyId === `export-fp:${plan.id}`
                      ? 'Exporting...'
                      : `Export ${plan.label}${includeBranding ? ' with watermark' : ''}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Background staging progress console */}
      {latestBatchSummary &&
        (latestBatchSummary.hasActive || latestBatchSummary.batchId !== dismissedBatchId) && (
          <section
            aria-live="polite"
            className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-ink tabular-nums">
                  {latestBatchSummary.hasActive
                    ? `Staging ${Math.min(latestBatchSummary.doneCount + 1, latestBatchSummary.total)} of ${latestBatchSummary.total} ${latestBatchSummary.total === 1 ? 'photo' : 'photos'}`
                    : latestBatchSummary.failed === 0
                      ? `All ${latestBatchSummary.completed} staged ${latestBatchSummary.completed === 1 ? 'photo' : 'photos'} ready`
                      : `${latestBatchSummary.completed} of ${latestBatchSummary.total} staged, ${latestBatchSummary.failed} skipped (credits refunded)`}
                </p>
                <p className="text-xs text-gray-600">
                  {latestBatchSummary.hasActive
                    ? `${latestBatchSummary.mixedStyles ? 'Mixed styles' : styleLabel(latestBatchSummary.style, country)}. Runs in the background. Safe to leave this page and come back later.`
                    : latestBatchSummary.mixedStyles
                      ? 'Mixed styles'
                      : styleLabel(latestBatchSummary.style, country)}
                </p>
              </div>
              <div className="action-group w-full sm:w-auto">
                {!latestBatchSummary.hasActive && latestBatchSummary.completedAssetIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewPairFilterIds(new Set(latestBatchSummary.completedAssetIds))
                      setReviewOpen(true)
                    }}
                    className="action-primary sm:w-auto"
                  >
                    Review &amp; export ({latestBatchSummary.completedAssetIds.length})
                  </button>
                )}
                {!latestBatchSummary.hasActive && latestBatchSummary.failedSourceIds.length > 0 && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void performBatchStage(latestBatchSummary.failedSourceIds, {
                        style: latestBatchSummary.style,
                        quality:
                          latestBatchSummary.qualityTier === 'STUDIO_HD'
                            ? 'STUDIO_HD'
                            : 'STANDARD',
                      })
                    }
                    className="action-secondary"
                  >
                    Retry {latestBatchSummary.failedSourceIds.length} failed
                  </button>
                )}
                {!latestBatchSummary.hasActive && (
                  <button
                    type="button"
                    onClick={() => setDismissedBatchId(latestBatchSummary.batchId)}
                    className="text-link text-xs"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  latestBatchSummary.failed > 0 && !latestBatchSummary.hasActive
                    ? 'bg-amber-500'
                    : 'bg-brand-600'
                }`}
                style={{
                  width: `${Math.max(
                    latestBatchSummary.hasActive ? 8 : 100,
                    Math.round((latestBatchSummary.doneCount / latestBatchSummary.total) * 100),
                  )}%`,
                }}
              />
            </div>
          </section>
        )}

      <BatchComposerModal
        open={composerOpen}
        country={country}
        slots={composerSlots}
        defaultStyle={stagingStyle}
        quality={composerQuality}
        smartMode={composerSmartMode}
        usage={usage}
        stagingEnabled={stagingEnabled}
        autoSubmitArmed={autoSubmitArmed}
        submitting={busyId === 'stage:batch'}
        error={error}
        onChangeDefaultStyle={(nextStyle) => {
          setStagingStyle(nextStyle)
          setComposerSlots((current) =>
            current.map((slot) => {
              if (slot.manualOverride || slot.action !== 'stage') return slot
              if (slot.reason === 'Exterior' && nextStyle !== 'DECLUTTER_ONLY') {
                return slot
              }
              return { ...slot, style: nextStyle }
            }),
          )
        }}
        onChangeQuality={(nextQuality) => setStagingQuality(nextQuality)}
        onToggleSmartMode={(smart) => {
          setComposerSmartMode(smart)
          setComposerSlots((current) => {
            if (!smart) {
              return current.map((slot) =>
                slot.manualOverride
                  ? slot
                  : { ...slot, action: 'stage', style: stagingStyle, reason: null },
              )
            }
            const readyList = current
              .filter((s) => !s.manualOverride && s.uploadStatus === 'ready')
              .map((s) => ({ id: s.slotId, roomLabel: s.roomLabel }))
            const plan = buildSmartBatchPlan(readyList, stagingStyle)
            return current.map((slot) => {
              if (slot.manualOverride) return slot
              const planned = plan[slot.slotId] ?? smartBatchActionForRoom(slot.roomLabel, stagingStyle)
              return {
                ...slot,
                action: planned.action,
                style: planned.style ?? stagingStyle,
                reason: planned.reason,
              }
            })
          })
        }}
        onUpdateSlot={(slotId, action, style) => {
          setComposerSlots((current) =>
            current.map((slot) =>
              slot.slotId === slotId
                ? {
                    ...slot,
                    action,
                    style: style ?? slot.style,
                    reason: action === 'skip' ? 'Skipped' : null,
                    manualOverride: true,
                  }
                : slot,
            ),
          )
        }}
        onCapToAffordable={(maxAffordableCount) => {
          let kept = 0
          setComposerSlots((current) =>
            current.map((slot) => {
              if (slot.uploadStatus === 'error' || slot.action !== 'stage') return slot
              if (kept < maxAffordableCount) {
                kept += 1
                return { ...slot, manualOverride: true }
              }
              return {
                ...slot,
                action: 'skip',
                reason: 'Capped',
                manualOverride: true,
              }
            }),
          )
        }}
        onSubmit={() => void handleComposerSubmit()}
        onDisarm={() => setAutoSubmitArmed(false)}
        onClose={closeComposer}
      />

      <BatchReviewModal
        open={reviewOpen}
        country={country}
        pairs={visibleReviewPairs}
        latestJobBySource={latestJobBySource}
        stagingEnabled={stagingEnabled}
        canAffordActive={canAffordActive}
        zipProgress={zipProgress}
        error={error}
        onRegenerate={async (rootId, style) => {
          await submitBatchItems([{ assetId: rootId, style }])
        }}
        onDownloadZip={handleDownloadZip}
        onClose={() => setReviewOpen(false)}
      />

      {/* Interactive Before / After comparison viewer */}
      {comparePair && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              {w.marketingCompareBeforeAfter}: {comparePair.root.roomLabel}
            </h2>
            <button
              type="button"
              onClick={() => setCompareGroupId(null)}
              className="text-link text-sm"
            >
              Close
            </button>
          </div>
          {comparePair.variants.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {comparePair.variants.map((variant) => (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => setCompareTargetId(variant.id)}
                  className={variant.id === comparePair.target.id ? 'action-secondary' : 'rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700'}
                >
                  {variant.variant === 'STAGED'
                    ? `${w.marketingStaged}${variant.stagingStyle ? ` (${styleLabel(variant.stagingStyle, country)})` : ''}`
                    : w.marketingEnhanced}
                </button>
              ))}
            </div>
          )}
          <div
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              updateSliderFromPointer(event.clientX, event.currentTarget.getBoundingClientRect())
            }}
            onPointerMove={(event) => {
              if (event.buttons > 0 || event.currentTarget.hasPointerCapture(event.pointerId)) {
                updateSliderFromPointer(event.clientX, event.currentTarget.getBoundingClientRect())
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
            className="relative aspect-[4/3] w-full touch-none cursor-ew-resize overflow-hidden rounded-xl bg-gray-900 select-none"
          >
            <img
              src={comparePair.root.url}
              alt={w.marketingOriginal}
              draggable={false}
              className="pointer-events-none h-full w-full object-contain"
            />
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 0 0 ${sliderPercent}%)` }}
            >
              <img
                src={comparePair.target.url}
                alt={comparePair.target.variant === 'STAGED' ? w.marketingStaged : w.marketingEnhanced}
                draggable={false}
                className="h-full w-full object-contain"
              />
            </div>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
              style={{ left: `${sliderPercent}%` }}
            />
            <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
              {w.marketingOriginal}
            </span>
            <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
              {comparePair.target.variant === 'STAGED' ? w.marketingStaged : w.marketingEnhanced}
            </span>
          </div>
          <input
            type="range"
            aria-label={w.marketingCompareBeforeAfter}
            min={0}
            max={100}
            value={sliderPercent}
            onChange={(event) => setSliderPercent(Number(event.target.value))}
            className="w-full"
          />
          {comparePair.target.variant === 'STAGED' && stagingEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              <p className="text-xs text-gray-600">
                Spot a detail to fix? Request an adjustment while keeping the rest of this look intact.
              </p>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => openAdjustModal(comparePair.target, comparePair.root.id)}
                className="action-secondary"
              >
                Adjust this look
              </button>
            </div>
          )}
        </section>
      )}

      {adjustTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Adjust staged photo"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-lg space-y-3.5 rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink">Adjust this look</h2>
                <p className="truncate text-xs text-gray-500">
                  {adjustTarget.variant.roomLabel}
                  {adjustTarget.variant.stagingStyle
                    ? ` (${styleLabel(adjustTarget.variant.stagingStyle, country)})`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => setAdjustTarget(null)}
                className="text-link text-sm"
              >
                Close
              </button>
            </div>

            <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-gray-900 select-none">
              <div
                role="button"
                tabIndex={0}
                aria-label={
                  adjustShowOriginal
                    ? 'Viewing original reference. Click to return to staged photo.'
                    : 'Tap staged photo to pin a spot to fix'
                }
                onClick={(event) => {
                  if (busyId !== null) return
                  if (adjustShowOriginal) {
                    setAdjustShowOriginal(false)
                    return
                  }
                  const rect = event.currentTarget.getBoundingClientRect()
                  if (rect.width <= 0 || rect.height <= 0) return
                  const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
                  const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
                  setAdjustFocusPoint({ x, y })
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    if (adjustShowOriginal) {
                      setAdjustShowOriginal(false)
                    } else {
                      setAdjustFocusPoint({ x: 0.5, y: 0.5 })
                    }
                  }
                }}
                className={`relative h-full w-full ${adjustShowOriginal ? 'cursor-pointer' : 'cursor-crosshair'}`}
              >
                <img
                  src={adjustShowOriginal ? adjustTarget.rootUrl : adjustTarget.variant.url}
                  alt={adjustShowOriginal ? 'Original reference' : 'Current staged look'}
                  draggable={false}
                  className="pointer-events-none h-full w-full object-cover"
                />
                {!adjustShowOriginal && adjustFocusPoint && (
                  <span
                    aria-hidden="true"
                    style={{
                      left: `${adjustFocusPoint.x * 100}%`,
                      top: `${adjustFocusPoint.y * 100}%`,
                    }}
                    className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600/25 shadow ring-2 ring-brand-600"
                  />
                )}
              </div>
              <span
                className={`pointer-events-none absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white ${
                  !adjustShowOriginal && adjustFocusPoint
                    ? 'bg-brand-600/90'
                    : 'bg-black/70 ring-1 ring-white/15'
                }`}
              >
                {adjustShowOriginal
                  ? 'Original reference'
                  : adjustFocusPoint
                    ? 'Spot pinned'
                    : 'Tap to pin spot'}
              </span>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => setAdjustShowOriginal((cur) => !cur)}
                className={`absolute top-2.5 right-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  adjustShowOriginal
                    ? 'bg-white text-gray-900 shadow-xs hover:bg-gray-100'
                    : 'bg-black/75 text-white ring-1 ring-white/20 hover:bg-black/90'
                }`}
              >
                {adjustShowOriginal ? 'Show staged' : 'Show original'}
              </button>
              {!adjustShowOriginal && adjustFocusPoint && (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => setAdjustFocusPoint(null)}
                  className="absolute right-2.5 bottom-2.5 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-medium text-white ring-1 ring-white/15 hover:bg-black"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STAGING_ADJUSTMENT_PRESETS.map((preset) => {
                const selected = adjustPresets.includes(preset.label)
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={selected}
                    disabled={busyId !== null}
                    onClick={() =>
                      setAdjustPresets((cur) =>
                        cur.includes(preset.label)
                          ? cur.filter((item) => item !== preset.label)
                          : [...cur, preset.label],
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-600'
                        : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                    }`}
                  >
                    {selected && <span aria-hidden="true">&#10003;</span>}
                    {preset.label}
                  </button>
                )
              })}
            </div>

            <div>
              <textarea
                id="staging-adjustment-note"
                aria-label="Additional adjustment note"
                rows={2}
                maxLength={400}
                disabled={busyId !== null}
                value={adjustNote}
                onChange={(event) => setAdjustNote(event.target.value)}
                placeholder="Optional note: e.g. Match the window grille color to the black door gate"
                className="w-full rounded-xl bg-gray-100 px-3 py-2.5 text-sm text-ink placeholder:text-gray-500 focus:bg-white focus:ring-2 focus:ring-brand-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-full bg-gray-100 p-1">
              {(['STANDARD', 'STUDIO_HD'] as const).map((tier) => {
                const cost = STAGING_CREDIT_COST[tier]
                const affordable = usage.unlimited || usage.remaining >= cost
                const active = adjustQuality === tier
                return (
                  <button
                    key={tier}
                    type="button"
                    disabled={busyId !== null || !affordable}
                    onClick={() => setAdjustQuality(tier)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-white text-brand-700 shadow-xs'
                        : 'text-gray-600 hover:text-ink'
                    } ${!affordable ? 'opacity-45' : ''}`}
                  >
                    {tier === 'STUDIO_HD'
                      ? `HD 2K (${cost} credits)`
                      : `Standard (${cost} credit)`}
                  </button>
                )
              })}
            </div>

            <p className="text-xs text-gray-500">
              Saved as a new look beside your current version (
              {usage.unlimited ? 'unlimited credits' : `${usage.remaining} credits left`}).
            </p>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => setAdjustTarget(null)}
                className="action-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  busyId !== null ||
                  composeAdjustmentNote(adjustPresets, adjustNote).length < 3 ||
                  (!usage.unlimited && usage.remaining < STAGING_CREDIT_COST[adjustQuality])
                }
                onClick={() => void handleSubmitAdjustment()}
                className="action-primary"
              >
                {busyId === `adjust:${adjustTarget.variant.id}`
                  ? 'Applying adjustment...'
                  : `Apply adjustment (${STAGING_CREDIT_COST[adjustQuality]} ${STAGING_CREDIT_COST[adjustQuality] === 1 ? 'credit' : 'credits'})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Room-grouped gallery */}
      {roomGroups.length === 0 ? (
        <section className="rounded-2xl border border-gray-200 bg-white px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-ink">{w.marketingNoPhotosTitle}</h2>
          <p className="mt-2 text-sm text-gray-600">{w.marketingNoPhotosBody}</p>
        </section>
      ) : (
        <div className="space-y-8">
          {roomGroups.map(([room, items]) => (
            <section key={room} className="space-y-3">
              <h2 className="text-lg font-semibold text-ink">{room}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {items.map(({ root, variants }) => {
                  const hasEnhanced = variants.some((v) => v.variant === 'ENHANCED')
                  const isRenaming = renamingId === root.id
                  const mismatch = mismatchPrompt?.assetId === root.id ? mismatchPrompt : null
                  const isSelected = selectedIds.has(root.id)
                  const latestJob = latestJobBySource.get(root.id)
                  const isJobActive =
                    latestJob?.status === 'QUEUED' || latestJob?.status === 'PROCESSING'
                  const showJobFailed =
                    latestJob?.status === 'FAILED' &&
                    !variants.some(
                      (v) =>
                        v.variant === 'STAGED' &&
                        new Date(v.createdAt).getTime() >=
                          new Date(latestJob.createdAt).getTime(),
                    )
                  return (
                  <div
                    key={root.id}
                    className={`overflow-hidden rounded-2xl border bg-white transition ${
                      isSelected
                        ? 'border-brand-600 ring-2 ring-brand-600'
                        : 'border-gray-200'
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-gray-100">
                      <img
                        src={root.posterUrl ?? root.url}
                        alt={root.roomLabel}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-semibold text-white">
                        {w.marketingOriginal}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSelected(root.id)}
                        aria-pressed={isSelected}
                        aria-label={`Select ${root.roomLabel} for batch staging`}
                        className={`absolute top-2.5 right-2.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                          isSelected
                            ? 'bg-ink text-white'
                            : 'bg-black/70 text-white hover:bg-black/85'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                      {(isJobActive || showJobFailed) && (
                        <span
                          className={`absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            showJobFailed
                              ? 'bg-amber-600 text-white'
                              : 'bg-black/80 text-white'
                          }`}
                        >
                          {latestJob?.status === 'PROCESSING'
                            ? 'Staging...'
                            : latestJob?.status === 'QUEUED'
                              ? 'Queued'
                              : 'Skipped (refunded)'}
                        </span>
                      )}
                    </div>
                    <div className="space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{root.roomLabel}</span>
                        {!isRenaming && (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            onClick={() => {
                              setRenamingId(root.id)
                              setRenameDraft(root.roomLabel)
                            }}
                            className="text-link text-xs"
                          >
                            Rename
                          </button>
                        )}
                      </div>

                      {root.roomLabel === 'Room' && !isRenaming && (
                        <div className="space-y-1.5 rounded-xl bg-amber-50 p-3">
                          <p className="text-xs font-medium text-amber-950">Confirm room:</p>
                          <div className="flex flex-wrap gap-1.5">
                            {(root.roomDetection?.alternatives ?? ['Living room', 'Master bedroom', 'Bedroom', 'Kitchen', 'Study']).map((alt) => (
                              <button
                                key={alt}
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void handleRename(root.id, alt)}
                                className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-950 hover:bg-amber-100"
                              >
                                {alt}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {isRenaming && (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()
                            void handleRename(root.id, renameDraft)
                          }}
                          className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3"
                        >
                          <label htmlFor={`rename-${root.id}`} className="block text-xs font-medium text-gray-700">
                            Room name
                          </label>
                          <input
                            id={`rename-${root.id}`}
                            type="text"
                            value={renameDraft}
                            onChange={(event) => setRenameDraft(event.target.value)}
                            list={`room-presets-${root.id}`}
                            className="field w-full"
                          />
                          <datalist id={`room-presets-${root.id}`}>
                            {roomPresets.map((preset) => (
                              <option key={preset} value={preset} />
                            ))}
                          </datalist>
                          <div className="action-group">
                            <button
                              type="submit"
                              disabled={busyId !== null || !renameDraft.trim()}
                              className="action-secondary"
                            >
                              {busyId === `rename:${root.id}` ? 'Saving…' : 'Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(null)
                                setRenameDraft('')
                              }}
                              className="text-link text-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      {mismatch && (
                        <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                          <p className="font-medium">
                            This photo looks like {mismatch.suggestedLabel}, not {mismatch.currentLabel}.
                          </p>
                          <div className="action-group">
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={async () => {
                                const renamed = await handleRename(root.id, mismatch.suggestedLabel)
                                if (renamed) await performBatchStage([root.id])
                              }}
                              className="action-primary"
                            >
                              Rename to {mismatch.suggestedLabel} &amp; stage
                            </button>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => void performBatchStage([root.id])}
                              className="action-secondary"
                            >
                              Stage as {mismatch.currentLabel} anyway
                            </button>
                            <button
                              type="button"
                              onClick={() => setMismatchPrompt(null)}
                              className="text-link text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="action-group">
                        <button
                          type="button"
                          disabled={busyId !== null || hasEnhanced}
                          onClick={() => void handleEnhance(root)}
                          className="action-secondary flex-1"
                        >
                          {busyId === `enhance:${root.id}`
                            ? w.marketingEnhancing
                            : hasEnhanced
                              ? w.marketingEnhanced
                              : w.marketingEnhanceFree}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null || isJobActive || !stagingEnabled || !canAffordActive}
                          title={!stagingEnabled ? 'Virtual staging is not enabled on this server yet' : undefined}
                          onClick={() => void handleStage(root)}
                          className="action-secondary flex-1"
                        >
                          {busyId === `stage:${root.id}` || busyId === `detect:${root.id}`
                            ? w.marketingStaging
                            : isJobActive
                              ? (latestJob?.status === 'PROCESSING' ? 'Staging...' : 'Queued')
                              : w.marketingStageRoom}
                        </button>
                      </div>

                      {variants.length > 0 && (
                        <div className="space-y-2 border-t border-gray-100 pt-3">
                          {variants.map((variant) => (
                            <div
                              key={variant.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setCompareGroupId(root.id)
                                  setCompareTargetId(variant.id)
                                  setSliderPercent(50)
                                }}
                                className="inline-flex min-w-0 items-center gap-2 text-left text-xs font-medium text-ink hover:underline"
                              >
                                <img
                                  src={variant.posterUrl ?? variant.url}
                                  alt=""
                                  className="h-8 w-8 shrink-0 rounded object-cover"
                                />
                                <span className="truncate">
                                  {variant.variant === 'STAGED'
                                    ? `${w.marketingStaged}${variant.stagingStyle ? ` (${styleLabel(variant.stagingStyle, country)})` : ''}`
                                    : w.marketingEnhanced}
                                </span>
                              </button>
                              <div className="flex flex-wrap items-center gap-2">
                                {variant.variant === 'STAGED' && stagingEnabled && (
                                  <button
                                    type="button"
                                    disabled={busyId !== null}
                                    onClick={() => openAdjustModal(variant, root.id)}
                                    className="text-link text-xs font-medium"
                                  >
                                    Adjust
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId !== null}
                                  onClick={() => void handleWatermarkExport(variant)}
                                  className="text-link text-xs"
                                >
                                  Export
                                </button>
                                {confirmDeleteId === variant.id ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="text-link text-xs"
                                    >
                                      {w.keep}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyId !== null}
                                      onClick={() => void handleDelete(variant)}
                                      className="action-danger-confirm"
                                    >
                                      {w.delete}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyId !== null}
                                    onClick={() => setConfirmDeleteId(variant.id)}
                                    className="action-danger"
                                  >
                                    {w.delete}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleWatermarkExport(root)}
                          className="text-link text-sm"
                        >
                          {w.marketingExportWatermark}
                        </button>
                        {confirmDeleteId === root.id ? (
                          <div className="action-group">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-link text-sm"
                            >
                              {w.keep}
                            </button>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => void handleDelete(root)}
                              className="action-danger-confirm"
                            >
                              {w.delete}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(root.id)}
                            className="action-danger"
                          >
                            {w.marketingDeletePhoto}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
