'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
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

const LOGICAL_WIDTH = 520
const LOGICAL_HEIGHT = 140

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
  const lastPoint = useRef<{ x: number; y: number } | null>(null)
  const midPoint = useRef<{ x: number; y: number } | null>(null)
  const [hasInk, setHasInk] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3)
    const targetWidth = Math.round(LOGICAL_WIDTH * dpr)
    const targetHeight = Math.round(LOGICAL_HEIGHT * dpr)
    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth
      canvas.height = targetHeight
    }
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(canvas.width / LOGICAL_WIDTH, 0, 0, canvas.height / LOGICAL_HEIGHT, 0, 0)
    }
  }, [])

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
    const scaleX = rect.width > 0 ? LOGICAL_WIDTH / rect.width : 1
    const scaleY = rect.height > 0 ? LOGICAL_HEIGHT / rect.height : 1
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    }
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const scaleX = canvas.width / LOGICAL_WIDTH
    const scaleY = canvas.height / LOGICAL_HEIGHT
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
    drawing.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    const pt = position(event)
    lastPoint.current = pt
    midPoint.current = pt
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#111827'
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
    ctx.lineTo(pt.x + 0.01, pt.y)
    ctx.stroke()
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx || !lastPoint.current || !midPoint.current) return
    const pt = position(event)
    const nextMid = {
      x: (lastPoint.current.x + pt.x) / 2,
      y: (lastPoint.current.y + pt.y) / 2,
    }
    ctx.beginPath()
    ctx.moveTo(midPoint.current.x, midPoint.current.y)
    ctx.quadraticCurveTo(lastPoint.current.x, lastPoint.current.y, nextMid.x, nextMid.y)
    ctx.stroke()
    lastPoint.current = pt
    midPoint.current = nextMid
    setHasInk(true)
  }

  function finish() {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx && lastPoint.current && midPoint.current) {
      ctx.beginPath()
      ctx.moveTo(midPoint.current.x, midPoint.current.y)
      ctx.lineTo(lastPoint.current.x, lastPoint.current.y)
      ctx.stroke()
    }
    drawing.current = false
    lastPoint.current = null
    midPoint.current = null
  }

  function clear() {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.restore()
    }
    lastPoint.current = null
    midPoint.current = null
    setHasInk(false)
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-sm font-medium">{label}</p>
      <canvas
        ref={canvasRef}
        width={LOGICAL_WIDTH}
        height={LOGICAL_HEIGHT}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        className="mt-3 aspect-[520/140] w-full touch-none rounded border border-dashed border-gray-300 bg-gray-50"
      />
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-between">
        <button type="button" onClick={clear} className="action-secondary px-4 text-sm">
          {words.clear}
        </button>
        <button
          type="button"
          disabled={!hasInk || pending || blocked}
          onClick={sign}
          className="action-primary sm:w-auto"
        >
          {words.sign}
        </button>
      </div>
      {(error || note) && <p className="mt-2 text-xs text-amber-800">{error ?? note}</p>}
    </div>
  )
}
