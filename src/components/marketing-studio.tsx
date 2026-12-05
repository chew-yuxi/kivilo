'use client'
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { downscale } from '@/lib/downscale'
import { usePwa } from '@/components/locale'
import { STAGING_CREDIT_COST } from '@/lib/plan-limits'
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

const STAGING_STYLES: Array<{ value: MarketingStagingStyle; label: string }> = [
  { value: 'MODERN_CONDO', label: 'Modern condo' },
  { value: 'JAPANDI', label: 'Japandi' },
  { value: 'LUXURY_GCB', label: 'Luxury GCB' },
  { value: 'MINIMALIST', label: 'Minimalist' },
  { value: 'DECLUTTER_ONLY', label: 'Declutter only' },
  { value: 'DAY_TO_DUSK', label: 'Blue sky & twilight' },
]

type StagingQuality = 'STANDARD' | 'STUDIO_HD'

export function MarketingStudio({
  propertyId,
  propertyAddress,
  agentName,
  country,
  initialAssets,
  initialStagingJobs = [],
  initialUsage,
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
  branding: BrandingSummary
  stagingEnabled: boolean
}) {
  const w = usePwa()
  const [assets, setAssets] = useState<MarketingAssetView[]>(initialAssets)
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
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const canAffordStandard = usage.unlimited || usage.remaining >= STAGING_CREDIT_COST.STANDARD
  const canAffordHd = usage.unlimited || usage.remaining >= STAGING_CREDIT_COST.STUDIO_HD
  const effectiveQuality: StagingQuality =
    stagingQuality === 'STUDIO_HD' && !canAffordHd && canAffordStandard
      ? 'STANDARD'
      : stagingQuality
  const canAffordActive =
    usage.unlimited || usage.remaining >= STAGING_CREDIT_COST[effectiveQuality]

  const activeRoomLabel = roomPreset === '__custom__'
    ? customRoom.trim() || 'Room'
    : roomPreset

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
    return {
      batchId: chosen[0].batchId,
      style: chosen[0].style,
      qualityTier: chosen[0].qualityTier,
      total: chosen.length,
      completed,
      failed: failedJobs.length,
      failedSourceIds: failedJobs.map((j) => j.sourceAssetId),
      doneCount: completed + failedJobs.length,
      queued,
      processing,
      hasActive: queued + processing > 0,
    }
  }, [stagingJobs])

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

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    const fileList = Array.from(files)
    setUploading(true)
    setUploadProgress({ done: 0, total: fileList.length })
    setError(null)
    setNotice(null)
    try {
      const created: MarketingAssetView[] = []
      let cursor = 0
      const workerCount = Math.min(3, fileList.length)
      const uploadOne = async (file: File) => {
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
          }),
        })
        if (!regResponse.ok) {
          const data = await regResponse.json().catch(() => ({}))
          throw new Error(data.message ?? 'Could not save uploaded photo.')
        }
        created.push((await regResponse.json()) as MarketingAssetView)
        setUploadProgress((cur) => (cur ? { done: cur.done + 1, total: cur.total } : null))
      }

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (cursor < fileList.length) {
            const nextFile = fileList[cursor]
            cursor += 1
            await uploadOne(nextFile)
          }
        }),
      )

      setAssets((current) => [...current, ...created])
      if (created.length === 1) {
        const detection = created[0].roomDetection
        if (detection && detection.confidence === 'low') {
          setNotice(
            `Added 1 photo labeled Room (uncertain: try ${detection.alternatives.join(', ')}). Click Rename to confirm.`,
          )
        } else if (detection) {
          setNotice(
            `Added 1 photo (detected as ${created[0].roomLabel}; click Rename if needed).`,
          )
        } else {
          setNotice(`Added 1 photo (${created[0].roomLabel}).`)
        }
      } else {
        setSelectedIds(new Set(created.map((item) => item.id)))
        const uncertain = created.filter((item) => item.roomDetection?.confidence === 'low').length
        setNotice(
          uncertain > 0
            ? `Uploaded ${created.length} photos (${uncertain} labeled Room). Selected all ${created.length} below for one-shot background staging.`
            : `Uploaded ${created.length} photos. Pick a style and click Stage ${created.length} photos to run them in the background.`,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
      setUploadProgress(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleEnhance(asset: MarketingAssetView) {
    if (assets.some((item) => item.sourceAssetId === asset.id && item.variant === 'ENHANCED')) {
      return
    }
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

  async function performBatchStage(
    targetAssetIds: string[],
    options: { style?: MarketingStagingStyle; quality?: StagingQuality } = {},
  ) {
    if (targetAssetIds.length === 0) return
    const styleToUse = options.style ?? stagingStyle
    const qualityToUse = options.quality ?? effectiveQuality
    setBusyId(targetAssetIds.length === 1 ? `stage:${targetAssetIds[0]}` : 'stage:batch')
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
            assetIds: targetAssetIds.slice(0, 30),
            style: styleToUse,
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Virtual staging failed.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleStage(asset: MarketingAssetView) {
    setBusyId(`detect:${asset.id}`)
    setError(null)
    setNotice(null)
    setMismatchPrompt(null)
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
  }

  function updateSliderFromPointer(clientX: number, rect: DOMRect) {
    if (!rect.width) return
    const pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))
    setSliderPercent(Math.round(pct))
  }

  async function handleDelete(asset: MarketingAssetView) {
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
      setBusyId(null)
    }
  }

  async function handleWatermarkExport(asset: MarketingAssetView) {
    setBusyId(`export:${asset.id}`)
    setError(null)
    try {
      const response = await fetch(asset.url)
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
        ].filter(Boolean).join(' · ')
        const line2 = [branding?.agencyName?.trim(), branding?.phone?.trim()].filter(Boolean).join(' · ')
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
            const reserveStagedHeight = asset.variant === 'STAGED' && placement === 'bottom-right' ? subSize + 28 : 0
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

        // Mandatory CEA-safe disclosure pill on virtually staged exports.
        if (asset.variant === 'STAGED') {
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

        const outBlob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Could not export image.'))),
            'image/jpeg',
            0.92,
          ),
        )
        const dlUrl = URL.createObjectURL(outBlob)
        const link = document.createElement('a')
        const safeRoom = asset.roomLabel.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()
        const safeAddr = propertyAddress.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 32)
        link.href = dlUrl
        link.download = `${safeAddr}-${safeRoom}-${asset.variant.toLowerCase()}.jpg`
        link.click()
        URL.revokeObjectURL(dlUrl)
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export photo.')
    } finally {
      setBusyId(null)
    }
  }

  const costPerPhoto = STAGING_CREDIT_COST[effectiveQuality]
  const effectiveBatchCount = Math.min(activeSelectedIds.length, 30)
  const batchCreditsNeeded = effectiveBatchCount * costPerPhoto
  const maxBatchAffordable = usage.unlimited
    ? 30
    : Math.floor(usage.remaining / costPerPhoto)
  const canSubmitBatch =
    stagingEnabled &&
    effectiveBatchCount > 0 &&
    (usage.unlimited || usage.remaining >= batchCreditsNeeded)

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
        <p className="inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
          {usage.unlimited
            ? 'Virtual staging credits: Unlimited'
            : usage.isTrial
              ? `Virtual staging credits: ${usage.remaining} of ${usage.limit} free trial credit left`
              : `Virtual staging credits: ${usage.remaining} of ${usage.limit} left this month (${usage.plan})`}
        </p>
        {!usage.unlimited && usage.remaining < STAGING_CREDIT_COST.STUDIO_HD && (
          <Link href="/account" className="text-link inline-flex min-h-11 items-center text-xs font-medium">
            {usage.plan === 'FREE' ? 'Upgrade to Pro for 60 credits/mo and HD (2K)' : 'Manage plan'}
          </Link>
        )}
      </div>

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

      {/* Upload & Room Controls */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="marketing-room-select" className="block text-sm font-medium text-gray-700">
              {w.marketingRoomLabel}
            </label>
            <select
              id="marketing-room-select"
              value={roomPreset}
              onChange={(event) => setRoomPreset(event.target.value)}
              className="field mt-1.5"
            >
              <option value="Auto">Auto-detect room</option>
              {ROOM_PRESETS.map((room) => (
                <option key={room} value={room}>{room}</option>
              ))}
              <option value="__custom__">{w.marketingCustomRoom}</option>
            </select>
          </div>
          {roomPreset === '__custom__' && (
            <div>
              <label htmlFor="marketing-custom-room" className="block text-sm font-medium text-gray-700">
                {w.marketingCustomRoom}
              </label>
              <input
                id="marketing-custom-room"
                type="text"
                value={customRoom}
                onChange={(event) => setCustomRoom(event.target.value)}
                placeholder="e.g. Study or Master bedroom"
                className="field mt-1.5"
              />
            </div>
          )}
          <div>
            <label htmlFor="marketing-style-select" className="block text-sm font-medium text-gray-700">
              {w.marketingStagingStyle}
            </label>
            <select
              id="marketing-style-select"
              value={stagingStyle}
              onChange={(event) => setStagingStyle(event.target.value as MarketingStagingStyle)}
              className="field mt-1.5"
            >
              {STAGING_STYLES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="marketing-quality-select" className="block text-sm font-medium text-gray-700">
              Render quality
            </label>
            <select
              id="marketing-quality-select"
              value={effectiveQuality}
              onChange={(event) => setStagingQuality(event.target.value as StagingQuality)}
              className="field mt-1.5"
            >
              <option value="STANDARD" disabled={!canAffordStandard}>
                Standard (Fast, 1 credit)
              </option>
              <option value="STUDIO_HD" disabled={!canAffordHd}>
                HD (2K detail, 2 credits){!canAffordHd ? ' (needs 2 credits)' : ''}
              </option>
            </select>
            {!canAffordHd && (
              <p className="mt-1 text-xs text-gray-600">
                HD (2K) needs 2 staging credits.{' '}
                <Link href="/account" className="text-link">
                  {usage.plan === 'FREE' ? 'Upgrade to Pro' : 'Check plan'}
                </Link>
              </p>
            )}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          className="hidden"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className={roomGroups.length === 0 ? 'action-primary' : 'action-secondary'}
          >
            {uploading && uploadProgress
              ? `Uploading ${Math.min(uploadProgress.done + 1, uploadProgress.total)} of ${uploadProgress.total}...`
              : uploading
                ? 'Uploading...'
                : w.marketingUploadPhotos}
          </button>

          {roomGroups.length > 0 && (
            <>
              <button
                type="button"
                disabled={busyId !== null || !canSubmitBatch}
                onClick={() => void performBatchStage(activeSelectedIds.slice(0, 30))}
                className="action-primary"
              >
                {busyId === 'stage:batch'
                  ? 'Queueing batch...'
                  : effectiveBatchCount > 0
                    ? `Stage ${effectiveBatchCount} ${effectiveBatchCount === 1 ? 'photo' : 'photos'}`
                    : 'Select photos to stage'}
              </button>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(unstagedRootIds.slice(0, 30)))}
                  disabled={unstagedRootIds.length === 0}
                  className="rounded-full border border-gray-300 bg-white px-3 py-1.5 font-medium text-ink hover:bg-gray-50 disabled:opacity-40"
                >
                  Unstaged ({unstagedRootIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(allRootIds.slice(0, 30)))}
                  className="rounded-full border border-gray-300 bg-white px-3 py-1.5 font-medium text-ink hover:bg-gray-50"
                >
                  All ({Math.min(allRootIds.length, 30)})
                </button>
                {activeSelectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-link px-1 font-medium"
                  >
                    Clear
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {roomGroups.length > 0 && activeSelectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-3.5 py-2.5 text-xs text-gray-700 tabular-nums">
            <span>
              {effectiveBatchCount} {effectiveBatchCount === 1 ? 'photo' : 'photos'}, {batchCreditsNeeded} {batchCreditsNeeded === 1 ? 'credit' : 'credits'}
              {usage.unlimited
                ? ', Unlimited plan'
                : `, ${Math.max(0, usage.remaining - batchCreditsNeeded)} left after`}
              {' '} (runs in the background, safe to leave page)
            </span>
            {!usage.unlimited && batchCreditsNeeded > usage.remaining && maxBatchAffordable > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set(activeSelectedIds.slice(0, maxBatchAffordable)))}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                Stage first {maxBatchAffordable}
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
          <div className="flex items-center gap-2">
            <span>Export:</span>
            <div className="inline-flex rounded-xl bg-gray-100 p-1" role="group" aria-label="Export watermark mode">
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
        </div>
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
                    ? `${STAGING_STYLES.find((s) => s.value === latestBatchSummary.style)?.label ?? latestBatchSummary.style}. Runs in the background. Safe to leave this page and come back later.`
                    : `${STAGING_STYLES.find((s) => s.value === latestBatchSummary.style)?.label ?? latestBatchSummary.style}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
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
                    ? `${w.marketingStaged}${variant.stagingStyle ? ` (${STAGING_STYLES.find((s) => s.value === variant.stagingStyle)?.label ?? variant.stagingStyle})` : ''}`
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
        </section>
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
                            {ROOM_PRESETS.map((preset) => (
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
                                    ? `${w.marketingStaged}${variant.stagingStyle ? ` (${STAGING_STYLES.find((s) => s.value === variant.stagingStyle)?.label ?? variant.stagingStyle})` : ''}`
                                    : w.marketingEnhanced}
                                </span>
                              </button>
                              <div className="flex flex-wrap items-center gap-2">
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
