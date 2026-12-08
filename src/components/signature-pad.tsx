'use client'

import { useRef, useState, useTransition } from 'react'
import { signInspection } from '@/lib/actions'
import { useUploadQueue } from '@/components/upload-queue'
import { listPending } from '@/lib/offline-queue'
import { formatDate, messages, type Locale } from '@/lib/i18n'
import { useLocale } from '@/components/locale'

/// A party signing on the agent's phone, at the handover.
export function SignaturePad({
  inspectionId,
  stakeholderId,
  stakeholderName,
  role,
  signedAt,
  round = 0,
}: {
  inspectionId: string
  stakeholderId: string
  stakeholderName: string
  role: string
  round?: number
  signedAt: Date | null
}) {
  const contextLocale = useLocale()
  const w = messages(contextLocale).pwa
  const { pending: captures, flush } = useUploadQueue()
  const unsent = captures.filter((capture) => capture.inspectionId === inspectionId).length

  if (signedAt) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
        <p className="text-sm font-medium text-emerald-900">
          {stakeholderName} <span className="font-normal text-emerald-700">({role})</span>
        </p>
        <p className="mt-0.5 text-xs text-emerald-700">
          {w.signedOn(formatDate(messages(contextLocale), signedAt, { dateStyle: 'medium', timeStyle: 'short' }))}
        </p>
      </div>
    )
  }

  return (
    <SignatureCanvas
      label={
        <>
          {stakeholderName} <span className="font-normal text-gray-500">({role})</span>
        </>
      }
      blocked={unsent > 0}
      note={unsent > 0 ? w.mustUploadBeforeSigning(unsent) : null}
      onSign={async (imageData) => {
        // A queued photograph may have been taken before Send but still be on this
        // phone. Countersigning now would make the server refuse those bytes forever.
        if ((await listPending()).some((capture) => capture.inspectionId === inspectionId)) {
          flush()
          throw new Error(w.uploadBeforeSigning)
        }
        await signInspection(inspectionId, stakeholderId, imageData, round)
      }}
    />
  )
}

/// The drawing surface, shared by the agent's phone and the signing page a landlord or
/// tenant opens from their email. It only draws and hands over a PNG; who may sign, and
/// as whom, is decided by the action `onSign` calls.
export function SignatureCanvas({
  label,
  blocked = false,
  note = null,
  onSign,
  locale,
}: {
  label: React.ReactNode
  blocked?: boolean
  note?: string | null
  onSign: (imageData: string) => Promise<void>
  locale?: Locale
}) {
  const contextLocale = useLocale()
  const words = messages(locale ?? contextLocale).web.signature
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [hasInk, setHasInk] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function sign() {
    const imageData = canvasRef.current?.toDataURL('image/png')
    if (!imageData) return
    setError(null)
    startTransition(async () => {
      try {
        await onSign(imageData)
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure))
      }
    })
  }

  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget
    const rect = canvas.getBoundingClientRect()
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    }
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    drawing.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    const { x, y } = position(event)
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#111827'
    ctx.beginPath()
    ctx.moveTo(x, y)
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const { x, y } = position(event)
    ctx.lineTo(x, y)
    ctx.stroke()
    setHasInk(true)
  }

  function clear() {
    const canvas = canvasRef.current
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    setHasInk(false)
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-sm font-medium">{label}</p>
      <canvas
        ref={canvasRef}
        width={520}
        height={140}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
        onLostPointerCapture={() => (drawing.current = false)}
        className="mt-3 w-full touch-none rounded border border-dashed border-gray-300 bg-gray-50"
      />
      <div className="mt-3 flex items-center justify-between">
        <button type="button" onClick={clear} className="action-secondary px-3 text-xs">
          {words.clear}
        </button>
        <button
          type="button"
          disabled={!hasInk || pending || blocked}
          onClick={sign}
          className="action-primary w-auto"
        >
          {words.sign}
        </button>
      </div>
      {(error || note) && <p className="mt-2 text-xs text-amber-800">{error ?? note}</p>}
    </div>
  )
}
