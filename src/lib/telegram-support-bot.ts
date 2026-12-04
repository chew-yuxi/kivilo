import { createHash, timingSafeEqual } from 'node:crypto'
import { db } from '@/lib/db'
import { collectAnonymizedMetricsForReview } from '@/lib/admin-analytics'
import { runAdminAiReview } from '@/lib/admin-ai-review'
import { stagingUsageForActor } from '@/lib/marketing-media'
import { postSupportStaffReply, setSupportCaseStatus } from '@/lib/support'
import {
  adminSupportCaseUrl,
  answerTelegramCallback,
  appOrigin,
  clipText,
  editTelegramMessage,
  escapeTelegramHtml,
  postTelegramMessage,
  sendTelegramMessage,
  supportCaseButtons,
  type TelegramInlineButton,
  type TelegramTarget,
} from '@/lib/support-alerts'
import { checkSupportSlaAndAlert, listSlaWatchlist } from '@/lib/support-sla'
import {
  getTelegramBotHealth,
  syncTelegramBotWebhook,
} from '@/lib/telegram-bot-admin'

export type TelegramUser = {
  id: number
  is_bot?: boolean
  username?: string
  first_name?: string
}

export type TelegramChat = {
  id: number
  type?: string
  title?: string
}

export type TelegramMessage = {
  message_id: number
  from?: TelegramUser
  chat: TelegramChat
  text?: string
  reply_to_message?: {
    message_id?: number
    from?: TelegramUser
    text?: string
    caption?: string
  }
}

export type TelegramCallbackQuery = {
  id: string
  from: TelegramUser
  message?: TelegramMessage
  data?: string
}

export type TelegramUpdate = {
  update_id?: number
  message?: TelegramMessage
  edited_message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

export type InboxFilter = 'needs' | 'open' | 'pending' | 'all'

type RenderedTelegramPayload = {
  text: string
  buttons: TelegramInlineButton[][]
}

const CUID_LIKE_RE = /^c[a-z0-9]{20,30}$/i
const INBOX_PAGE_SIZE = 6

export function verifyTelegramWebhookSecret(
  headerValue: string | null,
  expectedSecret: string | undefined,
): boolean {
  const actual = headerValue?.trim()
  const expected = expectedSecret?.trim()
  if (!actual || !expected) return false
  const actualDigest = createHash('sha256').update(actual, 'utf8').digest()
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest()
  return timingSafeEqual(actualDigest, expectedDigest)
}

export function isAuthorizedTelegramActor(
  chatId: number | string | undefined,
  userId: number | string | undefined,
): boolean {
  const expectedChat = process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim()
  if (!expectedChat || chatId === undefined) return false
  if (String(chatId) !== expectedChat) return false

  const allowedUsersRaw = process.env.TELEGRAM_SUPPORT_ALLOWED_USER_IDS?.trim()
  if (allowedUsersRaw) {
    const allowed = new Set(
      allowedUsersRaw
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    )
    if (allowed.size > 0 && (userId === undefined || !allowed.has(String(userId)))) {
      return false
    }
  }
  return true
}

export function extractCaseIdFromText(text: string | undefined | null): string | null {
  if (!text) return null
  const lineMatch = text.match(/\bCase:\s*([A-Za-z0-9_-]{8,64})\b/i)
  if (lineMatch?.[1]) return lineMatch[1]
  const urlMatch = text.match(/[?&]case=([A-Za-z0-9_-]{8,64})/i)
  return urlMatch?.[1] ?? null
}

export function parseTelegramCommand(
  rawText: string,
): { command: string; args: string } | null {
  const trimmed = rawText.trim()
  if (!trimmed.startsWith('/')) return null
  const match = trimmed.match(/^\/([a-z0-9_]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i)
  if (!match?.[1]) return null
  return {
    command: match[1].toLowerCase(),
    args: (match[2] ?? '').trim(),
  }
}

function splitFirstToken(text: string): { first: string; rest: string } {
  const trimmed = text.trim()
  const idx = trimmed.search(/\s/)
  if (idx === -1) return { first: trimmed, rest: '' }
  return {
    first: trimmed.slice(0, idx),
    rest: trimmed.slice(idx).trim(),
  }
}

function supportWebhookBotTarget(): TelegramTarget | null {
  const token = process.env.TELEGRAM_SUPPORT_BOT_TOKEN?.trim()
  const chatId = process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim()
  if (!token || !chatId) return null
  return { token, chatId }
}

function formatAge(date: Date, now = new Date()): string {
  const diffMin = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000))
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

function formatSgtTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
  return `${formatted} SGT`
}

async function resolveDefaultAdminStakeholderId(): Promise<string | null> {
  const emails = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
  if (emails.length === 0) return null
  const row = await db.stakeholder.findFirst({
    where: { email: { in: emails } },
    select: { id: true },
  })
  return row?.id ?? null
}

async function resolveCaseByIdOrPrefix(query: string) {
  const trimmed = query.trim()
  if (!trimmed) return { kind: 'missing' as const }

  const exact = await db.supportCase.findUnique({
    where: { id: trimmed },
    include: { stakeholder: { select: { id: true, name: true, email: true, country: true } } },
  })
  if (exact) return { kind: 'found' as const, record: exact }

  if (trimmed.length >= 6) {
    const matches = await db.supportCase.findMany({
      where: { id: { startsWith: trimmed } },
      orderBy: { updatedAt: 'desc' },
      take: 2,
      include: { stakeholder: { select: { id: true, name: true, email: true, country: true } } },
    })
    if (matches.length === 1) return { kind: 'found' as const, record: matches[0] }
    if (matches.length > 1) return { kind: 'ambiguous' as const }
  }

  return { kind: 'missing' as const }
}

async function sendCaseResolutionError(
  target: TelegramTarget,
  kind: 'missing' | 'ambiguous',
  query: string,
) {
  const safeQuery = escapeTelegramHtml(clipText(query, 40))
  const text =
    kind === 'ambiguous'
      ? `Multiple cases match <code>${safeQuery}</code>. Please pass the full Case ID.`
      : `Could not find support case <code>${safeQuery}</code>. Try /inbox or /recent.`
  await postTelegramMessage(target, text, { parseMode: 'HTML' })
}

export function buildHelpPayload(): RenderedTelegramPayload {
  const inboxUrl = `${appOrigin()}/admin/support`
  const botUrl = `${appOrigin()}/admin/support?tab=bot`
  const text = [
    '<b>Kivilo Support Bot</b>',
    '',
    '<b>Queue &amp; Cases</b>',
    '<code>/inbox</code> Escalated cases needing staff reply',
    '<code>/recent</code> Latest 8 cases (including AI handled)',
    '<code>/case &lt;id&gt;</code> Full thread and actions',
    '<code>/reply &lt;id&gt; &lt;msg&gt;</code> Send staff reply (or swipe-reply to any card)',
    '<code>/note &lt;id&gt; &lt;msg&gt;</code> Save hidden internal staff note',
    '<code>/resolve &lt;id&gt; [msg]</code> Close case with optional closing reply',
    '<code>/reopen &lt;id&gt;</code> Reopen a resolved or closed case',
    '',
    '<b>Operations &amp; Bot Health</b>',
    '<code>/stats</code> 7-day support, funnel, and marketing metrics',
    '<code>/errors</code> Top 10 client and server errors (7 days)',
    '<code>/brief</code> Latest AI product and ops review',
    '<code>/sla</code> Open cases vs 4h and 24h SLA targets',
    '<code>/health</code> Bot webhook, commands, and hourly self-heal status',
  ].join('\n')

  return {
    text,
    buttons: [
      [
        { text: 'Inbox', callback_data: 'inbox:needs:0' },
        { text: '7d Stats', callback_data: 'stats:refresh' },
        { text: 'Bot Health', callback_data: 'health:refresh' },
      ],
      [
        { text: 'Open Support Inbox', url: inboxUrl },
        { text: 'Bot Console', url: botUrl },
      ],
    ],
  }
}

function normalizeInboxFilter(raw: string | undefined): InboxFilter {
  if (raw === 'open' || raw === 'pending' || raw === 'all') return raw
  return 'needs'
}

export async function buildInboxPayload(
  filter: InboxFilter = 'needs',
  page = 0,
  now = new Date(),
): Promise<RenderedTelegramPayload> {
  const where =
    filter === 'needs'
      ? { status: { in: ['OPEN' as const, 'PENDING' as const] }, assistantHandedOffAt: { not: null } }
      : filter === 'open'
        ? { status: 'OPEN' as const }
        : filter === 'pending'
          ? { status: 'PENDING' as const }
          : {}

  const [totalFiltered, waitingOpenCount, cases] = await Promise.all([
    db.supportCase.count({ where }),
    db.supportCase.count({
      where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    }),
    db.supportCase.findMany({
      where,
      orderBy: [{ urgent: 'desc' }, { updatedAt: 'desc' }],
      skip: Math.max(0, page) * INBOX_PAGE_SIZE,
      take: INBOX_PAGE_SIZE,
      include: { stakeholder: { select: { name: true, email: true } } },
    }),
  ])

  const totalPages = Math.max(1, Math.ceil(totalFiltered / INBOX_PAGE_SIZE))
  const safePage = Math.min(Math.max(0, page), totalPages - 1)
  const filterTitle =
    filter === 'needs'
      ? 'Needs reply'
      : filter === 'open'
        ? 'Open'
        : filter === 'pending'
          ? 'Pending'
          : 'All cases'

  const lines = [
    `<b>Support Inbox (${escapeTelegramHtml(filterTitle)})</b>`,
    `<code>${waitingOpenCount}</code> open awaiting staff | <code>${totalFiltered}</code> matching`,
  ]

  if (cases.length === 0) {
    lines.push('', 'Queue is clear for this view.')
  } else {
    lines.push('')
    for (const c of cases) {
      const urgentTag = c.urgent ? '<b>URGENT</b> ' : ''
      const who = c.stakeholder.email
        ? `${c.stakeholder.name} (${c.stakeholder.email})`
        : c.stakeholder.name
      const reason = c.handoffReason ?? (c.assistantHandedOffAt ? 'escalated' : 'ai')
      const subject = clipText(c.subject, 72)
      lines.push(
        `${urgentTag}<code>${escapeTelegramHtml(c.id.slice(0, 8))}</code> <b>${escapeTelegramHtml(c.status)}</b> | ${escapeTelegramHtml(who)}`,
        `  ${escapeTelegramHtml(subject)} (${escapeTelegramHtml(reason)}, ${formatAge(c.lastCustomerAt, now)})`,
      )
    }
  }

  const filterRow: TelegramInlineButton[] = (
    [
      ['needs', 'Needs'],
      ['open', 'Open'],
      ['pending', 'Pending'],
      ['all', 'All'],
    ] as const
  ).map(([key, label]) => ({
    text: filter === key ? `[${label}]` : label,
    callback_data: `inbox:${key}:0`,
  }))

  const buttons: TelegramInlineButton[][] = [filterRow]
  for (const c of cases.slice(0, 3)) {
    const shortId = c.id.slice(0, 8)
    buttons.push([
      { text: `View ${shortId}`, callback_data: `case:${c.id}` },
      c.status === 'RESOLVED' || c.status === 'CLOSED'
        ? { text: `Reopen ${shortId}`, callback_data: `reopen:${c.id}` }
        : { text: `Resolve ${shortId}`, callback_data: `resolve:${c.id}` },
    ])
  }

  if (totalPages > 1) {
    const nav: TelegramInlineButton[] = []
    if (safePage > 0) {
      nav.push({ text: 'Prev', callback_data: `inbox:${filter}:${safePage - 1}` })
    }
    nav.push({ text: `Page ${safePage + 1}/${totalPages}`, callback_data: `inbox:${filter}:${safePage}` })
    if (safePage + 1 < totalPages) {
      nav.push({ text: 'Next', callback_data: `inbox:${filter}:${safePage + 1}` })
    }
    buttons.push(nav)
  }

  buttons.push([
    { text: 'Refresh', callback_data: `inbox:${filter}:${safePage}` },
    { text: 'Open in Admin', url: `${appOrigin()}/admin/support` },
  ])

  return {
    text: lines.join('\n').slice(0, 4000),
    buttons,
  }
}

export async function pushInboxToTelegram(
  target: TelegramTarget,
  filter: InboxFilter = 'needs',
  page = 0,
) {
  const payload = await buildInboxPayload(filter, page)
  return sendTelegramMessage(target, payload.text, {
    parseMode: 'HTML',
    buttons: payload.buttons,
  })
}

export async function buildRecentPayload(now = new Date()): Promise<RenderedTelegramPayload> {
  const cases = await db.supportCase.findMany({
    orderBy: { updatedAt: 'desc' },
    take: 8,
    include: { stakeholder: { select: { name: true, email: true } } },
  })
  const inboxUrl = `${appOrigin()}/admin/support`
  if (cases.length === 0) {
    return {
      text: '<b>Recent Support Cases</b>\n\nNo support cases recorded yet.',
      buttons: [
        [
          { text: 'Refresh', callback_data: 'recent:refresh' },
          { text: 'Open Support Inbox', url: inboxUrl },
        ],
      ],
    }
  }

  const lines = ['<b>Recent Support Cases</b>', '']
  for (const c of cases) {
    const owner = c.assistantHandedOffAt ? 'Staff' : 'AI'
    const who = c.stakeholder.email ?? c.stakeholder.name
    lines.push(
      `<code>${escapeTelegramHtml(c.id.slice(0, 8))}</code> <b>${escapeTelegramHtml(c.status)}</b> (${owner}) | ${escapeTelegramHtml(who)} | ${formatAge(c.updatedAt, now)}`,
      `  ${escapeTelegramHtml(clipText(c.subject, 72))}`,
    )
  }

  const buttons: TelegramInlineButton[][] = cases.slice(0, 3).map((c) => [
    { text: `View ${c.id.slice(0, 8)}`, callback_data: `case:${c.id}` },
  ])
  buttons.push([
    { text: 'Refresh', callback_data: 'recent:refresh' },
    { text: 'Open Support Inbox', url: inboxUrl },
  ])

  return { text: lines.join('\n').slice(0, 4000), buttons }
}

export async function buildStatsPayload(): Promise<RenderedTelegramPayload> {
  const m = await collectAnonymizedMetricsForReview(7)
  const adminUrl = `${appOrigin()}/admin`
  const topErrs =
    m.topErrors7d.length > 0
      ? m.topErrors7d
          .slice(0, 3)
          .map(
            (e) =>
              `<code>${escapeTelegramHtml(e.source)}</code> ${escapeTelegramHtml(clipText(e.name, 48))} (${e.count})`,
          )
          .join('\n')
      : 'None in last 7 days'

  const text = [
    `<b>Kivilo 7d Ops Snapshot</b> (<code>${escapeTelegramHtml(formatSgtTime(new Date(m.generatedAt)))}</code>)`,
    '',
    `<b>Support</b>: ${m.support.needsStaffReply} needs staff | ${m.support.openCases} open | ${m.support.pendingCases} pending | ${m.support.aiSelfServeRatePct}% AI self-serve (30d)`,
    `<b>Accounts</b>: ${m.usage.activeUsers7d} active 7d | ${m.usage.activeUsers30d} active 30d`,
    `<b>Handovers (30d)</b>: ${m.funnel30d.inspectionsCreated} created -> ${m.funnel30d.withCaptures} captured -> ${m.funnel30d.reviewed} reviewed -> ${m.funnel30d.sent} sent -> ${m.funnel30d.completed} signed`,
    `<b>Marketing</b>: ${m.marketing.stagedTotal} AI staged | ${m.marketing.publishedListings} live listings | ${m.marketing.listingEnquiries30d} enquiries (30d)`,
    '',
    '<b>Top Errors (7d)</b>',
    topErrs,
  ]
    .join('\n')
    .slice(0, 4000)

  return {
    text,
    buttons: [
      [
        { text: 'Refresh', callback_data: 'stats:refresh' },
        { text: 'Errors', callback_data: 'errors:refresh' },
        { text: 'Inbox', callback_data: 'inbox:needs:0' },
      ],
      [{ text: 'Open Admin Overview', url: adminUrl }],
    ],
  }
}

export async function buildErrorsPayload(now = new Date()): Promise<RenderedTelegramPayload> {
  const since7d = new Date(now.getTime() - 7 * 86_400_000)
  const groups = await db.errorEvent.groupBy({
    by: ['source', 'name', 'fingerprint'],
    where: { createdAt: { gte: since7d } },
    _count: { _all: true },
    _max: { occurredAt: true },
    orderBy: { _count: { id: 'desc' } },
    take: 10,
  })

  const lines = ['<b>Kivilo Top Errors (Last 7 Days)</b>', '']
  if (groups.length === 0) {
    lines.push('No client or server errors recorded in the last 7 days.')
  } else {
    for (const g of groups) {
      const latest = g._max.occurredAt ? formatAge(g._max.occurredAt, now) : 'unknown'
      lines.push(
        `<code>${escapeTelegramHtml(g.source)}</code> <b>${g._count._all}x</b> ${escapeTelegramHtml(clipText(g.name, 60))} (${latest})`,
      )
    }
  }

  return {
    text: lines.join('\n').slice(0, 4000),
    buttons: [
      [
        { text: 'Refresh', callback_data: 'errors:refresh' },
        { text: '7d Stats', callback_data: 'stats:refresh' },
      ],
      [{ text: 'Open Admin Overview', url: `${appOrigin()}/admin` }],
    ],
  }
}

export async function buildBriefPayload(): Promise<RenderedTelegramPayload> {
  const digest = await db.adminAiDigest.findFirst({
    orderBy: { createdAt: 'desc' },
  })
  const adminUrl = `${appOrigin()}/admin`

  if (!digest) {
    return {
      text: '<b>Kivilo AI Product &amp; Ops Brief</b>\n\nNo AI digest saved yet. Tap Run fresh brief below.',
      buttons: [
        [
          { text: 'Run fresh brief', callback_data: 'brief:generate' },
          { text: 'Refresh', callback_data: 'brief:refresh' },
        ],
        [{ text: 'Open Admin Overview', url: adminUrl }],
      ],
    }
  }

  const h = (digest.highlights ?? {}) as {
    healthStatus?: string
    topWins?: string[]
    risksAndDropoffs?: string[]
    recommendedActions?: string[]
  }
  const status = (h.healthStatus ?? 'watch').toUpperCase()
  const lines = [
    `<b>AI Product &amp; Ops Brief</b> (${escapeTelegramHtml(status)})`,
    `<code>${escapeTelegramHtml(digest.model)}</code> | ${escapeTelegramHtml(formatSgtTime(digest.createdAt))}`,
    '',
    `<blockquote>${escapeTelegramHtml(clipText(digest.summary, 900))}</blockquote>`,
  ]

  if (h.topWins?.length) {
    lines.push('', '<b>Wins</b>')
    for (const w of h.topWins.slice(0, 3)) lines.push(`- ${escapeTelegramHtml(clipText(w, 160))}`)
  }
  if (h.risksAndDropoffs?.length) {
    lines.push('', '<b>Risks</b>')
    for (const r of h.risksAndDropoffs.slice(0, 3)) lines.push(`- ${escapeTelegramHtml(clipText(r, 160))}`)
  }
  if (h.recommendedActions?.length) {
    lines.push('', '<b>Next Actions</b>')
    for (const a of h.recommendedActions.slice(0, 3)) lines.push(`- ${escapeTelegramHtml(clipText(a, 160))}`)
  }

  return {
    text: lines.join('\n').slice(0, 4000),
    buttons: [
      [
        { text: 'Run fresh brief', callback_data: 'brief:generate' },
        { text: 'Refresh', callback_data: 'brief:refresh' },
      ],
      [{ text: 'Open Admin Overview', url: adminUrl }],
    ],
  }
}

export async function buildSlaPayload(now = new Date()): Promise<RenderedTelegramPayload> {
  const items = await listSlaWatchlist(now)
  const lines = ['<b>Support SLA Watchlist</b> (4h / 24h thresholds)', '']

  if (items.length === 0) {
    lines.push('All escalated OPEN cases have a staff reply or are closed.')
  } else {
    for (const item of items.slice(0, 10)) {
      const badge =
        item.tier === '24h'
          ? '<b>&gt;24h BREACH</b>'
          : item.tier === '4h'
            ? '<b>&gt;4h WARN</b>'
            : 'OK'
      const waitLabel = item.waitHours >= 1 ? `${item.waitHours}h` : `${item.waitMinutes}m`
      lines.push(
        `[${badge} ${waitLabel}] <code>${escapeTelegramHtml(item.caseId.slice(0, 8))}</code> | ${escapeTelegramHtml(item.agentName)}`,
        `  ${escapeTelegramHtml(clipText(item.subject, 64))}`,
      )
    }
  }

  const buttons: TelegramInlineButton[][] = [
    [
      { text: 'Run SLA check now', callback_data: 'sla:run' },
      { text: 'Refresh', callback_data: 'sla:refresh' },
    ],
    [
      { text: 'View Inbox', callback_data: 'inbox:needs:0' },
      { text: 'Open Admin Support', url: `${appOrigin()}/admin/support` },
    ],
  ]

  return { text: lines.join('\n').slice(0, 4000), buttons }
}

export async function buildHealthPayload(): Promise<RenderedTelegramPayload> {
  const health = await getTelegramBotHealth()
  const statusLabel = health.status.toUpperCase()
  const botHandle = health.botUsername ? `@${health.botUsername}` : 'unverified'
  const lines = [
    `<b>Bot Health: ${escapeTelegramHtml(statusLabel)}</b>`,
    `Bot: <code>${escapeTelegramHtml(botHandle)}</code> | Chat: <code>${escapeTelegramHtml(health.chatId ?? 'unset')}</code>`,
    `Webhook match: <b>${health.webhookMatches ? 'YES' : 'NO'}</b> | Secret: <b>${health.webhookSecretSet ? 'SET' : 'MISSING'}</b>`,
    `URL: <code>${escapeTelegramHtml(health.actualWebhookUrl ?? 'unset')}</code>`,
    `Commands synced: <b>${health.commandsSynced ? 'YES' : 'NO'}</b> (${health.commandsCount}/9)`,
    `Pending updates: <code>${health.pendingUpdateCount}</code> | AI quiet log: <b>${health.aiLogEnabled ? 'ON' : 'OFF'}</b>`,
    `Keep-alive cron: ${escapeTelegramHtml(health.cronSchedule)} | Brief: ${escapeTelegramHtml(health.dailyBriefSchedule)}`,
  ]
  if (health.lastErrorMessage) {
    lines.push('', `<b>Last Telegram error</b>: ${escapeTelegramHtml(clipText(health.lastErrorMessage, 220))}`)
  }

  return {
    text: lines.join('\n').slice(0, 4000),
    buttons: [
      [
        { text: 'Sync webhook', callback_data: 'health:sync' },
        { text: 'Test ping', callback_data: 'health:ping' },
        { text: 'Refresh', callback_data: 'health:refresh' },
      ],
      [{ text: 'Open Bot Console', url: `${appOrigin()}/admin/support?tab=bot` }],
    ],
  }
}

export async function buildCaseDetailPayload(
  query: string,
): Promise<{ ok: true; payload: RenderedTelegramPayload; caseId: string } | { ok: false; kind: 'missing' | 'ambiguous' }> {
  const found = await resolveCaseByIdOrPrefix(query)
  if (found.kind !== 'found') {
    return { ok: false, kind: found.kind }
  }

  const c = found.record
  const [usage, messages] = await Promise.all([
    stagingUsageForActor(c.stakeholderId, null).catch(() => null),
    db.supportMessage.findMany({
      where: { caseId: c.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { author: true, body: true, model: true, createdAt: true },
    }),
  ])

  const plan = usage?.unlimited ? 'UNLIMITED' : (usage?.plan ?? 'FREE')
  const sender = c.stakeholder.email
    ? `${c.stakeholder.name} (${c.stakeholder.email})`
    : c.stakeholder.name
  const ordered = [...messages].reverse()

  const lines = [
    `<b>${escapeTelegramHtml(clipText(c.subject, 120))}</b>`,
    `Case: <code>${escapeTelegramHtml(c.id)}</code>`,
    `Agent: <b>${escapeTelegramHtml(sender)}</b> | ${escapeTelegramHtml(plan)} | ${escapeTelegramHtml(c.stakeholder.country ?? 'SG')} | ${escapeTelegramHtml(c.source)}`,
    `Status: <b>${escapeTelegramHtml(c.status)}</b>${c.urgent ? ' | <b>URGENT</b>' : ''}${c.handoffReason ? ` | Reason: <code>${escapeTelegramHtml(c.handoffReason)}</code>` : ''}`,
    '',
  ]

  for (const msg of ordered) {
    const label =
      msg.author === 'CUSTOMER'
        ? 'AGENT'
        : msg.author === 'ASSISTANT'
          ? `AI${msg.model ? ` (${msg.model})` : ''}`
          : msg.author === 'INTERNAL_NOTE'
            ? 'NOTE'
            : 'STAFF'
    const body = escapeTelegramHtml(clipText(msg.body, 420))
    lines.push(
      `<b>${escapeTelegramHtml(label)}</b> <code>${escapeTelegramHtml(formatSgtTime(msg.createdAt))}</code>`,
      `<blockquote>${body}</blockquote>`,
    )
  }

  lines.push('<i>Swipe-reply to answer the agent, or start with /note for an internal note.</i>')

  const isClosed = c.status === 'RESOLVED' || c.status === 'CLOSED'
  const buttons: TelegramInlineButton[][] = [
    [
      { text: 'Refresh', callback_data: `case_refresh:${c.id}` },
      isClosed
        ? { text: 'Reopen', callback_data: `reopen:${c.id}` }
        : { text: 'Mark resolved', callback_data: `resolve:${c.id}` },
    ],
    [
      { text: 'Inbox', callback_data: 'inbox:needs:0' },
      { text: 'Open in Admin', url: adminSupportCaseUrl(c.id) },
    ],
  ]

  return {
    ok: true,
    caseId: c.id,
    payload: {
      text: lines.join('\n').slice(0, 4000),
      buttons,
    },
  }
}

async function handleReplyOrNote(
  target: TelegramTarget,
  caseQuery: string,
  kind: 'STAFF' | 'INTERNAL_NOTE',
  body: string,
) {
  const trimmedBody = body.trim()
  if (!trimmedBody) {
    await postTelegramMessage(
      target,
      kind === 'STAFF'
        ? 'Reply message cannot be empty.'
        : 'Internal note cannot be empty.',
    )
    return
  }

  const found = await resolveCaseByIdOrPrefix(caseQuery)
  if (found.kind !== 'found') {
    await sendCaseResolutionError(target, found.kind, caseQuery)
    return
  }

  const adminId = await resolveDefaultAdminStakeholderId()
  const res = await postSupportStaffReply(found.record.id, adminId, {
    body: trimmedBody,
    kind,
  })

  if (kind === 'STAFF') {
    await postTelegramMessage(
      target,
      `Sent staff reply to <b>${escapeTelegramHtml(res.agentName)}</b> (Case: <code>${escapeTelegramHtml(found.record.id)}</code>). Status: <b>${escapeTelegramHtml(res.status)}</b>.`,
      { parseMode: 'HTML', buttons: supportCaseButtons(found.record.id, false) },
    )
  } else {
    await postTelegramMessage(
      target,
      `Saved internal note on Case: <code>${escapeTelegramHtml(found.record.id)}</code> (${escapeTelegramHtml(res.agentName)}).`,
      {
        parseMode: 'HTML',
        buttons: supportCaseButtons(found.record.id, found.record.status === 'RESOLVED'),
      },
    )
  }
}

async function handleResolve(
  target: TelegramTarget,
  caseQuery: string,
  closingReply: string,
  editMessageId?: number,
  fromInboxList = false,
) {
  const found = await resolveCaseByIdOrPrefix(caseQuery)
  if (found.kind !== 'found') {
    await sendCaseResolutionError(target, found.kind, caseQuery)
    return
  }

  const trimmedReply = closingReply.trim()
  if (trimmedReply) {
    const adminId = await resolveDefaultAdminStakeholderId()
    const res = await postSupportStaffReply(found.record.id, adminId, {
      body: trimmedReply,
      kind: 'STAFF',
      nextStatus: 'RESOLVED',
    })
    await postTelegramMessage(
      target,
      `Sent closing reply to <b>${escapeTelegramHtml(res.agentName)}</b> and marked Case: <code>${escapeTelegramHtml(found.record.id)}</code> as <b>RESOLVED</b>.`,
      { parseMode: 'HTML', buttons: supportCaseButtons(found.record.id, true) },
    )
    return
  }

  const updated = await setSupportCaseStatus(found.record.id, { status: 'RESOLVED' })
  if (editMessageId && !fromInboxList) {
    const detail = await buildCaseDetailPayload(updated.id)
    if (detail.ok) {
      await editTelegramMessage(target, editMessageId, detail.payload.text, {
        parseMode: 'HTML',
        buttons: detail.payload.buttons,
      })
      return
    }
  }
  await postTelegramMessage(
    target,
    `Marked Case: <code>${escapeTelegramHtml(updated.id)}</code> (${escapeTelegramHtml(found.record.stakeholder.name)}) as <b>RESOLVED</b>.`,
    { parseMode: 'HTML', buttons: supportCaseButtons(updated.id, true) },
  )
}

async function handleReopen(
  target: TelegramTarget,
  caseQuery: string,
  editMessageId?: number,
  fromInboxList = false,
) {
  const found = await resolveCaseByIdOrPrefix(caseQuery)
  if (found.kind !== 'found') {
    await sendCaseResolutionError(target, found.kind, caseQuery)
    return
  }
  const updated = await setSupportCaseStatus(found.record.id, { status: 'OPEN' })
  if (editMessageId && !fromInboxList) {
    const detail = await buildCaseDetailPayload(updated.id)
    if (detail.ok) {
      await editTelegramMessage(target, editMessageId, detail.payload.text, {
        parseMode: 'HTML',
        buttons: detail.payload.buttons,
      })
      return
    }
  }
  await postTelegramMessage(
    target,
    `Reopened Case: <code>${escapeTelegramHtml(updated.id)}</code> (${escapeTelegramHtml(found.record.stakeholder.name)}). Status: <b>OPEN</b>.`,
    { parseMode: 'HTML', buttons: supportCaseButtons(updated.id, false) },
  )
}

function resolveReplyCommandTarget(
  args: string,
  repliedCaseId: string | null,
): { caseId: string; text: string } | null {
  if (repliedCaseId) {
    const { first, rest } = splitFirstToken(args)
    if (first && rest && (first === repliedCaseId || CUID_LIKE_RE.test(first))) {
      return { caseId: first, text: rest }
    }
    return { caseId: repliedCaseId, text: args.trim() }
  }
  const { first, rest } = splitFirstToken(args)
  if (!first) return null
  return { caseId: first, text: rest }
}

async function renderPayloadReply(
  target: TelegramTarget,
  payload: RenderedTelegramPayload,
  editMessageId?: number,
) {
  if (editMessageId) {
    await editTelegramMessage(target, editMessageId, payload.text, {
      parseMode: 'HTML',
      buttons: payload.buttons,
    })
  } else {
    await postTelegramMessage(target, payload.text, {
      parseMode: 'HTML',
      buttons: payload.buttons,
    })
  }
}

async function handleCallbackQuery(target: TelegramTarget, cb: TelegramCallbackQuery) {
  if (!isAuthorizedTelegramActor(cb.message?.chat?.id, cb.from.id)) {
    return { handled: false, reason: 'unauthorized' as const }
  }

  const data = cb.data?.trim() ?? ''
  const msgId = cb.message?.message_id
  const msgText = cb.message?.text ?? ''
  const fromInboxList = msgText.startsWith('Support Inbox') || msgText.startsWith('Recent Support')

  if (data === 'inbox' || data.startsWith('inbox:')) {
    const [, rawFilter, rawPage] = data.split(':')
    const filter = normalizeInboxFilter(rawFilter)
    const page = Number.parseInt(rawPage ?? '0', 10) || 0
    await renderPayloadReply(target, await buildInboxPayload(filter, page), msgId)
    await answerTelegramCallback(target, cb.id, 'Inbox updated')
    return { handled: true, action: 'inbox' }
  }

  if (data === 'recent:refresh') {
    await renderPayloadReply(target, await buildRecentPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Refreshed')
    return { handled: true, action: 'recent' }
  }

  if (data === 'stats:refresh') {
    await renderPayloadReply(target, await buildStatsPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Stats refreshed')
    return { handled: true, action: 'stats' }
  }

  if (data === 'errors:refresh') {
    await renderPayloadReply(target, await buildErrorsPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Errors refreshed')
    return { handled: true, action: 'errors' }
  }

  if (data === 'brief:refresh') {
    await renderPayloadReply(target, await buildBriefPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Refreshed')
    return { handled: true, action: 'brief' }
  }

  if (data === 'brief:generate') {
    const adminId = await resolveDefaultAdminStakeholderId()
    await runAdminAiReview({ periodDays: 7, createdById: adminId, notifyTelegram: false })
    await renderPayloadReply(target, await buildBriefPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Fresh brief ready')
    return { handled: true, action: 'brief_generate' }
  }

  if (data === 'sla:refresh') {
    await renderPayloadReply(target, await buildSlaPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'SLA refreshed')
    return { handled: true, action: 'sla' }
  }

  if (data === 'sla:run') {
    const res = await checkSupportSlaAndAlert(new Date(), { force: true })
    await renderPayloadReply(target, await buildSlaPayload(), msgId)
    await answerTelegramCallback(
      target,
      cb.id,
      `Checked ${res.checked}: ${res.alerted4h + res.alerted24h} alerted`,
    )
    return { handled: true, action: 'sla_run' }
  }

  if (data === 'health:refresh') {
    await renderPayloadReply(target, await buildHealthPayload(), msgId)
    await answerTelegramCallback(target, cb.id, 'Health refreshed')
    return { handled: true, action: 'health' }
  }

  if (data === 'health:sync') {
    const sync = await syncTelegramBotWebhook({ dropPending: false })
    await renderPayloadReply(target, await buildHealthPayload(), msgId)
    await answerTelegramCallback(
      target,
      cb.id,
      sync.ok ? 'Webhook & 9 commands synced' : 'Sync failed',
    )
    return { handled: true, action: 'health_sync' }
  }

  if (data === 'health:ping') {
    await postTelegramMessage(target, '<b>Diagnostic Pong</b>\nBot is connected and responsive.', {
      parseMode: 'HTML',
    })
    await answerTelegramCallback(target, cb.id, 'Test ping sent')
    return { handled: true, action: 'health_ping' }
  }

  if (data.startsWith('case:') || data.startsWith('case_refresh:')) {
    const isRefresh = data.startsWith('case_refresh:')
    const caseId = data.slice(isRefresh ? 'case_refresh:'.length : 'case:'.length)
    const built = await buildCaseDetailPayload(caseId)
    if (!built.ok) {
      await sendCaseResolutionError(target, built.kind, caseId)
    } else {
      await renderPayloadReply(target, built.payload, isRefresh ? msgId : undefined)
    }
    await answerTelegramCallback(target, cb.id)
    return { handled: true, action: 'case' }
  }

  if (data.startsWith('resolve:')) {
    const caseId = data.slice('resolve:'.length)
    await handleResolve(target, caseId, '', msgId, fromInboxList)
    if (fromInboxList && msgId) {
      await renderPayloadReply(target, await buildInboxPayload('needs', 0), msgId)
    }
    await answerTelegramCallback(target, cb.id, 'Marked resolved')
    return { handled: true, action: 'resolve' }
  }

  if (data.startsWith('reopen:')) {
    const caseId = data.slice('reopen:'.length)
    await handleReopen(target, caseId, msgId, fromInboxList)
    if (fromInboxList && msgId) {
      await renderPayloadReply(target, await buildInboxPayload('needs', 0), msgId)
    }
    await answerTelegramCallback(target, cb.id, 'Case reopened')
    return { handled: true, action: 'reopen' }
  }

  await answerTelegramCallback(target, cb.id)
  return { handled: false, reason: 'unknown_callback' as const }
}

async function handleIncomingMessage(target: TelegramTarget, msg: TelegramMessage) {
  if (!isAuthorizedTelegramActor(msg.chat?.id, msg.from?.id)) {
    return { handled: false, reason: 'unauthorized' as const }
  }

  const text = msg.text?.trim()
  if (!text) {
    return { handled: false, reason: 'no_text' as const }
  }

  const repliedCaseId = msg.reply_to_message?.from?.is_bot
    ? extractCaseIdFromText(msg.reply_to_message.text ?? msg.reply_to_message.caption)
    : null

  const cmd = parseTelegramCommand(text)
  if (cmd) {
    switch (cmd.command) {
      case 'start':
      case 'help':
        await renderPayloadReply(target, buildHelpPayload())
        return { handled: true, action: 'help' }
      case 'inbox':
      case 'open': {
        const requested = normalizeInboxFilter(cmd.args.split(/\s+/)[0]?.toLowerCase())
        await renderPayloadReply(target, await buildInboxPayload(requested, 0))
        return { handled: true, action: 'inbox' }
      }
      case 'recent':
        await renderPayloadReply(target, await buildRecentPayload())
        return { handled: true, action: 'recent' }
      case 'stats':
        await renderPayloadReply(target, await buildStatsPayload())
        return { handled: true, action: 'stats' }
      case 'errors':
        await renderPayloadReply(target, await buildErrorsPayload())
        return { handled: true, action: 'errors' }
      case 'brief':
        await renderPayloadReply(target, await buildBriefPayload())
        return { handled: true, action: 'brief' }
      case 'sla':
        await renderPayloadReply(target, await buildSlaPayload())
        return { handled: true, action: 'sla' }
      case 'health':
        await renderPayloadReply(target, await buildHealthPayload())
        return { handled: true, action: 'health' }
      case 'case': {
        const query = cmd.args || repliedCaseId || ''
        if (!query) {
          await postTelegramMessage(
            target,
            'Usage: <code>/case &lt;caseId&gt;</code> (or swipe-reply to any bot alert with <code>/case</code>).',
            { parseMode: 'HTML' },
          )
          return { handled: true, action: 'usage' }
        }
        const built = await buildCaseDetailPayload(query)
        if (!built.ok) {
          await sendCaseResolutionError(target, built.kind, query)
        } else {
          await renderPayloadReply(target, built.payload)
        }
        return { handled: true, action: 'case' }
      }
      case 'reply': {
        const parsed = resolveReplyCommandTarget(cmd.args, repliedCaseId)
        if (!parsed || !parsed.text) {
          await postTelegramMessage(
            target,
            'Usage: <code>/reply &lt;caseId&gt; &lt;message&gt;</code> (or swipe-reply directly to any alert).',
            { parseMode: 'HTML' },
          )
          return { handled: true, action: 'usage' }
        }
        await handleReplyOrNote(target, parsed.caseId, 'STAFF', parsed.text)
        return { handled: true, action: 'reply' }
      }
      case 'note': {
        const parsed = resolveReplyCommandTarget(cmd.args, repliedCaseId)
        if (!parsed || !parsed.text) {
          await postTelegramMessage(
            target,
            'Usage: <code>/note &lt;caseId&gt; &lt;internal note&gt;</code> (or swipe-reply with <code>/note ...</code>).',
            { parseMode: 'HTML' },
          )
          return { handled: true, action: 'usage' }
        }
        await handleReplyOrNote(target, parsed.caseId, 'INTERNAL_NOTE', parsed.text)
        return { handled: true, action: 'note' }
      }
      case 'resolve': {
        if (repliedCaseId) {
          const { first, rest } = splitFirstToken(cmd.args)
          const caseId =
            first && (first === repliedCaseId || CUID_LIKE_RE.test(first)) ? first : repliedCaseId
          const closing =
            first && (first === repliedCaseId || CUID_LIKE_RE.test(first)) ? rest : cmd.args
          await handleResolve(target, caseId, closing)
          return { handled: true, action: 'resolve' }
        }
        const { first, rest } = splitFirstToken(cmd.args)
        if (!first) {
          await postTelegramMessage(
            target,
            'Usage: <code>/resolve &lt;caseId&gt; [optional closing reply]</code>',
            { parseMode: 'HTML' },
          )
          return { handled: true, action: 'usage' }
        }
        await handleResolve(target, first, rest)
        return { handled: true, action: 'resolve' }
      }
      case 'reopen': {
        const query = cmd.args || repliedCaseId || ''
        if (!query) {
          await postTelegramMessage(
            target,
            'Usage: <code>/reopen &lt;caseId&gt;</code> (or swipe-reply with <code>/reopen</code>).',
            { parseMode: 'HTML' },
          )
          return { handled: true, action: 'usage' }
        }
        await handleReopen(target, query)
        return { handled: true, action: 'reopen' }
      }
      default:
        await postTelegramMessage(
          target,
          'Unknown command. Use /inbox, /recent, /stats, /errors, /brief, /sla, /health, or /help.',
        )
        return { handled: true, action: 'unknown_command' }
    }
  }

  if (repliedCaseId) {
    await handleReplyOrNote(target, repliedCaseId, 'STAFF', text)
    return { handled: true, action: 'reply_inline' }
  }

  await postTelegramMessage(
    target,
    'Swipe-reply directly to any support alert or /case thread to message that agent, or use /inbox, /stats, /sla, /health, /help.',
  )
  return { handled: true, action: 'hint' }
}

/**
 * Processes an authenticated Telegram support bot webhook update.
 */
export async function handleTelegramSupportUpdate(update: TelegramUpdate) {
  const target = supportWebhookBotTarget()
  if (!target) {
    return { handled: false, reason: 'bot_not_configured' as const }
  }

  if (update.callback_query) {
    return handleCallbackQuery(target, update.callback_query)
  }

  if (update.message) {
    return handleIncomingMessage(target, update.message)
  }

  return { handled: false, reason: 'ignored_update' as const }
}
