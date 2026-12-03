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
  const [confirming, setConfirming] = useState<'send' | 'finish' | 'close' | 'recall' | null>(null)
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
      setConfirming(null)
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

  const confirmMessage =
    confirming === 'send'
      ? 'Send this report for signatures? Rooms, items and photos cannot be edited once sent.'
      : confirming === 'recall'
        ? canReopen
          ? 'Reopen this check-out to continue editing?'
          : 'Recall this signing request to continue editing? Previous signing and share links will stop working.'
        : confirming === 'close'
          ? 'Finish this check-out with the signatures received so far?'
          : 'Finish this check-out without signatures?'

  const confirmLabel =
    confirming === 'send'
      ? w.sendForSignature
      : confirming === 'recall'
        ? (canReopen ? 'Reopen to edit' : w.recallAndEdit)
        : w.finishCheckOut

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-white px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <div className="flex-1 text-sm text-gray-600">
          <p>{unsent > 0
            ? w.capturesStillSaved(unsent)
            : checkOut ? w.optionalCheckOutSignatures : w.allRoomsReviewed(roomCount)}</p>
          {queueError && <p role="alert" className="mt-1 text-red-700">{queueError}</p>}
        </div>
        {!confirming && (
          <div className="action-group">
            {unsent > 0 && online && (
              <button type="button" onClick={flush} className="action-secondary">
                {w.retryUploads}
              </button>
            )}
            {(canRecall || canReopen) && (
              <button type="button" disabled={pending || !online} className="action-secondary" onClick={() => setConfirming('recall')}>
                {canReopen ? 'Reopen to edit' : w.recallAndEdit}
              </button>
            )}
            {!awaiting && !canReopen && (
              <button type="button" disabled={pending || !online || unsent > 0} onClick={() => setConfirming('send')} className={checkOut ? 'action-secondary' : 'action-primary'}>
                {w.sendForSignature}
              </button>
            )}
            {checkOut && !canReopen && (
              <button type="button" disabled={pending || !online || unsent > 0} onClick={() => setConfirming(awaiting ? 'close' : 'finish')} className="action-primary">
                {w.finishCheckOut}
              </button>
            )}
          </div>
        )}
      </div>
      {confirming && (
        <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-800">{confirmMessage}</p>
          <div className="action-group shrink-0">
            <button type="button" disabled={pending} onClick={() => setConfirming(null)} className="action-secondary">
              {w.cancel}
            </button>
            <button type="button" disabled={pending || !online} onClick={() => void apply(confirming)} className="action-primary">
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
