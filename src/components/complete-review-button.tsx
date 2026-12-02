'use client'

import { useState, useTransition } from 'react'
import { changeCheckOutSigning, completeReview, recallOrReopenInspection } from '@/lib/actions'
import { useUploadQueue } from '@/components/upload-queue'
import { listPending } from '@/lib/offline-queue'
import { usePwa } from '@/components/locale'

export function CompleteReviewButton({
  inspectionId,
  roomCount,
  checkOut = false, round = 0, awaiting = false, canRecall = false, canReopen = false,
}: {
  inspectionId: string
  checkOut?: boolean
  round?: number
  awaiting?: boolean
  canRecall?: boolean
  canReopen?: boolean
  roomCount: number
}) {
  const w = usePwa()
  const [pending, startTransition] = useTransition()
  const [queueError, setQueueError] = useState<string | null>(null)
  const { pending: captures, online, flush } = useUploadQueue()
  const unsent = captures.filter((capture) => capture.inspectionId === inspectionId).length

  async function apply(action: 'send' | 'finish' | 'close' | 'recall') {
    try {
      const queued = await listPending()
      // The IndexedDB snapshot loads after hydration. Check the durable store as
      // well so an immediate tap cannot freeze captures still on this phone.
      if (action !== 'recall' && queued.some((capture) => capture.inspectionId === inspectionId)) {
        flush()
        return
      }
      setQueueError(null)
      startTransition(async () => {
        try {
          if (action === 'send') await completeReview(inspectionId, round)
          else if (action === 'recall') await recallOrReopenInspection(inspectionId, round)
          else await changeCheckOutSigning(inspectionId, action, round)
        } catch (error) {
          setQueueError(error instanceof Error ? error.message : String(error))
        }
      })
    } catch (error) {
      setQueueError(w.checkCapturesFailed(error instanceof Error ? error.message : String(error)))
    }
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end rounded-lg border border-gray-200 bg-white px-5 py-4">
      <div className="flex-1 text-sm text-gray-600">
        <p>{unsent > 0
          ? w.capturesStillSaved(unsent)
          : checkOut ? w.optionalCheckOutSignatures : w.allRoomsReviewed(roomCount)}</p>
        {queueError && <p className="mt-1 text-red-700">{queueError}</p>}
      </div>
      {unsent > 0 && online && (
        <button type="button" onClick={flush} className="action-secondary">
          {w.retryUploads}
        </button>
      )}
      {(canRecall || canReopen) && (
        <button type="button" disabled={pending || !online} className="action-secondary" onClick={() => void apply('recall')}>
          {canReopen ? 'Reopen to edit' : w.recallAndEdit}
        </button>
      )}
      {!awaiting && !canReopen && <button type="button" disabled={pending || !online || unsent > 0} onClick={() => void apply('send')} className={checkOut ? 'action-secondary' : 'action-primary'}>{w.sendForSignature}</button>}
      {checkOut && !canReopen && <button type="button" disabled={pending || !online || unsent > 0} onClick={() => void apply(awaiting ? 'close' : 'finish')} className="action-primary">{w.finishCheckOut}</button>}
    </div>
  )
}
