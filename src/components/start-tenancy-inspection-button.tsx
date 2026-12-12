'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

export function StartTenancyInspectionButton({
  tenancyId,
  kind,
  label,
}: {
  tenancyId: string
  kind: 'CHECK_IN' | 'CHECK_OUT'
  label: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleStart() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`/api/v1/tenancies/${tenancyId}/inspections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      })
      const payload = await response.json().catch(() => ({})) as { id?: string; message?: string }
      if (!response.ok || !payload.id) {
        throw new Error(payload.message ?? 'Could not start report')
      }
      router.push(`/inspections/${payload.id}`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not start report')
      setBusy(false)
    }
  }

  return (
    <div className="flex w-full flex-col sm:w-auto">
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleStart()}
        className="action-secondary w-full sm:w-auto"
      >
        {busy ? 'Opening...' : label}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
