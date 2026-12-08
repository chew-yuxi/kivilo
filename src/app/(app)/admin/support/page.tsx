import Link from 'next/link'
import { requireAdmin } from '@/lib/admin'
import { listAdminSupportCases } from '@/lib/support'
import { getTelegramBotHealth, TELEGRAM_BOT_COMMANDS } from '@/lib/telegram-bot-admin'
import { AdminSupportDesk } from '@/components/admin-support-desk'
import { AdminTelegramPanel } from '@/components/admin-telegram-panel'
import { ViewTabs } from '@/components/view-tabs'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Support Inbox | Admin', robots: { index: false, follow: false } }

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string; tab?: string }>
}) {
  await requireAdmin()
  const [inbox, botHealth, query] = await Promise.all([
    listAdminSupportCases(),
    getTelegramBotHealth(),
    searchParams,
  ])

  const activeTab = query.tab === 'bot' ? 'bot' : 'inbox'
  const botBadge =
    botHealth.status === 'healthy'
      ? 'Connected'
      : botHealth.status === 'degraded'
        ? 'Needs sync'
        : 'Setup'

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {activeTab === 'bot' ? 'Telegram Support Bot' : 'Support Inbox'}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {activeTab === 'bot'
                ? 'Live webhook health, hourly keep-alive watchdog, and operator actions'
                : `${inbox.waitingCount} escalated ${inbox.waitingCount === 1 ? 'case' : 'cases'} awaiting staff reply`}
            </p>
          </div>
          <Link
            href="/admin/support?tab=bot"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gray-200 bg-[#f5f5f7] px-3.5 text-xs font-semibold text-ink hover:bg-gray-200"
          >
            <span className="font-mono">@{botHealth.botUsername ?? 'kivilo_bot'}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                botHealth.status === 'healthy'
                  ? 'bg-emerald-50 text-emerald-800'
                  : botHealth.status === 'degraded'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-gray-200 text-gray-700'
              }`}
            >
              {botBadge}
            </span>
          </Link>
        </div>

        <ViewTabs label="Admin sections">
          <Link href="/admin">Overview</Link>
          <Link
            href="/admin/support"
            aria-current={activeTab === 'inbox' ? 'page' : undefined}
          >
            Inbox ({inbox.waitingCount})
          </Link>
          <Link
            href="/admin/support?tab=bot"
            aria-current={activeTab === 'bot' ? 'page' : undefined}
          >
            Telegram Bot
          </Link>
        </ViewTabs>
      </div>

      {activeTab === 'bot' ? (
        <AdminTelegramPanel
          initialHealth={botHealth}
          commands={TELEGRAM_BOT_COMMANDS}
        />
      ) : (
        <AdminSupportDesk
          initialCases={inbox.cases}
          initialWaitingCount={inbox.waitingCount}
          initialSelectedId={query.case}
          initialNowIso={new Date().toISOString()}
        />
      )}
    </div>
  )
}
