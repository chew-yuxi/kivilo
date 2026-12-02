'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { usePwa } from '@/components/locale'
import {
  FLOOR_PLAN_MAX_BYTES,
  FLOOR_PLAN_MIME_TYPES,
  normalizeRoomKey,
  type PropertyFloorPlanView,
} from '@/lib/floor-plan-schema'
import { roomHref } from '@/lib/routes'
import type { RoomRow } from '@/components/room-capture'

type PinDraft = {
  id: string
  x: number
  y: number
  label: string
  roomKey: string
}

type FloorPlanMapProps = {
  propertyId: string
  initialFloorPlans: PropertyFloorPlanView[]
  canEdit: boolean
  inspectionId?: string
  rooms?: RoomRow[]
  flaggedRoomNames?: string[]
  compactEmpty?: boolean
}

function matchRoom(pin: PinDraft, rooms: RoomRow[]): RoomRow | null {
  const key = pin.roomKey || normalizeRoomKey(pin.label)
  return rooms.find((room) => normalizeRoomKey(room.name) === key) ?? null
}

export function FloorPlanMap({
  propertyId,
  initialFloorPlans,
  canEdit,
  inspectionId,
  rooms = [],
  flaggedRoomNames = [],
  compactEmpty = false,
}: FloorPlanMapProps) {
  const w = usePwa()
  const router = useRouter()
  const [plans, setPlans] = useState<PropertyFloorPlanView[]>(initialFloorPlans)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [editingPins, setEditingPins] = useState(false)
  const [draftPins, setDraftPins] = useState<PinDraft[]>([])
  const [selectedRoomLabel, setSelectedRoomLabel] = useState<string>('')
  const [levelLabel, setLevelLabel] = useState('')
  const [uploading, setUploading] = useState(false)
  const [savingPins, setSavingPins] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activePlan = plans[Math.min(selectedIndex, Math.max(0, plans.length - 1))] ?? null
  const flaggedKeys = useMemo(
    () => new Set(flaggedRoomNames.map((name) => normalizeRoomKey(name))),
    [flaggedRoomNames],
  )

  const roomOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const room of rooms) {
      const key = normalizeRoomKey(room.name)
      if (!seen.has(key)) {
        seen.add(key)
        list.push(room.name)
      }
    }
    if (list.length === 0) {
      for (const fallback of ['Living room', 'Master bedroom', 'Bedroom 2', 'Kitchen', 'Master bathroom', 'Common bathroom', 'Balcony']) {
        list.push(fallback)
      }
    }
    return list
  }, [rooms])

  function startEditPins() {
    if (!activePlan) return
    setDraftPins(activePlan.pins.map((pin) => ({ ...pin })))
    setSelectedRoomLabel(roomOptions[0] ?? '')
    setEditingPins(true)
    setError(null)
  }

  async function savePins() {
    if (!activePlan) return
    setSavingPins(true)
    setError(null)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/floor-plans/${activePlan.id}/pins`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pins: draftPins.map((pin) => ({ x: pin.x, y: pin.y, label: pin.label })),
        }),
      })
      const payload = await response.json() as { floorPlans?: PropertyFloorPlanView[]; message?: string }
      if (!response.ok || !payload.floorPlans) {
        throw new Error(payload.message ?? 'Could not save room pins.')
      }
      setPlans(payload.floorPlans)
      setEditingPins(false)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save room pins.')
    } finally {
      setSavingPins(false)
    }
  }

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
        token?: string
        alreadyUploaded?: boolean
        alreadyRegistered?: boolean
        message?: string
      }
      if (!uploadResponse.ok || !permission.storagePath) {
        throw new Error(permission.message ?? 'Could not start floor plan upload.')
      }
      if (!permission.alreadyRegistered) {
        if (!permission.alreadyUploaded) {
          if (!permission.token) throw new Error('Could not start floor plan upload.')
          const storage = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            { auth: { persistSession: false, autoRefreshToken: false } },
          ).storage.from('captures')
          const uploaded = await storage.uploadToSignedUrl(permission.storagePath, permission.token, file, {
            contentType: file.type,
          })
          if (uploaded.error) throw new Error('The floor plan upload was interrupted. Try again.')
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
      setSelectedIndex(0)
      setEditingPins(false)
      router.refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete floor plan.')
    } finally {
      setDeleting(false)
    }
  }

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!editingPins || !selectedRoomLabel) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = Math.min(0.96, Math.max(0.04, (event.clientX - rect.left) / rect.width))
    const y = Math.min(0.96, Math.max(0.04, (event.clientY - rect.top) / rect.height))
    const roomKey = normalizeRoomKey(selectedRoomLabel)
    setDraftPins((current) => {
      const filtered = current.filter((pin) => pin.roomKey !== roomKey)
      return [...filtered, { id: `draft-${roomKey}`, x, y, label: selectedRoomLabel, roomKey }]
    })
  }

  const displayedPins: PinDraft[] = editingPins ? draftPins : (activePlan?.pins ?? [])

  if (!activePlan) {
    if (!canEdit) return null
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-gray-900">{w.floorPlan}</p>
            {!compactEmpty && <p className="mt-1 text-xs text-gray-500">{w.noFloorPlanYet}</p>}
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
            {activePlan.areaSqm ? ` · ${Math.round(activePlan.areaSqm)} sqm` : ''}
          </h3>
          {activePlan.source === 'LIDAR' && (
            <p className="text-xs text-gray-500">LiDAR scan</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !editingPins && (
            <>
              <button type="button" className="action-secondary" onClick={startEditPins}>
                {w.editPins}
              </button>
              <button
                type="button"
                disabled={uploading}
                className="action-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? w.uploading : w.addFloorPlan}
              </button>
            </>
          )}
          {editingPins && (
            <>
              <button type="button" className="action-secondary" onClick={() => setEditingPins(false)}>
                {w.cancel}
              </button>
              <button type="button" disabled={savingPins} className="action-primary" onClick={() => void savePins()}>
                {savingPins ? w.saving : w.savePins}
              </button>
            </>
          )}
        </div>
      </div>

      {plans.length > 1 && (
        <div role="tablist" aria-label={w.floorPlans} className="flex gap-4 overflow-x-auto border-b border-gray-200">
          {plans.map((plan, index) => {
            const active = index === selectedIndex
            return (
              <button
                key={plan.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => { setSelectedIndex(index); setEditingPins(false) }}
                className={`relative min-h-11 shrink-0 pb-2 text-sm ${active ? 'font-semibold text-gray-900' : 'text-gray-500 hover:text-gray-800'}`}
              >
                {plan.label}
                {active && <span className="absolute bottom-0 left-1/2 h-[3px] w-[18px] -translate-x-1/2 rounded-t bg-gray-900" />}
              </button>
            )
          })}
        </div>
      )}

      {editingPins && (
        <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <p className="text-xs text-gray-600">
            {selectedRoomLabel ? w.tapToPlacePin(selectedRoomLabel) : w.selectRoomToPin}
          </p>
          <div className="flex flex-wrap gap-2">
            {roomOptions.map((roomName) => {
              const roomKey = normalizeRoomKey(roomName)
              const selected = selectedRoomLabel === roomName
              const placed = draftPins.some((pin) => pin.roomKey === roomKey)
              return (
                <button
                  key={roomName}
                  type="button"
                  onClick={() => setSelectedRoomLabel(roomName)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    selected
                      ? 'border-gray-900 bg-gray-200 text-gray-900'
                      : 'border-gray-300 bg-white text-gray-700'
                  }`}
                >
                  {placed ? '✓ ' : ''}{roomName}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div
        onClick={handleCanvasClick}
        style={{ aspectRatio }}
        className={`relative w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-50 ${editingPins ? 'cursor-crosshair' : ''}`}
      >
        {isPdf ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm font-medium text-gray-800">{activePlan.label} (PDF)</p>
            <a
              href={activePlan.url}
              target="_blank"
              rel="noreferrer"
              className="text-link text-sm"
              onClick={(event) => event.stopPropagation()}
            >
              {w.openPdfFloorPlan}
            </a>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={activePlan.posterUrl ?? activePlan.url}
            alt={activePlan.label}
            className="h-full w-full object-contain select-none"
            draggable={false}
          />
        )}

        {displayedPins.map((pin) => {
          const room = matchRoom(pin, rooms)
          const flagged = room ? flaggedKeys.has(normalizeRoomKey(room.name)) : flaggedKeys.has(pin.roomKey)
          const status = room?.status ?? 'PENDING'
          const pinTone = flagged
            ? 'border-red-700 bg-red-50 text-red-900'
            : status === 'REVIEWED'
              ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
              : status === 'CAPTURING' || status === 'REVIEW'
                ? 'border-amber-700 bg-amber-50 text-amber-900'
                : 'border-gray-400 bg-white text-gray-800'
          const badge = flagged
            ? '!'
            : status === 'REVIEWED'
              ? '✓'
              : room && room.photos > 0
                ? String(room.photos)
                : ''
          const content = (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold shadow-sm ${pinTone}`}>
              <span>{pin.label}</span>
              {badge && <span className="rounded-full bg-white/80 px-1.5 text-[11px]">{badge}</span>}
            </span>
          )
          const style = {
            left: `${pin.x * 100}%`,
            top: `${pin.y * 100}%`,
          }
          if (editingPins) {
            return (
              <button
                key={pin.id}
                type="button"
                style={style}
                onClick={(event) => {
                  event.stopPropagation()
                  setDraftPins((current) => current.filter((item) => item.id !== pin.id))
                }}
                title={`Remove ${pin.label}`}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                {content}
              </button>
            )
          }
          if (inspectionId && room) {
            return (
              <Link
                key={pin.id}
                href={roomHref(inspectionId, room)}
                style={style}
                className="absolute -translate-x-1/2 -translate-y-1/2 transition-transform hover:scale-105"
              >
                {content}
              </Link>
            )
          }
          return (
            <div key={pin.id} style={style} className="absolute -translate-x-1/2 -translate-y-1/2">
              {content}
            </div>
          )
        })}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={levelLabel}
              onChange={(event) => setLevelLabel(event.target.value)}
              placeholder={`${w.levelLabel} (e.g. Level 2)`}
              maxLength={80}
              className="min-h-10 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={deleting}
            className="action-danger"
            onClick={() => void handleDelete(activePlan)}
          >
            {w.deleteFloorPlan}
          </button>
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
