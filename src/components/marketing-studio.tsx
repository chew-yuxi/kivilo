'use client'
/* eslint-disable @next/next/no-img-element */

import { useMemo, useRef, useState } from 'react'
import { downscale } from '@/lib/downscale'
import { usePwa } from '@/components/locale'
import type { MarketingAssetView } from '@/lib/marketing-media'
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
  branding,
  stagingEnabled,
}: {
  propertyId: string
  propertyAddress: string
  agentName: string
  country: string
  initialAssets: MarketingAssetView[]
  branding: BrandingSummary
  stagingEnabled: boolean
}) {
  const w = usePwa()
  const [assets, setAssets] = useState<MarketingAssetView[]>(initialAssets)
  const [roomPreset, setRoomPreset] = useState<string>('Auto')
  const [customRoom, setCustomRoom] = useState('')
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [stagingStyle, setStagingStyle] = useState<MarketingStagingStyle>('MODERN_CONDO')
  const [stagingQuality, setStagingQuality] = useState<StagingQuality>('STANDARD')
  const [placement, setPlacement] = useState<WatermarkPlacement>('bottom-right')
  const [opacity, setOpacity] = useState(0.85)
  const [compareGroupId, setCompareGroupId] = useState<string | null>(null)
  const [compareTargetId, setCompareTargetId] = useState<string | null>(null)
  const [sliderPercent, setSliderPercent] = useState(50)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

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
    setUploading(true)
    setError(null)
    setNotice(null)
    try {
      const created: MarketingAssetView[] = []
      for (const file of Array.from(files)) {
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
      }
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
        const uncertain = created.filter((item) => item.roomDetection?.confidence === 'low').length
        setNotice(
          uncertain > 0
            ? `Added ${created.length} photos (${uncertain} labeled Room for quick confirmation).`
            : `Added ${created.length} photos.`,
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleEnhance(asset: MarketingAssetView) {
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

  async function handleStage(asset: MarketingAssetView) {
    setBusyId(`stage:${asset.id}`)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch(
        `/api/v1/properties/${propertyId}/marketing/${asset.id}/stage`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ style: stagingStyle, quality: stagingQuality }),
        },
      )
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message ?? 'Virtual staging failed.')
      const created = data as MarketingAssetView
      setAssets((current) => [...current, created])
      setCompareGroupId(created.sourceAssetId ?? asset.id)
      setCompareTargetId(created.id)
      setSliderPercent(50)
      setNotice('Virtually staged copy created. Original photo stays untouched.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Virtual staging failed.')
    } finally {
      setBusyId(null)
    }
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
          agentName,
          branding?.ceaRegistration ? `${regPrefix} ${branding.ceaRegistration}` : null,
        ].filter(Boolean).join(' · ')
        const line2 = [branding?.agencyName, branding?.phone].filter(Boolean).join(' · ')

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
          ctx.fillText(line1 || branding?.agencyName || 'Kivilo', 0, 0)
          if (line2) {
            ctx.font = `500 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`
            ctx.fillText(line2, 0, Math.round(titleSize * 1.4))
          }
        } else {
          ctx.font = `600 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`
          const w1 = ctx.measureText(line1).width
          ctx.font = `500 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`
          const w2 = line2 ? ctx.measureText(line2).width : 0
          const padX = Math.round(titleSize * 0.75)
          const padY = Math.round(titleSize * 0.5)
          const boxW = Math.max(w1, w2) + padX * 2
          const boxH = padY * 2 + titleSize + (line2 ? subSize + 8 : 0)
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
          ctx.fillText(line1, x + padX, y + padY)
          if (line2) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.88)'
            ctx.font = `500 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`
            ctx.fillText(line2, x + padX, y + padY + titleSize + 6)
          }
        }
        ctx.restore()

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

  return (
    <div className="space-y-8">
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
              value={stagingQuality}
              onChange={(event) => setStagingQuality(event.target.value as StagingQuality)}
              className="field mt-1.5"
            >
              <option value="STANDARD">Standard (Fast · 1 credit)</option>
              <option value="STUDIO_HD">Studio HD (2K detail · 2 credits)</option>
            </select>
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
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="action-primary"
        >
          {uploading ? 'Uploading…' : w.marketingUploadPhotos}
        </button>

        <div className="flex flex-wrap items-center gap-4 border-t border-gray-100 pt-3 text-xs text-gray-600">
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
        </div>
      </section>

      {/* Interactive Before / After comparison viewer */}
      {comparePair && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              {w.marketingCompareBeforeAfter} · {comparePair.root.roomLabel}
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
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-gray-900 select-none">
            <img
              src={comparePair.root.url}
              alt={w.marketingOriginal}
              className="h-full w-full object-contain"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 0 0 ${sliderPercent}%)` }}
            >
              <img
                src={comparePair.target.url}
                alt={comparePair.target.variant === 'STAGED' ? w.marketingStaged : w.marketingEnhanced}
                className="h-full w-full object-contain"
              />
            </div>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
              style={{ left: `${sliderPercent}%` }}
            />
            <span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
              {w.marketingOriginal}
            </span>
            <span className="absolute top-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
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
                {items.map(({ root, variants }) => (
                  <div
                    key={root.id}
                    className="overflow-hidden rounded-2xl border border-gray-200 bg-white"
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
                    </div>
                    <div className="space-y-3 p-4">
                      <div className="action-group">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleEnhance(root)}
                          className="action-secondary flex-1"
                        >
                          {busyId === `enhance:${root.id}` ? w.marketingEnhancing : w.marketingEnhanceFree}
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          title={!stagingEnabled ? 'Virtual staging is not enabled on this server yet' : undefined}
                          onClick={() => void handleStage(root)}
                          className="action-secondary flex-1"
                        >
                          {busyId === `stage:${root.id}` ? w.marketingStaging : w.marketingStageRoom}
                        </button>
                      </div>

                      {variants.length > 0 && (
                        <div className="space-y-2 border-t border-gray-100 pt-3">
                          <div className="flex flex-wrap gap-2">
                            {variants.map((variant) => (
                              <button
                                key={variant.id}
                                type="button"
                                onClick={() => {
                                  setCompareGroupId(root.id)
                                  setCompareTargetId(variant.id)
                                  setSliderPercent(50)
                                }}
                                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-100"
                              >
                                <img
                                  src={variant.posterUrl ?? variant.url}
                                  alt=""
                                  className="h-7 w-7 rounded object-cover"
                                />
                                <span>
                                  {variant.variant === 'STAGED' ? w.marketingStaged : w.marketingEnhanced}
                                </span>
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {variants.map((variant) => (
                              <button
                                key={`export-${variant.id}`}
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void handleWatermarkExport(variant)}
                                className="text-link text-xs"
                              >
                                {w.marketingExportWatermark} ({variant.variant === 'STAGED' ? w.marketingStaged : w.marketingEnhanced})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleWatermarkExport(root)}
                          className="text-link text-sm"
                        >
                          {w.marketingExportWatermark}
                        </button>
                        {confirmDeleteId === root.id ? (
                          <div className="flex items-center gap-2">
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
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
