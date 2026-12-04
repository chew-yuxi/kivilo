import {
  appOrigin,
  escapeTelegramHtml,
  isSupportAiLogEnabled,
  sendTelegramMessage,
  type TelegramTarget,
} from '@/lib/support-alerts'
import { checkSupportSlaAndAlert } from '@/lib/support-sla'
import { runAdminAiReview } from '@/lib/admin-ai-review'

export const TELEGRAM_BOT_COMMANDS = [
  { command: 'inbox', description: 'Show escalated cases needing staff reply' },
  { command: 'recent', description: 'Show latest 8 support cases (incl. AI handled)' },
  { command: 'case', description: 'View full message thread for a case ID' },
  { command: 'stats', description: '7-day support, funnel, and marketing snapshot' },
  { command: 'errors', description: 'Top 10 client and server errors in last 7 days' },
  { command: 'brief', description: 'Latest AI product and support executive brief' },
  { command: 'sla', description: 'Open cases waiting on staff vs 4h/24h SLA' },
  { command: 'health', description: 'Bot webhook, command sync, and keep-alive status' },
  { command: 'help', description: 'Show all Kivilo Support Bot commands' },
] as const

export type TelegramBotHealth = {
  status: 'healthy' | 'degraded' | 'unconfigured'
  configured: boolean
  botUsername: string | null
  botId: number | null
  chatId: string | null
  allowedUserIdsCount: number
  aiLogEnabled: boolean
  webhookSecretSet: boolean
  expectedWebhookUrl: string
  actualWebhookUrl: string | null
  webhookMatches: boolean
  pendingUpdateCount: number
  maxConnections: number | null
  ipAddress: string | null
  lastErrorDate: string | null
  lastErrorMessage: string | null
  commandsCount: number
  commandsSynced: boolean
  cronSchedule: string
  dailyBriefSchedule: string
  checkedAt: string
}

export function expectedSupportWebhookUrl(): string {
  return `${appOrigin()}/api/telegram/support-webhook`
}

function getBotConfig(): {
  token: string | null
  chatId: string | null
  secret: string | null
  allowedUserIdsCount: number
} {
  const token = process.env.TELEGRAM_SUPPORT_BOT_TOKEN?.trim() || null
  const chatId = process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim() || null
  const secret = process.env.TELEGRAM_SUPPORT_WEBHOOK_SECRET?.trim() || null
  const allowedUserIdsCount = (process.env.TELEGRAM_SUPPORT_ALLOWED_USER_IDS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean).length

  return { token, chatId, secret, allowedUserIdsCount }
}

async function telegramBotRpc<T>(
  token: string,
  method: string,
  payload?: Record<string, unknown>,
): Promise<{ ok: boolean; result?: T; description?: string }> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: payload ? 'POST' : 'GET',
      redirect: 'manual',
      headers: payload ? { 'content-type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(6000),
    })
    const parsed = (await response.json().catch(() => null)) as {
      ok?: boolean
      result?: T
      description?: string
    } | null
    if (!response.ok || parsed?.ok === false) {
      return { ok: false, description: parsed?.description ?? `HTTP ${response.status}` }
    }
    return { ok: true, result: parsed?.result }
  } catch (error) {
    return { ok: false, description: error instanceof Error ? error.name : 'network_error' }
  }
}

export function areCommandsSynced(
  remote: Array<{ command?: string; description?: string }> | undefined,
): boolean {
  if (!remote) return false
  const remoteMap = new Map(remote.map((c) => [c.command ?? '', c.description ?? '']))
  return (
    remote.length === TELEGRAM_BOT_COMMANDS.length &&
    TELEGRAM_BOT_COMMANDS.every((c) => remoteMap.get(c.command) === c.description)
  )
}

/**
 * Inspects Telegram bot identity, webhook status, and synced commands without ever exposing secrets.
 */
export async function getTelegramBotHealth(now = new Date()): Promise<TelegramBotHealth> {
  const cfg = getBotConfig()
  const expectedUrl = expectedSupportWebhookUrl()
  const base: TelegramBotHealth = {
    status: 'unconfigured',
    configured: Boolean(cfg.token && cfg.chatId),
    botUsername: null,
    botId: null,
    chatId: cfg.chatId,
    allowedUserIdsCount: cfg.allowedUserIdsCount,
    aiLogEnabled: isSupportAiLogEnabled(),
    webhookSecretSet: Boolean(cfg.secret),
    expectedWebhookUrl: expectedUrl,
    actualWebhookUrl: null,
    webhookMatches: false,
    pendingUpdateCount: 0,
    maxConnections: null,
    ipAddress: null,
    lastErrorDate: null,
    lastErrorMessage: null,
    commandsCount: 0,
    commandsSynced: false,
    cronSchedule: 'Hourly at :37 UTC',
    dailyBriefSchedule: 'Daily 09:00 SGT',
    checkedAt: now.toISOString(),
  }

  if (!cfg.token || !cfg.chatId) {
    return base
  }

  const [meRes, whRes, cmdRes] = await Promise.all([
    telegramBotRpc<{ id: number; username?: string }>(cfg.token, 'getMe'),
    telegramBotRpc<{
      url?: string
      pending_update_count?: number
      max_connections?: number
      ip_address?: string
      last_error_date?: number
      last_error_message?: string
    }>(cfg.token, 'getWebhookInfo'),
    telegramBotRpc<Array<{ command?: string; description?: string }>>(cfg.token, 'getMyCommands'),
  ])

  const actualUrl = whRes.result?.url?.trim() || null
  const webhookMatches = actualUrl === expectedUrl
  const commands = cmdRes.result ?? []
  const commandsSynced = cmdRes.ok && areCommandsSynced(commands)
  const lastErrorDate = whRes.result?.last_error_date
    ? new Date(whRes.result.last_error_date * 1000).toISOString()
    : null
  const lastErrorMessage = whRes.result?.last_error_message ?? null

  const healthy =
    meRes.ok &&
    whRes.ok &&
    cfg.secret !== null &&
    webhookMatches &&
    commandsSynced &&
    !lastErrorMessage

  return {
    ...base,
    status: healthy ? 'healthy' : 'degraded',
    botUsername: meRes.result?.username ?? null,
    botId: meRes.result?.id ?? null,
    actualWebhookUrl: actualUrl,
    webhookMatches,
    pendingUpdateCount: whRes.result?.pending_update_count ?? 0,
    maxConnections: whRes.result?.max_connections ?? null,
    ipAddress: whRes.result?.ip_address ?? null,
    lastErrorDate,
    lastErrorMessage,
    commandsCount: commands.length,
    commandsSynced,
  }
}

/**
 * Registers the webhook URL + secret and all 9 Telegram menu commands.
 */
export async function syncTelegramBotWebhook(options?: { dropPending?: boolean }) {
  const cfg = getBotConfig()
  const webhookUrl = expectedSupportWebhookUrl()
  if (!cfg.token || !cfg.chatId || !cfg.secret) {
    return {
      ok: false,
      webhookSet: false,
      commandsSet: false,
      webhookUrl,
      commandCount: TELEGRAM_BOT_COMMANDS.length,
      error: 'Telegram support env vars are incomplete.',
    }
  }

  const [whRes, cmdRes] = await Promise.all([
    telegramBotRpc<boolean>(cfg.token, 'setWebhook', {
      url: webhookUrl,
      secret_token: cfg.secret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: options?.dropPending ?? false,
    }),
    telegramBotRpc<boolean>(cfg.token, 'setMyCommands', {
      commands: TELEGRAM_BOT_COMMANDS,
    }),
  ])

  return {
    ok: whRes.ok && cmdRes.ok,
    webhookSet: whRes.ok,
    commandsSet: cmdRes.ok,
    webhookUrl,
    commandCount: TELEGRAM_BOT_COMMANDS.length,
    error: !whRes.ok ? whRes.description : !cmdRes.ok ? cmdRes.description : undefined,
  }
}

/**
 * Hourly keep-alive watchdog: ensures webhook URL, secret, and commands stay synced.
 */
export async function ensureTelegramSupportWebhook() {
  const health = await getTelegramBotHealth()
  if (!health.configured) {
    return { healthy: false, repaired: false, skipped: 'unconfigured' as const }
  }

  const needsRepair =
    !health.webhookMatches ||
    !health.commandsSynced ||
    (health.pendingUpdateCount > 10 && Boolean(health.lastErrorMessage))

  if (!needsRepair) {
    return {
      healthy: health.status === 'healthy',
      repaired: false,
      webhookUrl: health.actualWebhookUrl,
      pendingUpdateCount: health.pendingUpdateCount,
    }
  }

  const sync = await syncTelegramBotWebhook({ dropPending: false })
  return {
    healthy: sync.ok,
    repaired: true,
    reason: !health.webhookMatches
      ? 'webhook_mismatch'
      : !health.commandsSynced
        ? 'commands_unsynced'
        : 'pending_errors',
    webhookUrl: sync.webhookUrl,
    error: sync.error,
  }
}

export function getSupportTargetStrict(): TelegramTarget | null {
  const cfg = getBotConfig()
  if (!cfg.token || !cfg.chatId) return null
  return { token: cfg.token, chatId: cfg.chatId }
}

export const supportWebhookBotTargetForAdmin = getSupportTargetStrict

/**
 * Sends a clean diagnostic ping to the configured Telegram support chat.
 */
export async function sendTelegramTestPing() {
  const target = getSupportTargetStrict()
  if (!target) {
    return { ok: false, error: 'Telegram support bot is not configured.' }
  }
  const time = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())

  const text = [
    '<b>Kivilo Support Bot Diagnostic Ping</b>',
    `Verified at <code>${escapeTelegramHtml(time)} SGT</code>`,
    'Two-way replies, SLA checks, and inline actions are online.',
  ].join('\n')

  const res = await sendTelegramMessage(target, text, {
    parseMode: 'HTML',
    buttons: [
      [
        { text: 'View Inbox', callback_data: 'inbox:needs:0' },
        { text: 'Bot Health', callback_data: 'health:refresh' },
      ],
      [{ text: 'Open Admin Console', url: `${appOrigin()}/admin/support?tab=bot` }],
    ],
  })
  return { ok: res.ok, messageId: res.messageId, error: res.description }
}

export async function runTelegramSlaNow() {
  return checkSupportSlaAndAlert(new Date(), { force: true })
}

export async function sendTelegramBriefNow(adminId: string | null) {
  const digest = await runAdminAiReview({
    periodDays: 7,
    createdById: adminId,
    notifyTelegram: true,
  })
  return {
    id: digest.id,
    model: digest.model,
    createdAt: digest.createdAt.toISOString(),
  }
}
