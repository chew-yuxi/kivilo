'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { usePwa } from '@/components/locale'
import { ViewTabs } from '@/components/view-tabs'
import type { PropertyFloorPlanView } from '@/lib/floor-plan-schema'
import {
  FLOOR_PLAN_MAX_BYTES,
  FLOOR_PLAN_MIME_TYPES,
} from '@/lib/floor-plan-schema'

type FloorPlanMapProps = {
  propertyId: string
  initialFloorPlans: PropertyFloorPlanView[]
  canEdit: boolean
  compactEmpty?: boolean
  onFloorPlansChange?: (plans: PropertyFloorPlanView[]) => void
}

export function FloorPlanMap({
  propertyId,
  initialFloorPlans,
  canEdit,
  compactEmpty = false,
  onFloorPlansChange,
}: FloorPlanMapProps) {
  const w = usePwa()
  const router = useRouter()
  const [plans, setPlans] = useState<PropertyFloorPlanView[]>(initialFloorPlans)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [levelLabel, setLevelLabel] = useState('')
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activePlan = plans[Math.min(selectedIndex, Math.max(0, plans.length - 1))] ?? null

  async function handleUpload(file: File) {
    setError(null)
    if (!FLOOR_PLAN_MIME_TYPES.includes(file.type as typeof FLOOR_PLAN_MIME_TYPES[number]) || file.size === 0 || file.size > FLOOR_PLAN_MAX_BYTES) {
      setError('Choose a PDF, JPEG, PNG or WebP file up to 15 MB.')
      return
    }
    setUploading(true)
    try {
      const clientId = crypto.randomUUID()
      const label = levelLabel.trim() || (plans.length === 0 ? 'Floor plan' : `Level ${plans.length + 1}`)
      const metadata = {
        clientId,
        label,
        mimeType: file.type,
        byteSize: file.size,
        source: 'UPLOAD' as const,
      }
      const uploadResponse = await fetch(`/api/v1/properties/${propertyId}/floor-plans/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metadata),
      })
      const permission = await uploadResponse.json() as {
        storagePath?: string
        signedUrl?: string
        alreadyUploaded?: boolean
        alreadyRegistered?: boolean
        message?: string
      }
      if (!uploadResponse.ok || !permission.storagePath) {
        throw new Error(permission.message ?? 'Could not start floor plan upload.')
      }
      if (!permission.alreadyRegistered) {
        if (!permission.alreadyUploaded) {
          if (!permission.signedUrl) throw new Error('Could not start floor plan upload.')
          const putResponse = await fetch(permission.signedUrl, {
            method: 'PUT',
            headers: { 'content-type': file.type },
            body: file,
          })
          if (!putResponse.ok) throw new Error('The floor plan upload was interrupted. Try again.')
        }
        const registerResponse = await fetch(`/api/v1/properties/${propertyId}/floor-plans`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(metadata),
        })
        const registered = await registerResponse.json() as { floorPlans?: PropertyFloorPlanView[]; message?: string }
        if (!registerResponse.ok || !registered.floorPlans) {
          throw new Error(registered.message ?? 'Could not save the floor plan.')
        }
        setPlans(registered.floorPlans)
        onFloorPlansChange?.(registered.floorPlans)
        setSelectedIndex(Math.max(0, registered.floorPlans.length - 1))
        setLevelLabel('')
        router.refresh()
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not upload floor plan.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleDelete(plan: PropertyFloorPlanView) {
    setDeleting(true)
    setError(null)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/floor-plans/${plan.id}`, {
        method: 'DELETE',
      })
      const payload = await response.json() as { floorPlans?: PropertyFloorPlanView[]; message?: string }
      if (!response.ok || !payload.floorPlans) {
        throw new Error(payload.message ?? 'Could not delete floor plan.')
      }
      setPlans(payload.floorPlans)
      onFloorPlansChange?.(payload.floorPlans)
      setSelectedIndex(0)
      setConfirmDelete(false)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete floor plan.')
    } finally {
      setDeleting(false)
    }
  }

  if (!activePlan) {
    if (!canEdit) return null
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {compactEmpty ? (
              <p className="text-sm font-medium text-gray-900">{w.floorPlan}</p>
            ) : (
              <p className="text-sm text-gray-600">{w.noFloorPlanYet}</p>
            )}
          </div>
          <button
            type="button"
            disabled={uploading}
            className="action-secondary shrink-0"
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? w.uploading : w.addFloorPlan}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void handleUpload(file)
          }}
        />
        {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      </div>
    )
  }

  const isPdf = activePlan.mimeType === 'application/pdf'
  const aspectRatio = activePlan.width && activePlan.height ? `${activePlan.width} / ${activePlan.height}` : '4 / 3'

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">
            {activePlan.label}
            {activePlan.areaSqm ? `, ${Math.round(activePlan.areaSqm)} sqm` : ''}
          </h3>
          {activePlan.source === 'LIDAR' && (
            <p className="text-xs text-gray-500">LiDAR scan</p>
          )}
        </div>
        {!isPdf && (
          <a
            href={activePlan.url}
            target="_blank"
            rel="noreferrer"
            className="text-link text-xs"
          >
            Open full size
          </a>
        )}
      </div>

      {plans.length > 1 && (
        <ViewTabs label={w.floorPlans}>
          {plans.map((plan, index) => (
            <a
              key={plan.id}
              href={`#floor-plan-${plan.id}`}
              aria-current={index === selectedIndex ? 'true' : undefined}
              onClick={(event) => {
                event.preventDefault()
                setSelectedIndex(index)
                setConfirmDelete(false)
              }}
            >
              {plan.label}
            </a>
          ))}
        </ViewTabs>
      )}

      {isPdf ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-5 text-center">
          <p className="text-sm font-medium text-gray-800">{activePlan.label} (PDF)</p>
          <a
            href={activePlan.url}
            target="_blank"
            rel="noreferrer"
            className="text-link text-sm"
          >
            {w.openPdfFloorPlan}
          </a>
        </div>
      ) : (
        <div
          style={{ aspectRatio }}
          className="relative w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-50"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activePlan.posterUrl ?? activePlan.url}
            alt={activePlan.label}
            className="h-full w-full object-contain select-none"
            draggable={false}
          />
        </div>
      )}

      {canEdit && (
        <div className="space-y-3 border-t border-gray-100 pt-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label htmlFor="floor-plan-level" className="block flex-1 text-xs font-medium text-gray-600">
              {w.levelLabel}
              <input
                id="floor-plan-level"
                type="text"
                value={levelLabel}
                onChange={(event) => setLevelLabel(event.target.value)}
                placeholder={`${w.levelLabel} (e.g. Level 2)`}
                maxLength={80}
                className="field mt-1"
              />
            </label>
            <button
              type="button"
              disabled={uploading}
              className="action-secondary shrink-0"
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? w.uploading : w.addFloorPlan}
            </button>
          </div>
          {confirmDelete ? (
            <div className="action-group">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="action-secondary"
              >
                {w.cancel}
              </button>
              <button
                type="button"
                disabled={deleting}
                className="action-danger-confirm"
                onClick={() => void handleDelete(activePlan)}
              >
                {w.delete} {activePlan.label}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={deleting}
              className="action-danger"
              onClick={() => setConfirmDelete(true)}
            >
              {w.deleteFloorPlan}
            </button>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file) void handleUpload(file)
        }}
      />
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  )
}
