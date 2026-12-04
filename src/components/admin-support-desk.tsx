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

type DeskFilter = 'NEEDS_REPLY' | 'OPEN' | 'PENDING' | 'RESOLVED' | 'ALL'

function formatSgtTimestamp(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
  return `${formatted} SGT`
}

function formatWaitAge(iso: string, nowMs: number): { label: string; hours: number } {
  const diffMs = Math.max(0, nowMs - new Date(iso).getTime())
  const mins = Math.floor(diffMs / 60_000)
  const hours = Math.floor(diffMs / 3_600_000)
  if (mins < 1) return { label: 'now', hours: 0 }
  if (mins < 60) return { label: `${mins}m`, hours: 0 }
  if (hours < 24) return { label: `${hours}h`, hours }
  const days = Math.floor(hours / 24)
  return { label: `${days}d`, hours }
}

function authorDisplay(author: string, model: string | null): string {
  if (author === 'CUSTOMER') return 'Agent'
  if (author === 'ASSISTANT') return model ? `Kivilo AI (${model})` : 'Kivilo AI'
  if (author === 'INTERNAL_NOTE') return 'Internal note'
  if (author === 'STAFF') return 'Staff'
  return author
}

export function AdminSupportDesk({
  initialCases,
  initialWaitingCount,
  initialSelectedId,
  initialNowIso,
}: {
  initialCases: AdminSupportCaseDto[]
  initialWaitingCount: number
  initialSelectedId?: string
  initialNowIso?: string
}) {
  const [cases, setCases] = useState<AdminSupportCaseDto[]>(initialCases)
  const [nowMs, setNowMs] = useState<number>(() =>
    initialNowIso ? new Date(initialNowIso).getTime() : Date.now(),
  )
  const [filter, setFilter] = useState<DeskFilter>(() => {
    if (initialSelectedId) return 'ALL'
    return initialWaitingCount > 0 ? 'NEEDS_REPLY' : 'ALL'
  })
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId || initialCases[0]?.id || null,
  )
  const [replyBody, setReplyBody] = useState('')
  const [asInternalNote, setAsInternalNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(
    initialNowIso ?? initialCases[0]?.updatedAt ?? new Date().toISOString(),
  )
  const [error, setError] = useState<string | null>(null)

  const counts = {
    NEEDS_REPLY: cases.filter(
      (c) => (c.status === 'OPEN' || c.status === 'PENDING') && Boolean(c.handedOffAt),
    ).length,
    OPEN: cases.filter((c) => c.status === 'OPEN').length,
    PENDING: cases.filter((c) => c.status === 'PENDING').length,
    RESOLVED: cases.filter((c) => c.status === 'RESOLVED').length,
    ALL: cases.length,
  }

  const normalizedQuery = query.trim().toLowerCase()
  const filtered = cases.filter((c) => {
    const matchesFilter =
      filter === 'NEEDS_REPLY'
        ? (c.status === 'OPEN' || c.status === 'PENDING') && Boolean(c.handedOffAt)
        : filter === 'ALL'
          ? true
          : c.status === filter
    if (!matchesFilter) return false
    if (!normalizedQuery) return true
    return (
      c.id.toLowerCase().includes(normalizedQuery) ||
      c.subject.toLowerCase().includes(normalizedQuery) ||
      c.agent.name.toLowerCase().includes(normalizedQuery) ||
      (c.agent.email ?? '').toLowerCase().includes(normalizedQuery) ||
      (c.handoffReason ?? '').toLowerCase().includes(normalizedQuery)
    )
  })

  const active =
    filtered.find((c) => c.id === selectedId) ??
    cases.find((c) => c.id === selectedId) ??
    filtered[0] ??
    null

  async function refreshCases() {
    if (refreshing) return
    setRefreshing(true)
    setError(null)
    try {
      const res = await fetch('/api/v1/admin/support', { cache: 'no-store' })
      if (!res.ok) throw new Error('Could not refresh inbox.')
      const next = (await res.json()) as {
        cases: AdminSupportCaseDto[]
      }
      setCases(next.cases)
      const now = new Date()
      setNowMs(now.getTime())
      setLastSyncedAt(now.toISOString())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh failed.')
    } finally {
      setRefreshing(false)
    }
  }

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
      const created = (await res.json()) as {
        id: string
        author: string
        body: string
        createdAt: string
      }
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
              {
                id: created.id,
                author: created.author,
                body: created.body,
                model: null,
                createdAt: created.createdAt,
              },
            ],
          }
        }),
      )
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
    setError(null)
    try {
      const res = await fetch(`/api/v1/admin/support/${active.id}/status`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error('Failed to update status')
      setCases((prev) => prev.map((c) => (c.id === active.id ? { ...c, status } : c)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update status')
    } finally {
      setBusy(false)
    }
  }

  async function copyCaseId(id: string) {
    try {
      await navigator.clipboard.writeText(id)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000)
    } catch {
      // Clipboard API unavailable in non-secure contexts.
    }
  }

  const filterTabs: ReadonlyArray<{ key: DeskFilter; label: string; count: number }> = [
    {
      key: 'NEEDS_REPLY',
      label: 'Needs reply',
      count: counts.NEEDS_REPLY,
    },
    { key: 'OPEN', label: 'Open', count: counts.OPEN },
    { key: 'PENDING', label: 'Pending', count: counts.PENDING },
    { key: 'RESOLVED', label: 'Resolved', count: counts.RESOLVED },
    { key: 'ALL', label: 'All', count: counts.ALL },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {filterTabs.map((tab) => {
            const selected = filter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold transition ${
                  selected
                    ? 'bg-ink text-white'
                    : 'bg-[#f5f5f7] text-gray-700 hover:bg-gray-200'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                    selected ? 'text-white/75' : 'text-gray-500'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agent or case ID"
            aria-label="Search support cases"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-[#f5f5f7] px-3.5 text-sm text-ink outline-none focus:border-ink sm:w-56 sm:flex-none"
          />
          <button
            type="button"
            onClick={() => void refreshCases()}
            disabled={refreshing}
            className="min-h-11 shrink-0 rounded-full border border-gray-200 bg-white px-4 text-xs font-semibold text-ink transition hover:bg-[#f5f5f7] disabled:opacity-60"
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <div className="flex items-center justify-between px-1 text-[11px] text-gray-500 tabular-nums">
            <span>
              {filtered.length} {filtered.length === 1 ? 'case' : 'cases'} shown
            </span>
            <span className="font-mono">Synced {formatSgtTimestamp(lastSyncedAt)}</span>
          </div>
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-[#f5f5f7] p-5 text-xs text-gray-600 space-y-2">
              <p className="font-semibold text-gray-900">No cases match this view</p>
              <p>Try switching to All cases or clearing your search query.</p>
            </div>
          ) : (
            filtered.map((c) => {
              const selected = active?.id === c.id
              const wait = formatWaitAge(c.handedOffAt ?? c.lastCustomerAt, nowMs)
              const isWaiting = c.status === 'OPEN' && Boolean(c.handedOffAt)
              const waitClass =
                isWaiting && wait.hours >= 24
                  ? 'bg-rose-50 text-rose-700'
                  : isWaiting && wait.hours >= 4
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-[#f5f5f7] text-gray-600'
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-brand-600 bg-brand-50/40'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-gray-900">
                      {c.agent.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${waitClass}`}
                      >
                        {wait.label}
                      </span>
                      <span className="rounded-full bg-[#f5f5f7] px-2 py-0.5 text-[10px] font-semibold text-gray-700">
                        {c.status}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-gray-700">{c.subject}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-gray-600">
                    <span className="rounded bg-[#f5f5f7] px-1.5 py-0.5 font-medium">
                      {c.agent.plan}
                    </span>
                    <span className="rounded bg-[#f5f5f7] px-1.5 py-0.5 font-medium">
                      {c.handedOffAt ? 'Staff queue' : 'AI handled'}
                    </span>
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

        <div className="lg:col-span-8">
          {active ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
              <div className="space-y-3 border-b border-gray-100 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h2 className="text-lg font-semibold text-gray-900">{active.subject}</h2>
                    <p className="text-xs text-gray-600">
                      {active.agent.name}
                      {active.agent.email ? ` (${active.agent.email})` : ' (No email on file)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyCaseId(active.id)}
                    className="min-h-11 shrink-0 rounded-xl border border-gray-200 bg-[#f5f5f7] px-3 font-mono text-[11px] font-medium text-gray-700 hover:bg-gray-200"
                    title={active.id}
                  >
                    {copiedId === active.id
                      ? 'Copied ID'
                      : `Case ${active.id.slice(0, 8)}`}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-600">
                    <span className="rounded-lg bg-[#f5f5f7] px-2.5 py-1 font-medium">
                      Plan: {active.agent.plan}
                    </span>
                    <span className="rounded-lg bg-[#f5f5f7] px-2.5 py-1 font-medium">
                      Country: {active.agent.country ?? 'SG'}
                    </span>
                    <span className="rounded-lg bg-[#f5f5f7] px-2.5 py-1 font-medium">
                      Source: {active.source}
                    </span>
                    {active.handoffReason && (
                      <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                        Reason: {active.handoffReason}
                      </span>
                    )}
                  </div>

                  <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[#f5f5f7] p-1">
                    {(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void changeStatus(s)}
                        className={`min-h-11 rounded-lg px-3 text-[11px] font-semibold transition ${
                          active.status === s
                            ? 'bg-ink text-white'
                            : 'text-gray-600 hover:text-ink'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                {active.messages.map((msg) => {
                  const isCustomer = msg.author === 'CUSTOMER'
                  const isNote = msg.author === 'INTERNAL_NOTE'
                  const isStaff = msg.author === 'STAFF'
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-2xl p-3.5 text-sm ${
                        isCustomer
                          ? 'bg-[#f5f5f7] text-gray-900'
                          : isNote
                            ? 'border border-amber-200 bg-amber-50 text-amber-950'
                            : isStaff
                              ? 'border border-emerald-200 bg-emerald-50/70 text-gray-900'
                              : 'bg-brand-50/60 text-gray-900'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-gray-600">
                        <span className="font-semibold text-gray-900">
                          {authorDisplay(msg.author, msg.model)}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatSgtTimestamp(msg.createdAt)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                    </div>
                  )
                })}
              </div>

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}

              <div className="space-y-3 border-t border-gray-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Reply mode"
                    className="inline-flex rounded-xl bg-[#f5f5f7] p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setAsInternalNote(false)}
                      className={`min-h-11 rounded-lg px-3.5 text-xs font-semibold transition ${
                        !asInternalNote ? 'bg-white text-ink shadow-xs' : 'text-gray-600'
                      }`}
                    >
                      Staff reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setAsInternalNote(true)}
                      className={`min-h-11 rounded-lg px-3.5 text-xs font-semibold transition ${
                        asInternalNote ? 'bg-white text-ink shadow-xs' : 'text-gray-600'
                      }`}
                    >
                      Internal note
                    </button>
                  </div>
                  <span className="text-[11px] text-gray-500">
                    {asInternalNote
                      ? 'Visible only to staff'
                      : 'Sends in-app, push, and email (Cmd+Enter)'}
                  </span>
                </div>

                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault()
                      void sendReply('PENDING')
                    }
                  }}
                  placeholder={
                    asInternalNote
                      ? 'Write a staff-only note on this case...'
                      : 'Write a reply to the agent...'
                  }
                  className="field min-h-[96px] text-sm"
                />

                <div className="action-group">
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
    </div>
  )
}
