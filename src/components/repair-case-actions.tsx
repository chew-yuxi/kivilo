'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  addRepairNoteAction,
  addRepairVisitAction,
  answerRepairCostSplitAction,
  proposeRepairCostSplitAction,
  updateRepairStatusAction,
  verifyRepairVisitAction,
} from '@/lib/maintenance-actions'

type PendingProposal = {
  id: string
  summary: string
  basis: string
  reason: string
  proposedByName: string
  clauseRef: string | null
}

type RepairCaseActionsProps = {
  caseId: string
  status: string
  currency: string
  minorRepairCap: string | null
  canManage: boolean
  canLogVisit: boolean
  canVerify: boolean
  pendingVisitId: string | null
  responsibility: {
    arrangedBy: 'LANDLORD' | 'TENANT'
    pending: PendingProposal | null
    canPropose: boolean
    canAnswer: boolean
    canWithdraw: boolean
  }
}

const BASIS_OPTIONS = [
  { value: 'MINOR_REPAIR_CLAUSE', label: 'Minor repair clause' },
  { value: 'LANDLORD_OBLIGATION', label: 'Landlord obligation' },
  { value: 'FAIR_WEAR', label: 'Fair wear and tear' },
  { value: 'TENANT_CAUSED', label: 'Tenant caused' },
  { value: 'OTHER', label: 'Other' },
] as const

export function RepairCaseActions({
  caseId,
  status,
  currency,
  minorRepairCap,
  canManage,
  canLogVisit,
  canVerify,
  pendingVisitId,
  responsibility,
}: RepairCaseActionsProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Visit form state
  const [visitMode, setVisitMode] = useState<'none' | 'schedule' | 'complete'>('none')
  const [visitDateTime, setVisitDateTime] = useState('')
  const [visitCost, setVisitCost] = useState('')
  const [visitNotes, setVisitNotes] = useState('')

  // Verification (Not fixed) state
  const [notFixedOpen, setNotFixedOpen] = useState(false)
  const [verifyNote, setVerifyNote] = useState('')

  // Proposal answer (Reject) state
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectNote, setRejectNote] = useState('')

  // Propose cost split form state
  const [proposeOpen, setProposeOpen] = useState(false)
  const [arrangedBy, setArrangedBy] = useState<'LANDLORD' | 'TENANT'>(responsibility.arrangedBy)
  const [payer, setPayer] = useState<'LANDLORD' | 'TENANT' | 'SHARED'>(
    minorRepairCap ? 'SHARED' : 'LANDLORD',
  )
  const [tenantCap, setTenantCap] = useState(minorRepairCap ?? '')
  const [basis, setBasis] = useState<
    'MINOR_REPAIR_CLAUSE' | 'TENANT_CAUSED' | 'FAIR_WEAR' | 'LANDLORD_OBLIGATION' | 'OTHER'
  >(minorRepairCap ? 'MINOR_REPAIR_CLAUSE' : 'LANDLORD_OBLIGATION')
  const [proposalReason, setProposalReason] = useState('')
  const [clauseRef, setClauseRef] = useState('')

  // Close without action form state
  const [closeOpen, setCloseOpen] = useState(false)
  const [closeReason, setCloseReason] = useState('')

  const isClosed = status === 'RESOLVED' || status === 'CLOSED_NO_ACTION'
  const canAcknowledge = canManage && status === 'REPORTED'
  const canVisit = canLogVisit && (status === 'ACKNOWLEDGED' || status === 'SCHEDULED')
  const canConfirmFix = canVerify && status === 'AWAITING_CONFIRMATION' && Boolean(pendingVisitId)
  const canCloseNoAction = canManage && !isClosed
  const canProposeCost = responsibility.canPropose && !isClosed

  const hasAnyAction =
    canAcknowledge ||
    canVisit ||
    canConfirmFix ||
    Boolean(responsibility.pending && (responsibility.canAnswer || responsibility.canWithdraw)) ||
    canProposeCost ||
    canCloseNoAction

  function runAction(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, successText: string, onSuccess?: () => void) {
    setError(null)
    setNotice(null)
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSuccess?.()
      setNotice(successText)
      router.refresh()
    })
  }

  function handleAcknowledge() {
    runAction(
      () => updateRepairStatusAction(caseId, { status: 'ACKNOWLEDGED' }),
      'Repair acknowledged.',
    )
  }

  function handleVisitSubmit(event: React.FormEvent) {
    event.preventDefault()
    const isComplete = visitMode === 'complete'
    let isoDate: string | null = null
    if (visitDateTime) {
      const parsed = new Date(visitDateTime)
      if (Number.isNaN(parsed.getTime())) {
        setError('Enter a valid date and time.')
        return
      }
      isoDate = parsed.toISOString()
    } else if (isComplete) {
      isoDate = new Date().toISOString()
    } else {
      setError('Choose a date and time for the scheduled visit.')
      return
    }

    runAction(
      () =>
        addRepairVisitAction(caseId, {
          scheduledAt: isComplete ? null : isoDate,
          completedAt: isComplete ? isoDate : null,
          cost: visitCost.trim() || null,
          notes: visitNotes.trim() || null,
        }),
      isComplete
        ? 'Repair visit marked completed. Waiting for confirmation.'
        : 'Contractor visit scheduled.',
      () => {
        setVisitMode('none')
        setVisitDateTime('')
        setVisitCost('')
        setVisitNotes('')
      },
    )
  }

  function handleVerify(outcome: 'FIXED' | 'NOT_FIXED') {
    if (!pendingVisitId) return
    runAction(
      () =>
        verifyRepairVisitAction(caseId, pendingVisitId, {
          outcome,
          note: verifyNote.trim() || null,
        }),
      outcome === 'FIXED' ? 'Repair confirmed fixed.' : 'Repair reopened as not fixed.',
      () => {
        setNotFixedOpen(false)
        setVerifyNote('')
      },
    )
  }

  function handleProposalAnswer(decision: 'ACCEPT' | 'REJECT' | 'WITHDRAW') {
    const pending = responsibility.pending
    if (!pending) return
    if (decision === 'REJECT' && !rejectNote.trim()) {
      setError('Enter a reason before declining the cost split.')
      return
    }
    runAction(
      () =>
        answerRepairCostSplitAction(
          caseId,
          pending.id,
          decision === 'WITHDRAW'
            ? { decision: 'WITHDRAW' }
            : decision === 'ACCEPT'
              ? { decision: 'ACCEPT', note: null }
              : { decision: 'REJECT', note: rejectNote.trim() },
        ),
      decision === 'ACCEPT'
        ? 'Cost split accepted.'
        : decision === 'REJECT'
          ? 'Cost split declined.'
          : 'Cost split proposal withdrawn.',
      () => {
        setRejectOpen(false)
        setRejectNote('')
      },
    )
  }

  function handleProposeSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!proposalReason.trim()) {
      setError('Add a short reason for this cost split.')
      return
    }
    if (payer === 'SHARED' && !tenantCap.trim()) {
      setError('Enter the tenant cap amount for a shared split.')
      return
    }
    runAction(
      () =>
        proposeRepairCostSplitAction(caseId, {
          arrangedBy,
          payer,
          tenantCap: payer === 'SHARED' ? tenantCap.trim() : null,
          basis,
          reason: proposalReason.trim(),
          clauseRef: clauseRef.trim() || null,
        }),
      'Cost split proposal sent.',
      () => {
        setProposeOpen(false)
        setProposalReason('')
        setClauseRef('')
      },
    )
  }

  function handleCloseSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!closeReason.trim()) {
      setError('Enter a reason before closing without action.')
      return
    }
    runAction(
      () =>
        updateRepairStatusAction(caseId, {
          status: 'CLOSED_NO_ACTION',
          resolutionReason: closeReason.trim(),
        }),
      'Repair closed without action.',
      () => {
        setCloseOpen(false)
        setCloseReason('')
      },
    )
  }

  if (!hasAnyAction) return null

  return (
    <section
      aria-label="Available repair actions"
      className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4"
    >
      <div>
        <h2 className="text-base font-semibold text-ink">Next actions</h2>
        <p className="mt-0.5 text-sm text-[#52525b]">
          Take the next step on this repair or record a cost split agreement.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      {responsibility.pending && (responsibility.canAnswer || responsibility.canWithdraw) && (
        <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
              Pending cost split proposal
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">{responsibility.pending.summary}</p>
            <p className="mt-1 text-sm text-[#374151]">
              Proposed by {responsibility.pending.proposedByName}: {responsibility.pending.reason}
              {responsibility.pending.clauseRef ? ` (${responsibility.pending.clauseRef})` : ''}
            </p>
          </div>
          {responsibility.canAnswer && (
            <div className="space-y-3">
              <div className="action-group">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleProposalAnswer('ACCEPT')}
                  className="action-primary sm:w-auto"
                >
                  {isPending ? 'Saving...' : 'Accept cost split'}
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setRejectOpen((open) => !open)}
                  className="action-secondary"
                >
                  Decline
                </button>
              </div>
              {rejectOpen && (
                <div className="space-y-2 rounded-xl border border-black/[0.08] bg-white p-3.5">
                  <label htmlFor="reject-cost-note" className="block text-sm font-medium text-ink">
                    Reason for declining
                  </label>
                  <textarea
                    id="reject-cost-note"
                    rows={2}
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Explain what split or clause applies instead."
                    className="field"
                  />
                  <div className="action-group">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleProposalAnswer('REJECT')}
                      className="action-danger-confirm"
                    >
                      Confirm decline
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        setRejectOpen(false)
                        setRejectNote('')
                      }}
                      className="action-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {responsibility.canWithdraw && (
            <div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleProposalAnswer('WITHDRAW')}
                className="action-secondary"
              >
                Withdraw proposal
              </button>
            </div>
          )}
        </div>
      )}

      {canConfirmFix && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 space-y-3">
          <p className="text-sm font-semibold text-ink">
            A repair visit has been marked complete. Confirm whether the issue is fixed.
          </p>
          <div className="action-group">
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleVerify('FIXED')}
              className="action-primary sm:w-auto"
            >
              {isPending ? 'Saving...' : 'Confirm fixed'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setNotFixedOpen((open) => !open)}
              className="action-secondary"
            >
              Not fixed
            </button>
          </div>
          {notFixedOpen && (
            <div className="space-y-2 rounded-xl border border-black/[0.08] bg-white p-3.5">
              <label htmlFor="not-fixed-note" className="block text-sm font-medium text-ink">
                What still needs attention?
              </label>
              <textarea
                id="not-fixed-note"
                rows={2}
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Describe what is still broken or leaking."
                className="field"
              />
              <div className="action-group">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleVerify('NOT_FIXED')}
                  className="action-danger-confirm"
                >
                  Reopen repair
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setNotFixedOpen(false)
                    setVerifyNote('')
                  }}
                  className="action-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="action-group">
        {canAcknowledge && (
          <button
            type="button"
            disabled={isPending}
            onClick={handleAcknowledge}
            className="action-primary sm:w-auto"
          >
            {isPending ? 'Saving...' : 'Acknowledge repair'}
          </button>
        )}
        {canVisit && (
          <>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setVisitMode((m) => (m === 'schedule' ? 'none' : 'schedule'))}
              className={canAcknowledge || canConfirmFix ? 'action-secondary' : 'action-primary sm:w-auto'}
            >
              Schedule visit
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setVisitMode((m) => (m === 'complete' ? 'none' : 'complete'))}
              className="action-secondary"
            >
              Mark visit fixed
            </button>
          </>
        )}
        {canProposeCost && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setProposeOpen((open) => !open)}
            className="action-secondary"
          >
            {responsibility.pending ? 'Revise cost split' : 'Propose cost split'}
          </button>
        )}
        {canCloseNoAction && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setCloseOpen((open) => !open)}
            className="action-danger"
          >
            Close without action
          </button>
        )}
      </div>

      {visitMode !== 'none' && (
        <form
          onSubmit={handleVisitSubmit}
          className="space-y-4 rounded-xl border border-black/[0.08] bg-[#f8f8fa] p-4"
        >
          <h3 className="text-sm font-semibold text-ink">
            {visitMode === 'complete' ? 'Record completed visit' : 'Schedule contractor visit'}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="visit-datetime" className="block text-sm font-medium text-ink">
                {visitMode === 'complete' ? 'Completed date and time' : 'Scheduled date and time'}
              </label>
              <input
                id="visit-datetime"
                type="datetime-local"
                required={visitMode === 'schedule'}
                value={visitDateTime}
                onChange={(e) => setVisitDateTime(e.target.value)}
                className="field mt-1 bg-white tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="visit-cost" className="block text-sm font-medium text-ink">
                Repair cost ({currency}, optional)
              </label>
              <input
                id="visit-cost"
                type="text"
                inputMode="decimal"
                placeholder="150.00"
                value={visitCost}
                onChange={(e) => setVisitCost(e.target.value)}
                className="field mt-1 bg-white tabular-nums"
              />
            </div>
          </div>
          <div>
            <label htmlFor="visit-notes" className="block text-sm font-medium text-ink">
              Visit notes (optional)
            </label>
            <textarea
              id="visit-notes"
              rows={2}
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder="Contractor name, work done, or parts replaced."
              className="field mt-1 bg-white"
            />
          </div>
          <div className="action-group">
            <button type="submit" disabled={isPending} className="action-primary sm:w-auto">
              {isPending
                ? 'Saving...'
                : visitMode === 'complete'
                  ? 'Save completed visit'
                  : 'Save scheduled visit'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setVisitMode('none')}
              className="action-secondary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {proposeOpen && (
        <form
          onSubmit={handleProposeSubmit}
          className="space-y-4 rounded-xl border border-black/[0.08] bg-[#f8f8fa] p-4"
        >
          <h3 className="text-sm font-semibold text-ink">Propose cost split</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cost-arranged-by" className="block text-sm font-medium text-ink">
                Who arranges the repair
              </label>
              <select
                id="cost-arranged-by"
                value={arrangedBy}
                onChange={(e) => setArrangedBy(e.target.value as 'LANDLORD' | 'TENANT')}
                className="field mt-1 bg-white"
              >
                <option value="LANDLORD">Landlord</option>
                <option value="TENANT">Tenant</option>
              </select>
            </div>
            <div>
              <label htmlFor="cost-payer" className="block text-sm font-medium text-ink">
                Who pays
              </label>
              <select
                id="cost-payer"
                value={payer}
                onChange={(e) => setPayer(e.target.value as 'LANDLORD' | 'TENANT' | 'SHARED')}
                className="field mt-1 bg-white"
              >
                <option value="LANDLORD">Landlord pays full cost</option>
                <option value="TENANT">Tenant pays full cost</option>
                <option value="SHARED">Shared up to tenant cap</option>
              </select>
            </div>
          </div>

          {payer === 'SHARED' && (
            <div>
              <label htmlFor="cost-tenant-cap" className="block text-sm font-medium text-ink">
                Tenant cap ({currency})
              </label>
              <input
                id="cost-tenant-cap"
                type="text"
                inputMode="decimal"
                required
                placeholder="150.00"
                value={tenantCap}
                onChange={(e) => setTenantCap(e.target.value)}
                className="field mt-1 bg-white tabular-nums"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cost-basis" className="block text-sm font-medium text-ink">
                Basis
              </label>
              <select
                id="cost-basis"
                value={basis}
                onChange={(e) =>
                  setBasis(
                    e.target.value as
                      | 'MINOR_REPAIR_CLAUSE'
                      | 'TENANT_CAUSED'
                      | 'FAIR_WEAR'
                      | 'LANDLORD_OBLIGATION'
                      | 'OTHER',
                  )
                }
                className="field mt-1 bg-white"
              >
                {BASIS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cost-clause" className="block text-sm font-medium text-ink">
                Tenancy clause reference (optional)
              </label>
              <input
                id="cost-clause"
                type="text"
                placeholder="e.g. Clause 5(c)"
                value={clauseRef}
                onChange={(e) => setClauseRef(e.target.value)}
                className="field mt-1 bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cost-reason" className="block text-sm font-medium text-ink">
              Reason
            </label>
            <textarea
              id="cost-reason"
              rows={2}
              required
              value={proposalReason}
              onChange={(e) => setProposalReason(e.target.value)}
              placeholder="Explain why this split applies to the repair."
              className="field mt-1 bg-white"
            />
          </div>

          <div className="action-group">
            <button type="submit" disabled={isPending} className="action-primary sm:w-auto">
              {isPending ? 'Sending...' : 'Send cost split proposal'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setProposeOpen(false)}
              className="action-secondary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {closeOpen && (
        <form
          onSubmit={handleCloseSubmit}
          className="space-y-3 rounded-xl border border-red-200 bg-red-50/40 p-4"
        >
          <h3 className="text-sm font-semibold text-ink">Close repair without action</h3>
          <div>
            <label htmlFor="close-reason" className="block text-sm font-medium text-ink">
              Reason for closing
            </label>
            <textarea
              id="close-reason"
              rows={2}
              required
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              placeholder="e.g. Issue resolved by building management."
              className="field mt-1 bg-white"
            />
          </div>
          <div className="action-group">
            <button type="submit" disabled={isPending} className="action-danger-confirm">
              {isPending ? 'Closing...' : 'Confirm close'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setCloseOpen(false)
                setCloseReason('')
              }}
              className="action-secondary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

export function RepairNoteForm({ caseId }: { caseId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!body.trim()) {
      setError('Enter a note before posting.')
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await addRepairNoteAction(caseId, body.trim())
      if (!result.ok) {
        setError(result.error)
        return
      }
      setBody('')
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pt-4 border-t border-black/[0.06]">
      <div>
        <label htmlFor="repair-note-input" className="block text-sm font-medium text-ink">
          Add a note
        </label>
        <textarea
          id="repair-note-input"
          rows={2}
          value={body}
          onChange={(e) => {
            setBody(e.target.value)
            if (error) setError(null)
          }}
          placeholder="Record an update, contractor quote, or access timing."
          className="field mt-1.5"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="action-group">
        <button type="submit" disabled={isPending || !body.trim()} className="action-secondary">
          {isPending ? 'Posting...' : 'Post note'}
        </button>
      </div>
    </form>
  )
}

const ALLOWED_EVIDENCE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'video/mp4',
])

export function RepairEvidenceUpload({
  caseId,
  completedVisits,
}: {
  caseId: string
  completedVisits: { id: string; label: string }[]
}) {
  const router = useRouter()
  const idPrefix = useId()
  const purposeId = `${idPrefix}-purpose`
  const fileId = `${idPrefix}-file`
  const visitSelectId = `${idPrefix}-visit`
  const noteId = `${idPrefix}-note`

  const [open, setOpen] = useState(false)
  const [purpose, setPurpose] = useState<'BEFORE' | 'AFTER' | 'RECEIPT'>('RECEIPT')
  const [visitId, setVisitId] = useState(completedVisits[0]?.id ?? '')
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [stage, setStage] = useState<'idle' | 'uploading' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const selectedVisitId =
    visitId && completedVisits.some((v) => v.id === visitId)
      ? visitId
      : (completedVisits[0]?.id ?? '')

  const busy = stage !== 'idle'

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault()
    if (!file) {
      setError('Choose a photo, PDF receipt, or MP4 video to attach.')
      return
    }
    if (!ALLOWED_EVIDENCE_MIMES.has(file.type)) {
      setError('Supported files: JPEG, PNG, WebP, PDF receipt, or MP4 video.')
      return
    }
    if (file.size <= 0 || file.size > 250_000_000) {
      setError('File must be smaller than 250 MB.')
      return
    }
    if (purpose === 'AFTER' && !selectedVisitId) {
      setError('Select the completed visit for this after photo.')
      return
    }

    setError(null)
    setNotice(null)
    setStage('uploading')

    try {
      const clientId = crypto.randomUUID()
      const payloadVisitId = purpose === 'AFTER' ? selectedVisitId : null
      const urlRes = await fetch(`/api/v1/maintenance/${encodeURIComponent(caseId)}/upload-url`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId,
          purpose,
          mimeType: file.type,
          visitId: payloadVisitId,
        }),
      })
      if (!urlRes.ok) {
        const body = (await urlRes.json().catch(() => null)) as { error?: string; message?: string } | null
        throw new Error(body?.message || body?.error || 'Could not prepare upload. Please try again.')
      }
      const uploadMeta = (await urlRes.json()) as {
        storagePath: string
        signedUrl?: string
        alreadyUploaded?: boolean
        alreadyRegistered?: boolean
      }

      if (!uploadMeta.alreadyUploaded) {
        if (!uploadMeta.signedUrl) {
          throw new Error('Could not prepare upload URL. Please try again.')
        }
        const putRes = await fetch(uploadMeta.signedUrl, {
          method: 'PUT',
          headers: { 'content-type': file.type },
          body: file,
        })
        if (!putRes.ok) {
          throw new Error('Upload failed while sending file bytes. Please try again.')
        }
      }

      if (!uploadMeta.alreadyRegistered) {
        setStage('saving')
        const regRes = await fetch(`/api/v1/maintenance/${encodeURIComponent(caseId)}/evidence`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            clientId,
            purpose,
            mimeType: file.type,
            visitId: payloadVisitId,
            storagePath: uploadMeta.storagePath,
            sizeBytes: file.size,
            note: note.trim() || null,
          }),
        })
        if (!regRes.ok) {
          const body = (await regRes.json().catch(() => null)) as { error?: string; message?: string } | null
          throw new Error(body?.message || body?.error || 'Could not save uploaded file. Please try again.')
        }
      }

      setFile(null)
      setNote('')
      setOpen(false)
      setNotice('Photo or receipt attached.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.')
    } finally {
      setStage('idle')
    }
  }

  return (
    <div className="space-y-3 pt-3 border-t border-black/[0.06]">
      {notice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {!open ? (
        <div>
          <button
            type="button"
            onClick={() => {
              setOpen(true)
              setNotice(null)
              setError(null)
            }}
            className="action-secondary"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className="mr-1.5 h-4 w-4 shrink-0"
            >
              <path
                d="M8 10.75V3.25m0 0L4.75 6.5M8 3.25l3.25 3.25M3 12.75h10"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Attach photo or receipt
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleUpload}
          className="space-y-3 rounded-xl border border-black/[0.08] bg-[#f8f8fa] p-4"
        >
          <h3 className="text-sm font-semibold text-ink">Attach photo or receipt</h3>
          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {error}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={purposeId} className="block text-sm font-medium text-ink">
                Attachment type
              </label>
              <select
                id={purposeId}
                value={purpose}
                disabled={busy}
                onChange={(e) => setPurpose(e.target.value as 'BEFORE' | 'AFTER' | 'RECEIPT')}
                className="field mt-1 bg-white"
              >
                <option value="RECEIPT">Contractor receipt or invoice</option>
                <option value="BEFORE">Before photo or video</option>
                {completedVisits.length > 0 && (
                  <option value="AFTER">After repair photo</option>
                )}
              </select>
            </div>
            <div>
              <label htmlFor={fileId} className="block text-sm font-medium text-ink">
                File (JPEG, PNG, WebP, PDF, or MP4)
              </label>
              <input
                id={fileId}
                type="file"
                required
                disabled={busy}
                accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                  if (error) setError(null)
                }}
                className="field mt-1 bg-white text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#f5f5f7] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink"
              />
            </div>
          </div>

          {purpose === 'AFTER' && completedVisits.length > 0 && (
            <div>
              <label htmlFor={visitSelectId} className="block text-sm font-medium text-ink">
                Completed visit
              </label>
              <select
                id={visitSelectId}
                value={selectedVisitId}
                disabled={busy}
                onChange={(e) => setVisitId(e.target.value)}
                className="field mt-1 bg-white"
              >
                {completedVisits.map((visit) => (
                  <option key={visit.id} value={visit.id}>
                    {visit.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor={noteId} className="block text-sm font-medium text-ink">
              Caption or invoice note (optional)
            </label>
            <input
              id={noteId}
              type="text"
              maxLength={1000}
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Aircon servicing receipt S$120"
              className="field mt-1 bg-white"
            />
          </div>

          <div className="action-group">
            <button type="submit" disabled={busy || !file} className="action-primary sm:w-auto">
              {stage === 'uploading'
                ? 'Uploading file...'
                : stage === 'saving'
                  ? 'Saving...'
                  : 'Upload attachment'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false)
                setError(null)
              }}
              className="action-secondary"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
