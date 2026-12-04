'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export function DeleteCampaignButton({
  propertyId,
  address,
  compact = false,
  redirectToStudio = false,
  onDeleted,
}: {
  propertyId: string
  address: string
  compact?: boolean
  redirectToStudio?: boolean
  onDeleted?: () => void
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmDelete() {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`/api/v1/properties/${propertyId}/marketing`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message ?? 'Could not delete marketing campaign.')
      }
      setConfirming(false)
      if (onDeleted) {
        onDeleted()
      } else if (redirectToStudio) {
        router.push('/studio')
        router.refresh()
      } else {
        router.refresh()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete marketing campaign.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null)
          setConfirming(true)
        }}
        className={
          compact
            ? 'inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50'
            : 'action-danger text-sm sm:w-auto'
        }
      >
        {compact ? 'Delete' : 'Delete campaign'}
      </button>

      {confirming && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`delete-campaign-${propertyId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 id={`delete-campaign-${propertyId}`} className="text-lg font-semibold text-ink">
              Delete marketing campaign?
            </h2>
            <p className="mt-2 text-sm text-[#52525b]">
              This removes all marketing photos, staged copies, and the public listing link and analytics for {address}. Your property, tenancies, and handover reports stay intact.
            </p>
            {error && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="action-secondary sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={confirmDelete}
                className="action-danger-confirm sm:w-auto"
              >
                {busy ? 'Deleting...' : 'Delete campaign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
