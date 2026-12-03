'use client'

import { useState } from 'react'

export type AdminSupportCaseDto = {
  id: string
  subject: string
  status: string
  handedOffAt: string | null
  handoffReason: string | null
  urgent: boolean
  source: string
  locale: string | null
  lastCustomerAt: string
  lastReplyAt: string | null
  updatedAt: string
  agent: {
    id: string
    name: string
    email: string | null
    country: string | null
    plan: string
  }
  messages: Array<{
    id: string
    author: string
    body: string
    model: string | null
    createdAt: string
  }>
}

export function AdminSupportDesk({
  initialCases,
  initialWaitingCount,
  initialSelectedId,
}: {
  initialCases: AdminSupportCaseDto[]
  initialWaitingCount: number
  initialSelectedId?: string
}) {
  const [cases, setCases] = useState<AdminSupportCaseDto[]>(initialCases)
  const [waitingCount, setWaitingCount] = useState(initialWaitingCount)
  const [filter, setFilter] = useState<'ALL' | 'NEEDS_REPLY' | 'OPEN' | 'PENDING' | 'RESOLVED'>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId || initialCases[0]?.id || null,
  )
  const [replyBody, setReplyBody] = useState('')
  const [asInternalNote, setAsInternalNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filtered = cases.filter((c) => {
    if (filter === 'NEEDS_REPLY') return (c.status === 'OPEN' || c.status === 'PENDING') && Boolean(c.handedOffAt)
    if (filter === 'ALL') return true
    return c.status === filter
  })

  const active = cases.find((c) => c.id === selectedId) ?? filtered[0] ?? null

  async function sendReply(nextStatus?: 'PENDING' | 'RESOLVED') {
    if (!active || !replyBody.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const kind = asInternalNote ? 'INTERNAL_NOTE' : 'STAFF'
      const res = await fetch(`/api/v1/admin/support/${active.id}/reply`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body: replyBody.trim(),
          kind,
          ...(kind === 'STAFF' && nextStatus ? { nextStatus } : {}),
        }),
      })
      if (!res.ok) throw new Error('Could not save reply')
      const created = (await res.json()) as { id: string; author: string; body: string; createdAt: string }
      setCases((prev) =>
        prev.map((c) => {
          if (c.id !== active.id) return c
          const updatedStatus = kind === 'STAFF' ? (nextStatus ?? 'PENDING') : c.status
          return {
            ...c,
            status: updatedStatus,
            handedOffAt: kind === 'STAFF' ? (c.handedOffAt ?? new Date().toISOString()) : c.handedOffAt,
            messages: [
              ...c.messages,
              { id: created.id, author: created.author, body: created.body, model: null, createdAt: created.createdAt },
            ],
          }
        }),
      )
      if (kind === 'STAFF' && active.status === 'OPEN' && active.handedOffAt) {
        setWaitingCount((n) => Math.max(0, n - 1))
      }
      setReplyBody('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send reply')
    } finally {
      setBusy(false)
    }
  }

  async function changeStatus(status: 'OPEN' | 'PENDING' | 'RESOLVED' | 'CLOSED') {
    if (!active || busy) return
    setBusy(true)
    try {
      const res = await fetch(`/api/v1/admin/support/${active.id}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error('Failed to update status')
      setCases((prev) => prev.map((c) => (c.id === active.id ? { ...c, status } : c)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-4">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'NEEDS_REPLY', 'OPEN', 'PENDING', 'RESOLVED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                filter === tab ? 'bg-ink text-white' : 'bg-[#f5f5f7] text-gray-600 hover:bg-gray-200'
              }`}
            >
              {tab === 'NEEDS_REPLY' ? `Needs reply (${waitingCount})` : tab}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {filtered.length === 0 ? (
            <p className="rounded-xl bg-[#f5f5f7] p-4 text-xs text-gray-500">
              No support cases match this filter.
            </p>
          ) : (
            filtered.map((c) => {
              const selected = active?.id === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-brand-600 bg-[#fde8f1]/40'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-gray-900">{c.agent.name}</span>
                    <span className="shrink-0 rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                      {c.status}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-gray-700">{c.subject}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-gray-500">
                    <span>{c.agent.plan}</span>
                    {c.handoffReason && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">
                        {c.handoffReason}
                      </span>
                    )}
                    {c.urgent && (
                      <span className="rounded bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700">
                        URGENT
                      </span>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-8">
        {active ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{active.subject}</h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  {active.agent.name} ({active.agent.email ?? 'no email'}) · Plan: {active.agent.plan} · Country: {active.agent.country ?? 'SG'} · Source: {active.source}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void changeStatus(s)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      active.status === s ? 'bg-ink text-white' : 'bg-[#f5f5f7] text-gray-600'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
              {active.messages.map((msg) => {
                const isCustomer = msg.author === 'CUSTOMER'
                const isNote = msg.author === 'INTERNAL_NOTE'
                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3.5 text-sm ${
                      isCustomer
                        ? 'bg-gray-100 text-gray-900'
                        : isNote
                          ? 'border border-amber-200 bg-amber-50 text-amber-950'
                          : 'bg-[#fde8f1]/50 text-gray-900'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] text-gray-500">
                      <span className="font-semibold">
                        {msg.author}
                        {msg.model ? ` (${msg.model})` : ''}
                      </span>
                      <span>{new Date(msg.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                  </div>
                )
              })}
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="space-y-3 border-t border-gray-100 pt-4">
              <label className="flex items-center gap-2 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={asInternalNote}
                  onChange={(e) => setAsInternalNote(e.target.checked)}
                />
                Save as internal staff note only (hidden from agent)
              </label>
              <textarea
                rows={3}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={asInternalNote ? 'Internal note...' : 'Reply to agent (triggers push + email)...'}
                className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-brand-600"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !replyBody.trim()}
                  onClick={() => void sendReply('PENDING')}
                  className="action-primary text-xs"
                >
                  {asInternalNote ? 'Save note' : 'Send reply'}
                </button>
                {!asInternalNote && (
                  <button
                    type="button"
                    disabled={busy || !replyBody.trim()}
                    onClick={() => void sendReply('RESOLVED')}
                    className="action-secondary text-xs"
                  >
                    Send &amp; Resolve
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
            Select a support case on the left to inspect history and reply.
          </div>
        )}
      </div>
    </div>
  )
}
