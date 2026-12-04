'use client'

import { useState } from 'react'

type AiHighlights = {
  healthStatus: 'healthy' | 'watch' | 'attention'
  topWins: string[]
  risksAndDropoffs: string[]
  supportThemes: string[]
  recommendedActions: string[]
}

export type DigestRow = {
  id: string
  periodDays: number
  model: string
  summary: string
  highlights: AiHighlights
  createdAt: string
}

function badgeClass(status: string) {
  if (status === 'healthy') return 'bg-emerald-50 text-emerald-800 border-emerald-200'
  if (status === 'attention') return 'bg-rose-50 text-rose-800 border-rose-200'
  return 'bg-amber-50 text-amber-800 border-amber-200'
}

export function AdminAiReviewPanel({
  initialDigests,
  aiConfigured,
}: {
  initialDigests: DigestRow[]
  aiConfigured: boolean
}) {
  const [digests, setDigests] = useState<DigestRow[]>(initialDigests)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function runReview() {
    if (running) return
    setRunning(true)
    setError(null)
    try {
      const res = await fetch('/api/v1/admin/ai-review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ periodDays: 7 }),
      })
      if (!res.ok) throw new Error('Could not generate AI product review.')
      const next = (await res.json()) as DigestRow
      setDigests((prev) => [next, ...prev.slice(0, 6)])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run AI review.')
    } finally {
      setRunning(false)
    }
  }

  const latest = digests[0]

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Frontier AI Product &amp; Ops Review</h2>
            {latest && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${badgeClass(latest.highlights.healthStatus)}`}
              >
                {latest.highlights.healthStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500">
            Strictly anonymized funnel, marketing staging, support handoff, and client error review.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runReview()}
          disabled={running || !aiConfigured}
          className="action-primary text-xs"
        >
          {running ? 'Analysing data...' : 'Run fresh AI review'}
        </button>
      </div>

      {!aiConfigured && (
        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          Configure BASED_AI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY to enable frontier AI reviews.
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}

      {latest ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#f5f5f7] p-4">
            <p className="text-sm font-medium text-gray-900">{latest.summary}</p>
            <p className="mt-1.5 text-[11px] text-gray-500 tabular-nums">
              Model: {latest.model}, generated {new Date(latest.createdAt).toUTCString()}
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-gray-100 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Wins</p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {latest.highlights.topWins.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-gray-100 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                Risks &amp; Drop-offs
              </p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {latest.highlights.risksAndDropoffs.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-gray-100 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">
                Support Themes
              </p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {latest.highlights.supportThemes.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-gray-100 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                Recommended Actions
              </p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {latest.highlights.recommendedActions.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-500">
          No AI digest generated yet. Run one above or let the daily cron generate your morning brief.
        </p>
      )}
    </section>
  )
}
