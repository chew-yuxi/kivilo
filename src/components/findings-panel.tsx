'use client'

import { useState, useTransition } from 'react'
import { money } from '@/lib/country'
import { CHANGE_TYPES, VERDICTS } from '@/lib/inspection/schema'
import { createFinding, deleteFinding, updateFinding } from '@/lib/actions'
import { publishAssessment } from '@/lib/assessment-actions'
import type { ChangeType, Country, Verdict } from '@/generated/prisma'
import { usePwa } from '@/components/locale'

export type FindingRow = {
  id: string
  changeType: ChangeType
  verdict: Verdict
  rationale: string
  estimatedCost: string | null
  editedByHuman: boolean
  itemLabel: string | null
  baselineLabel: string | null
  baselineCondition: string | null
  currentCondition: string | null
  maintenanceCaseId: string | null
  maintenanceCaseTitle: string | null
}

const CHANGE_TONE: Record<ChangeType, string> = {
  UNCHANGED: 'bg-gray-100 text-gray-600',
  WEAR: 'bg-amber-50 text-amber-800',
  DAMAGE: 'bg-red-50 text-red-700',
  MISSING: 'bg-red-50 text-red-700',
  IMPROVED: 'bg-emerald-50 text-emerald-700',
}


/// An item either report lists, as the add form offers it.
export type ComparableItem = { id: string; label: string }

/// Writes one finding. The check-out list comes first because most findings are about
/// something still there; the check-in list covers what has gone missing.
function AddFinding({
  inspectionId,
  checkOutItems,
  checkInItems,
}: {
  inspectionId: string
  checkOutItems: ComparableItem[]
  checkInItems: ComparableItem[]
}) {
  const w = usePwa()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const submit = (form: HTMLFormElement) => {
    const data = new FormData(form)
    const [side, id] = String(data.get('item')).split(':')
    const cost = String(data.get('estimatedCost'))
    startTransition(async () => {
      setError(null)
      try {
        await createFinding(inspectionId, {
          itemId: side === 'out' ? id : null,
          baselineItemId: side === 'in' ? id : null,
          changeType: data.get('changeType') as ChangeType,
          verdict: data.get('verdict') as Verdict,
          rationale: String(data.get('rationale')).trim(),
          estimatedCost: cost || null,
        })
        form.reset()
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit(e.currentTarget)
      }}
      className="space-y-3 rounded-lg border border-gray-200 bg-white p-4"
    >
      <h3 className="text-sm font-medium">{w.addAFinding}</h3>
      <select
        name="item"
        required
        defaultValue=""
        aria-label={w.item}
        className="w-full rounded border border-gray-200 px-2 py-2 text-sm focus:border-brand-500 focus:outline-none"
      >
        <option value="" disabled>
          {w.whichItem}
        </option>
        <optgroup label={w.atCheckOut}>
          {checkOutItems.map((item) => (
            <option key={item.id} value={`out:${item.id}`}>
              {item.label}
            </option>
          ))}
        </optgroup>
        <optgroup label={w.atCheckInMissing}>
          {checkInItems.map((item) => (
            <option key={item.id} value={`in:${item.id}`}>
              {item.label}
            </option>
          ))}
        </optgroup>
      </select>
      <div className="flex flex-wrap gap-3">
        <select
          name="changeType"
          defaultValue="DAMAGE"
          aria-label={w.change}
          className="rounded border border-gray-200 px-2 py-1 text-xs font-medium focus:border-brand-500 focus:outline-none"
        >
          {CHANGE_TYPES.map((c) => (
            <option key={c} value={c}>
              {w.changeType(c)}
            </option>
          ))}
        </select>
        <select
          name="verdict"
          defaultValue="UNDECIDED"
          aria-label={w.verdictLabel}
          className="rounded border border-gray-200 px-2 py-1 text-xs font-medium focus:border-brand-500 focus:outline-none"
        >
          {VERDICTS.map((v) => (
            <option key={v} value={v}>
              {w.verdict(v)}
            </option>
          ))}
        </select>
        <input
          name="estimatedCost"
          type="number"
          step="0.01"
          min="0"
          placeholder={w.makeGoodCost}
          className="w-36 rounded border border-gray-200 px-2 py-1 text-xs tabular-nums focus:border-brand-500 focus:outline-none"
        />
      </div>
      <textarea
        name="rationale"
        required
        rows={2}
        placeholder={w.rationaleHint}
        className="w-full rounded border border-gray-200 px-2 py-1.5 text-sm focus:border-brand-500 focus:outline-none"
      />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="action-primary"
      >
        {pending ? w.adding : w.addFinding}
      </button>
    </form>
  )
}

export function FindingsPanel({
  inspectionId,
  findings,
  depositAmount,
  country,
  publishedVersion,
  maintenanceCases,
  checkOutItems,
  checkInItems,
}: {
  inspectionId: string
  findings: FindingRow[]
  depositAmount: string | null
  country: Country
  publishedVersion: number | null
  maintenanceCases: { id: string; title: string; status: string }[]
  checkOutItems: ComparableItem[]
  checkInItems: ComparableItem[]
}) {
  const w = usePwa()
  const [pending, startTransition] = useTransition()
  // With no findings, publishing states that no damage was found. The server refuses
  // that unless it is confirmed, so the agent has to tick it.
  const [noDamage, setNoDamage] = useState(false)
  const [depositInput, setDepositInput] = useState('')
  const [publishError, setPublishError] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const empty = findings.length === 0

  const mutateFinding = (run: () => Promise<unknown>) =>
    startTransition(async () => {
      setEditError(null)
      try {
        await run()
      } catch (error) {
        setEditError(error instanceof Error ? error.message : String(error))
      }
    })

  const liable = findings.filter((f) => f.verdict === 'TENANT_LIABLE')
  const claimTotal = liable.reduce((sum, f) => sum + Number(f.estimatedCost ?? 0), 0)

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between rounded-lg border border-gray-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-medium">{w.depositPosition}</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {findings.length === 0
              ? w.noFindingsYet
              : w.findingsLiable(liable.length, findings.length)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold tabular-nums">{money(claimTotal, country)}</p>
          <p className="text-xs text-gray-500">{depositAmount === null ? w.depositNotRecorded : `of ${money(depositAmount, country)} held`}</p>
        </div>
      </div>

      {editError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {editError}
        </p>
      )}

      {findings.length > 0 && (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 bg-white">
          {findings.map((finding) => (
            <li key={finding.id} className="px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {finding.itemLabel ?? finding.baselineLabel ?? w.unmatchedItem}
                  </p>
                  {finding.baselineCondition && (
                    <p className="mt-0.5 text-xs text-gray-500">
                      {w.conditionCompare(w.condition(finding.baselineCondition), finding.currentCondition && w.condition(finding.currentCondition))}
                    </p>
                  )}
                </div>
                <select
                  defaultValue={finding.changeType}
                  onChange={(e) =>
                    mutateFinding(() =>
                      updateFinding(finding.id, inspectionId, {
                        changeType: e.target.value as ChangeType,
                      }),
                    )
                  }
                  aria-label={w.change}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium focus:outline-none ${CHANGE_TONE[finding.changeType]}`}
                >
                  {CHANGE_TYPES.map((c) => (
                    <option key={c} value={c}>
                      {w.changeType(c)}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                defaultValue={finding.rationale}
                rows={2}
                aria-label={w.rationale}
                onBlur={(e) => {
                  const next = e.target.value.trim()
                  if (next && next !== finding.rationale) {
                    mutateFinding(() => updateFinding(finding.id, inspectionId, { rationale: next }))
                  }
                }}
                className="mt-2 w-full rounded border border-transparent px-1.5 py-1 text-sm text-gray-600 hover:border-gray-200 focus:border-brand-500 focus:outline-none"
              />

              <div className="mt-3 flex flex-wrap items-center gap-3">
                {/* Findings drafted by the old AI comparison still need a person's pass. */}
                {!finding.editedByHuman && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      mutateFinding(() =>
                        updateFinding(finding.id, inspectionId, { verdict: finding.verdict }),
                      )
                    }
                    className="action-secondary px-3 text-xs"
                  >
                    {w.markReviewed}
                  </button>
                )}
                <select
                  defaultValue={finding.verdict}
                  onChange={(e) =>
                    mutateFinding(() =>
                      updateFinding(finding.id, inspectionId, {
                        verdict: e.target.value as Verdict,
                      }),
                    )
                  }
                  className="rounded border border-gray-200 px-2 py-1 text-xs font-medium focus:border-brand-500 focus:outline-none"
                >
                  {VERDICTS.map((v) => (
                    <option key={v} value={v}>
                      {w.verdict(v)}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={finding.estimatedCost ?? ''}
                  placeholder={w.makeGoodCost}
                  onBlur={(e) => {
                    const next = e.target.value.trim() || null
                    if (next === (finding.estimatedCost ?? null)) return
                    mutateFinding(() =>
                      updateFinding(finding.id, inspectionId, { estimatedCost: next }),
                    )
                  }}
                  className="w-36 rounded border border-gray-200 px-2 py-1 text-xs tabular-nums focus:border-brand-500 focus:outline-none"
                />

                <select
                  value={finding.maintenanceCaseId ?? ''}
                  onChange={(e) =>
                    mutateFinding(() =>
                      updateFinding(finding.id, inspectionId, {
                        maintenanceCaseId: e.target.value || null,
                      }),
                    )
                  }
                  className="max-w-64 rounded border border-gray-200 px-2 py-1 text-xs focus:border-brand-500 focus:outline-none"
                  aria-label={w.linkedMaintenance}
                >
                  <option value="">{w.noMaintenanceEvidence}</option>
                  {maintenanceCases.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}, {w.maintenanceStatus(item.status)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mutateFinding(() => deleteFinding(finding.id, inspectionId))}
                  className="action-danger ml-auto px-3 text-xs"
                >
                  {w.remove}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AddFinding
        inspectionId={inspectionId}
        checkOutItems={checkOutItems}
        checkInItems={checkInItems}
      />

      <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm">
        <p className="text-gray-600">
          {w.publishCheck}
        </p>
        {findings.some((finding) => !finding.editedByHuman) && (
          <p className="mt-2 text-amber-800">{w.reviewEachFinding}</p>
        )}
        {publishedVersion && (
          <p className="mt-2 text-xs text-gray-500">{w.publishedVersion(publishedVersion)}</p>
        )}
        {empty && (
          <label className="mt-3 flex items-start gap-2 text-gray-800">
            <input
              type="checkbox"
              checked={noDamage}
              onChange={(event) => setNoDamage(event.target.checked)}
              className="mt-0.5"
            />
            <span>
              {w.noDamageConfirm}
            </span>
          </label>
        )}
        {depositAmount === null && <label className="mt-3 block text-sm">{w.deposit(country === 'MY' ? 'MYR' : 'SGD')}
          <input className="ml-2 rounded border p-2" inputMode="decimal" value={depositInput}
            onChange={event => setDepositInput(event.target.value)} aria-describedby="deposit-help" />
          <span id="deposit-help" className="mt-1 block">{w.enterTheAmountPaidOr0If}</span>
        </label>}
        {publishError && <p role="alert">{publishError}</p>}
        <button
          type="button"
          disabled={
            pending || (depositAmount === null && !/^\d{1,8}(?:\.\d{1,2})?$/.test(depositInput.trim())) || (empty && !noDamage) || findings.some((finding) => !finding.editedByHuman)
          }
          onClick={() => startTransition(async () => {
            setPublishError('')
            try {
              await publishAssessment(inspectionId, { noFindings: empty, confirmedDeposit: depositAmount === null ? depositInput.trim() : undefined })
            } catch (error) {
              setPublishError(error instanceof Error ? error.message : w.couldNotPublishTheAssessment)
            }
          })}
          className="action-primary mt-3"
        >
          {pending ? w.publishing : empty ? w.publishNoDamage : w.publishAssessment}
        </button>
      </div>
    </div>
  )
}
