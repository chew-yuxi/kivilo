'use client'

import { useState } from 'react'
import type { TelegramBotHealth } from '@/lib/telegram-bot-admin'

type BotCommandDoc = {
  command: string
  description: string
}

type ActionKey = 'refresh' | 'test_ping' | 'sync_webhook' | 'run_sla' | 'push_inbox' | 'send_brief'

type ActionReceipt = {
  id: string
  action: string
  ok: boolean
  summary: string
  timestamp: string
}

const SWIPE_SHORTCUTS: ReadonlyArray<{ trigger: string; outcome: string }> = [
  {
    trigger: 'Swipe-reply with plain text',
    outcome: 'Sends a STAFF reply to the agent (in-app, push, and email) and moves case to PENDING',
  },
  {
    trigger: 'Swipe-reply starting with /note',
    outcome: 'Saves an internal staff note on that case without notifying the agent',
  },
  {
    trigger: 'Swipe-reply with /resolve [msg]',
    outcome: 'Marks case RESOLVED immediately (and sends closing reply if text is included)',
  },
  {
    trigger: 'Tap View thread / Mark resolved',
    outcome: 'Inspects latest 8 messages or closes the case directly inside the chat thread',
  },
]

function formatSgtClock(iso: string, includeSeconds = false): string {
  const formatted = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  }).format(new Date(iso))
  return `${formatted} SGT`
}

function statusPillClasses(status: TelegramBotHealth['status']): string {
  if (status === 'healthy') {
    return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
  }
  if (status === 'degraded') {
    return 'border-amber-400/30 bg-amber-400/15 text-amber-200'
  }
  return 'border-rose-400/30 bg-rose-500/15 text-rose-200'
}

function statusText(status: TelegramBotHealth['status']): string {
  if (status === 'healthy') return 'Connected'
  if (status === 'degraded') return 'Needs sync'
  return 'Not configured'
}

export function AdminTelegramPanel({
  initialHealth,
  commands,
}: {
  initialHealth: TelegramBotHealth
  commands: readonly BotCommandDoc[]
}) {
  const [health, setHealth] = useState<TelegramBotHealth>(initialHealth)
  const [busy, setBusy] = useState<ActionKey | null>(null)
  const [receipts, setReceipts] = useState<ActionReceipt[]>([])
  const [error, setError] = useState<string | null>(null)

  async function refreshHealth() {
    if (busy) return
    setBusy('refresh')
    setError(null)
    try {
      const res = await fetch('/api/v1/admin/telegram', { cache: 'no-store' })
      if (!res.ok) throw new Error('Could not read bot health status.')
      const next = (await res.json()) as TelegramBotHealth
      setHealth(next)
      setReceipts((prev) => [
        {
          id: `${Date.now()}`,
          action: 'Refresh status',
          ok: next.status === 'healthy',
          summary: `Status: ${statusText(next.status)}, commands ${next.commandsCount}/9, pending ${next.pendingUpdateCount}.`,
          timestamp: formatSgtClock(next.checkedAt, true),
        },
        ...prev.slice(0, 5),
      ])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh failed.')
    } finally {
      setBusy(null)
    }
  }

  async function runAction(
    action: Exclude<ActionKey, 'refresh'>,
    label: string,
  ) {
    if (busy) return
    setBusy(action)
    setError(null)
    try {
      const res = await fetch('/api/v1/admin/telegram', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!res.ok) throw new Error(`${label} failed (${res.status}).`)
      const data = (await res.json()) as {
        ok: boolean
        summary: string
        health: TelegramBotHealth
      }
      setHealth(data.health)
      setReceipts((prev) => [
        {
          id: `${Date.now()}`,
          action: label,
          ok: data.ok,
          summary: data.summary,
          timestamp: formatSgtClock(new Date().toISOString(), true),
        },
        ...prev.slice(0, 5),
      ])
    } catch (e) {
      setError(e instanceof Error ? e.message : `${label} failed.`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/10 bg-[#111114] p-5 text-white space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Live Telegram Operations Console
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-mono text-lg font-semibold text-white">
                @{health.botUsername ?? 'kivilo_bot'}
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPillClasses(health.status)}`}
              >
                {statusText(health.status)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs text-zinc-400 tabular-nums">
              <span>Chat {health.chatId ?? 'Unset'}</span>
              <span>Checked {formatSgtClock(health.checkedAt)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshHealth()}
            disabled={busy !== null}
            className="min-h-11 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-60"
          >
            {busy === 'refresh' ? 'Checking...' : 'Refresh status'}
          </button>
        </div>

        {(health.lastErrorMessage || !health.webhookMatches || !health.commandsSynced) && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-xs text-amber-100">
            <p className="font-semibold">
              {!health.configured
                ? 'Telegram support env vars are not configured on this environment.'
                : health.lastErrorMessage
                  ? `Telegram reported a delivery error: ${health.lastErrorMessage}`
                  : 'Webhook URL or command menu is out of sync with this deployment.'}
            </p>
            {health.configured && (
              <p className="mt-1 text-amber-200/90">
                Tap Sync webhook &amp; commands below, or wait for the hourly :37 self-heal watchdog.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-[#18181D] p-3.5">
            <p className="font-mono text-xl font-semibold text-white tabular-nums">
              {health.pendingUpdateCount}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">Pending updates</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#18181D] p-3.5">
            <p className="font-mono text-xl font-semibold text-white tabular-nums">
              {health.commandsCount} / {commands.length}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">Commands synced</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#18181D] p-3.5">
            <p className="text-xl font-semibold text-white">
              {health.aiLogEnabled ? 'On' : 'Paused'}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">Silent AI audit log</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#18181D] p-3.5">
            <p className="font-mono text-xl font-semibold text-white tabular-nums">4h / 24h</p>
            <p className="mt-1 text-[11px] text-zinc-400">SLA reminder tiers</p>
          </div>
        </div>

        <dl className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/30 px-4 text-xs">
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-zinc-400">Webhook endpoint</dt>
            <dd className="break-all font-mono text-zinc-100">
              {health.actualWebhookUrl ?? health.expectedWebhookUrl}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-zinc-400">Secret header &amp; user lock</dt>
            <dd className="font-mono text-zinc-100 tabular-nums">
              {health.webhookSecretSet ? 'Verified' : 'Missing secret'},{' '}
              {health.allowedUserIdsCount > 0
                ? `${health.allowedUserIdsCount} allowed ${health.allowedUserIdsCount === 1 ? 'user' : 'users'}`
                : 'Chat allowlist only'}
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-zinc-400">Keep-alive watchdog</dt>
            <dd className="font-mono text-zinc-100">{health.cronSchedule} (auto-repairs drift)</dd>
          </div>
          <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-zinc-400">Daily AI brief &amp; Telegram IP</dt>
            <dd className="font-mono text-zinc-100">
              {health.dailyBriefSchedule}, IP {health.ipAddress ?? 'pending'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-gray-900">Bot management actions</h3>
          <p className="mt-1 text-xs text-gray-500">
            Verify live delivery, repair webhook routes, run an immediate SLA sweep, or push summaries to Telegram.
          </p>
        </div>

        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="action-group">
          <button
            type="button"
            onClick={() => void runAction('test_ping', 'Send test ping')}
            disabled={busy !== null || !health.configured}
            className="action-primary text-xs"
          >
            {busy === 'test_ping' ? 'Sending ping...' : 'Send test ping'}
          </button>
          <button
            type="button"
            onClick={() => void runAction('sync_webhook', 'Sync webhook & commands')}
            disabled={busy !== null || !health.configured}
            className="action-secondary text-xs"
          >
            {busy === 'sync_webhook' ? 'Syncing...' : 'Sync webhook & commands'}
          </button>
          <button
            type="button"
            onClick={() => void runAction('run_sla', 'Run SLA check')}
            disabled={busy !== null || !health.configured}
            className="min-h-[50px] rounded-full border border-gray-200 bg-[#f5f5f7] px-5 py-3 text-xs font-semibold text-ink transition hover:bg-gray-200 disabled:opacity-60"
          >
            {busy === 'run_sla' ? 'Checking SLA...' : 'Run SLA check now'}
          </button>
          <button
            type="button"
            onClick={() => void runAction('push_inbox', 'Push inbox')}
            disabled={busy !== null || !health.configured}
            className="min-h-[50px] rounded-full border border-gray-200 bg-[#f5f5f7] px-5 py-3 text-xs font-semibold text-ink transition hover:bg-gray-200 disabled:opacity-60"
          >
            {busy === 'push_inbox' ? 'Pushing inbox...' : 'Push inbox to Telegram'}
          </button>
          <button
            type="button"
            onClick={() => void runAction('send_brief', 'Send AI brief')}
            disabled={busy !== null || !health.configured}
            className="min-h-[50px] rounded-full border border-gray-200 bg-[#f5f5f7] px-5 py-3 text-xs font-semibold text-ink transition hover:bg-gray-200 disabled:opacity-60"
          >
            {busy === 'send_brief' ? 'Generating brief...' : 'Send AI brief now'}
          </button>
        </div>

        {receipts.length > 0 && (
          <div className="space-y-2 border-t border-gray-100 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              Recent operator receipts
            </p>
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-[#f9fafb]">
              {receipts.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.ok
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {item.ok ? 'OK' : 'Failed'}
                    </span>
                    <span className="font-semibold text-gray-900">{item.action}</span>
                    <span className="text-gray-600">{item.summary}</span>
                  </div>
                  <span className="font-mono text-[11px] text-gray-500 tabular-nums">
                    {item.timestamp}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <h3 className="text-base font-semibold text-gray-900">Slash commands</h3>
          <dl className="divide-y divide-gray-100 text-xs">
            {commands.map((item) => (
              <div key={item.command} className="flex items-start justify-between gap-3 py-2.5">
                <dt className="shrink-0 font-mono font-semibold text-ink">/{item.command}</dt>
                <dd className="text-right text-gray-600">{item.description}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
          <h3 className="text-base font-semibold text-gray-900">Fast chat triage</h3>
          <dl className="divide-y divide-gray-100 text-xs">
            {SWIPE_SHORTCUTS.map((row) => (
              <div key={row.trigger} className="space-y-1 py-2.5">
                <dt className="font-semibold text-gray-900">{row.trigger}</dt>
                <dd className="text-gray-600">{row.outcome}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  )
}
