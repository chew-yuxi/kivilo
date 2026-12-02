'use client'

import { useState, useTransition } from 'react'
import { usePwa } from '@/components/locale'

/// Prints the signed report on the server and opens the file. Goes through the same
/// /api/v1 route as the app, which accepts this browser's session cookie.
export function DownloadPdf({ inspectionId }: { inspectionId: string }) {
  const w = usePwa()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5">
      <h2 className="text-sm font-medium">{w.pdfCopy}</h2>
      <p className="mt-1 text-sm text-gray-500">
        {w.pdfCopyBody}
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(async () => {
          setError(null)
          const response = await fetch(`/api/v1/inspections/${inspectionId}/pdf`, { method: 'POST' })
          if (!response.ok) {
            const body = (await response.json().catch(() => ({}))) as { message?: string; error?: string }
            setError(body.message ?? `${w.pdfFailed} (HTTP ${response.status}${body.error ? ` · ${body.error}` : ''})`)
            return
          }
          const { url } = await response.json() as { url: string }
          window.location.assign(url)
        })}
        className="action-primary mt-4"
      >
        {pending ? w.preparingPdf : w.downloadPdf}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  )
}
