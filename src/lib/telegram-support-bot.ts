import { createHash, timingSafeEqual } from 'node:crypto'
import { db } from '@/lib/db'
import { collectAnonymizedMetricsForReview } from '@/lib/admin-analytics'
import { stagingUsageForActor } from '@/lib/marketing-media'
import { postSupportStaffReply, setSupportCaseStatus } from '@/lib/support'
import {
  adminSupportCaseUrl,
  answerTelegramCallback,
  appOrigin,
  postTelegramMessage,
  supportCaseButtons,
  type TelegramInlineButton,
  type TelegramTarget,
} from '@/lib/support-alerts'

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

const CUID_LIKE_RE = /^c[a-z0-9]{20,30}$/i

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
  const text =
    kind === 'ambiguous'
      ? `Multiple cases match "${query}". Please pass the full Case ID.`
      : `Could not find support case "${query}". Try /inbox or /recent.`
  await postTelegramMessage(target, text)
}

async function sendHelp(target: TelegramTarget) {
  const inboxUrl = `${appOrigin()}/admin/support`
  const text = [
    'Kivilo Support Bot commands',
    '/inbox : Show escalated cases needing staff reply',
    '/recent : Show latest 8 cases (including AI handled)',
    '/stats : Show 7-day support, funnel, and marketing summary',
    '/case <id> : View full message thread (or reply to a bot alert with /case)',
    '/reply <id> <text> : Send a staff reply (or simply reply directly to any bot alert)',
    '/note <id> <text> : Save an internal staff note (hidden from agent)',
    '/resolve <id> [reply] : Mark resolved (with optional closing reply)',
    '/reopen <id> : Reopen a resolved/closed case',
  ].join('\n')
  await postTelegramMessage(target, text, {
    buttons: [[{ text: 'Open Support Inbox', url: inboxUrl }]],
  })
}

async function sendInbox(target: TelegramTarget, now = new Date()) {
  const [cases, waitingOpenCount, totalNeedsReply] = await Promise.all([
    db.supportCase.findMany({
      where: {
        status: { in: ['OPEN', 'PENDING'] },
        assistantHandedOffAt: { not: null },
      },
      orderBy: [{ urgent: 'desc' }, { updatedAt: 'desc' }],
      take: 10,
      include: { stakeholder: { select: { name: true, email: true } } },
    }),
    db.supportCase.count({
      where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    }),
    db.supportCase.count({
      where: { status: { in: ['OPEN', 'PENDING'] }, assistantHandedOffAt: { not: null } },
    }),
  ])

  const inboxUrl = `${appOrigin()}/admin/support`
  if (cases.length === 0) {
    await postTelegramMessage(
      target,
      'Support Inbox is clear: 0 escalated OPEN or PENDING cases.',
      { buttons: [[{ text: 'Open Support Inbox', url: inboxUrl }]] },
    )
    return
  }

  const lines = [
    `Support Inbox: ${waitingOpenCount} OPEN awaiting reply (${totalNeedsReply} total escalated OPEN/PENDING)`,
    '',
  ]
  for (const c of cases) {
    const flag = c.urgent ? 'URGENT ' : ''
    const who = c.stakeholder.email ? `${c.stakeholder.name} (${c.stakeholder.email})` : c.stakeholder.name
    const reason = c.handoffReason ?? 'escalated'
    lines.push(
      `${flag}[${c.status}] ${c.id.slice(0, 8)} · ${who}`,
      `  ${c.subject} (${reason}, ${formatAge(c.lastCustomerAt, now)})`,
    )
  }

  const buttons: TelegramInlineButton[][] = cases.slice(0, 3).map((c) => [
    { text: `View ${c.id.slice(0, 8)}`, callback_data: `case:${c.id}` },
    { text: `Resolve ${c.id.slice(0, 8)}`, callback_data: `resolve:${c.id}` },
  ])
  buttons.push([{ text: 'Open Support Inbox', url: inboxUrl }])

  await postTelegramMessage(target, lines.join('\n').slice(0, 4000), { buttons })
}

async function sendRecent(target: TelegramTarget, now = new Date()) {
  const cases = await db.supportCase.findMany({
    orderBy: { updatedAt: 'desc' },
    take: 8,
    include: { stakeholder: { select: { name: true, email: true } } },
  })
  const inboxUrl = `${appOrigin()}/admin/support`
  if (cases.length === 0) {
    await postTelegramMessage(target, 'No support cases yet.', {
      buttons: [[{ text: 'Open Support Inbox', url: inboxUrl }]],
    })
    return
  }

  const lines = ['Recent support cases:', '']
  for (const c of cases) {
    const tag = c.assistantHandedOffAt ? 'Staff' : 'AI'
    const who = c.stakeholder.email ?? c.stakeholder.name
    lines.push(
      `[${c.status}/${tag}] ${c.id.slice(0, 8)} · ${who} (${formatAge(c.updatedAt, now)})`,
      `  ${c.subject}`,
    )
  }

  const buttons: TelegramInlineButton[][] = cases.slice(0, 3).map((c) => [
    { text: `View ${c.id.slice(0, 8)}`, callback_data: `case:${c.id}` },
  ])
  buttons.push([{ text: 'Open Support Inbox', url: inboxUrl }])

  await postTelegramMessage(target, lines.join('\n').slice(0, 4000), { buttons })
}

async function sendStats(target: TelegramTarget) {
  const m = await collectAnonymizedMetricsForReview(7)
  const adminUrl = `${appOrigin()}/admin`
  const topErrs =
    m.topErrors7d.length > 0
      ? m.topErrors7d
          .slice(0, 3)
          .map((e) => `- ${e.source}: ${e.name} (${e.count})`)
          .join('\n')
      : '- None in last 7d'

  const text = [
    `Kivilo 7d Ops Snapshot (${formatSgtTime(new Date(m.generatedAt))})`,
    '',
    `Support: ${m.support.needsStaffReply} needs staff | ${m.support.openCases} open | ${m.support.pendingCases} pending | ${m.support.aiSelfServeRatePct}% AI self-serve (30d)`,
    `Accounts: ${m.usage.activeUsers7d} active 7d | ${m.usage.activeUsers30d} active 30d`,
    `Inspections 30d: ${m.funnel30d.inspectionsCreated} created -> ${m.funnel30d.withCaptures} captured -> ${m.funnel30d.reviewed} reviewed -> ${m.funnel30d.sent} sent -> ${m.funnel30d.completed} signed`,
    `Marketing: ${m.marketing.stagedTotal} AI staged | ${m.marketing.publishedListings} live listings | ${m.marketing.listingEnquiries30d} enquiries (30d)`,
    '',
    'Top errors (7d):',
    topErrs,
  ]
    .join('\n')
    .slice(0, 4000)

  await postTelegramMessage(target, text, {
    buttons: [[{ text: 'Open Admin Overview', url: adminUrl }]],
  })
}

async function sendCaseDetail(target: TelegramTarget, query: string) {
  const found = await resolveCaseByIdOrPrefix(query)
  if (found.kind !== 'found') {
    await sendCaseResolutionError(target, found.kind, query)
    return
  }

  const c = found.record
  const [usage, messages] = await Promise.all([
    stagingUsageForActor(c.stakeholderId, null).catch(() => null),
    db.supportMessage.findMany({
      where: { caseId: c.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { author: true, body: true, model: true, createdAt: true },
    }),
  ])

  const plan = usage?.unlimited ? 'UNLIMITED' : (usage?.plan ?? 'FREE')
  const sender = c.stakeholder.email
    ? `${c.stakeholder.name} (${c.stakeholder.email})`
    : c.stakeholder.name
  const ordered = [...messages].reverse()

  const header = [
    `Case: ${c.id}`,
    `Agent: ${sender} | Plan: ${plan} | Country: ${c.stakeholder.country ?? 'SG'} | Source: ${c.source}`,
    `Status: ${c.status}${c.urgent ? ' | URGENT' : ''}${c.handoffReason ? ` | Reason: ${c.handoffReason}` : ''}`,
    `Subject: ${c.subject}`,
    '',
  ]

  const msgLines = ordered.map((msg) => {
    const label =
      msg.author === 'CUSTOMER'
        ? 'AGENT'
        : msg.author === 'ASSISTANT'
          ? `AI${msg.model ? ` (${msg.model})` : ''}`
          : msg.author === 'INTERNAL_NOTE'
            ? 'NOTE'
            : 'STAFF'
    return `[${label}] ${formatSgtTime(msg.createdAt)}\n${msg.body.trim().slice(0, 500)}`
  })

  const footer = [
    '',
    adminSupportCaseUrl(c.id),
    'Reply to this message to answer the agent, or start with /note for an internal note.',
  ]

  const fullText = [...header, ...msgLines, ...footer].join('\n').slice(0, 4000)
  const isClosed = c.status === 'RESOLVED' || c.status === 'CLOSED'
  await postTelegramMessage(target, fullText, {
    buttons: supportCaseButtons(c.id, isClosed),
  })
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
      `Sent staff reply to ${res.agentName} (Case: ${found.record.id}). Status: ${res.status}.`,
      { buttons: supportCaseButtons(found.record.id, false) },
    )
  } else {
    await postTelegramMessage(
      target,
      `Saved internal note on Case: ${found.record.id} (${res.agentName}).`,
      { buttons: supportCaseButtons(found.record.id, found.record.status === 'RESOLVED') },
    )
  }
}

async function handleResolve(target: TelegramTarget, caseQuery: string, closingReply: string) {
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
      `Sent closing reply to ${res.agentName} and marked Case: ${found.record.id} as RESOLVED.`,
      { buttons: supportCaseButtons(found.record.id, true) },
    )
    return
  }

  const updated = await setSupportCaseStatus(found.record.id, { status: 'RESOLVED' })
  await postTelegramMessage(
    target,
    `Marked Case: ${updated.id} (${found.record.stakeholder.name}) as RESOLVED.`,
    { buttons: supportCaseButtons(updated.id, true) },
  )
}

async function handleReopen(target: TelegramTarget, caseQuery: string) {
  const found = await resolveCaseByIdOrPrefix(caseQuery)
  if (found.kind !== 'found') {
    await sendCaseResolutionError(target, found.kind, caseQuery)
    return
  }
  const updated = await setSupportCaseStatus(found.record.id, { status: 'OPEN' })
  await postTelegramMessage(
    target,
    `Reopened Case: ${updated.id} (${found.record.stakeholder.name}). Status: OPEN.`,
    { buttons: supportCaseButtons(updated.id, false) },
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

async function handleCallbackQuery(target: TelegramTarget, cb: TelegramCallbackQuery) {
  if (!isAuthorizedTelegramActor(cb.message?.chat?.id, cb.from.id)) {
    return { handled: false, reason: 'unauthorized' as const }
  }

  const data = cb.data?.trim() ?? ''
  if (data === 'inbox') {
    await sendInbox(target)
    await answerTelegramCallback(target, cb.id, 'Inbox refreshed')
    return { handled: true, action: 'inbox' }
  }

  if (data.startsWith('case:')) {
    const caseId = data.slice('case:'.length)
    await sendCaseDetail(target, caseId)
    await answerTelegramCallback(target, cb.id)
    return { handled: true, action: 'case' }
  }

  if (data.startsWith('resolve:')) {
    const caseId = data.slice('resolve:'.length)
    await handleResolve(target, caseId, '')
    await answerTelegramCallback(target, cb.id, 'Marked resolved')
    return { handled: true, action: 'resolve' }
  }

  if (data.startsWith('reopen:')) {
    const caseId = data.slice('reopen:'.length)
    await handleReopen(target, caseId)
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
        await sendHelp(target)
        return { handled: true, action: 'help' }
      case 'inbox':
      case 'open':
        await sendInbox(target)
        return { handled: true, action: 'inbox' }
      case 'recent':
        await sendRecent(target)
        return { handled: true, action: 'recent' }
      case 'stats':
        await sendStats(target)
        return { handled: true, action: 'stats' }
      case 'case': {
        const query = cmd.args || repliedCaseId || ''
        if (!query) {
          await postTelegramMessage(target, 'Usage: /case <caseId> (or reply to a bot alert with /case).')
          return { handled: true, action: 'usage' }
        }
        await sendCaseDetail(target, query)
        return { handled: true, action: 'case' }
      }
      case 'reply': {
        const parsed = resolveReplyCommandTarget(cmd.args, repliedCaseId)
        if (!parsed || !parsed.text) {
          await postTelegramMessage(
            target,
            'Usage: /reply <caseId> <message> (or reply directly to an alert with your message).',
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
            'Usage: /note <caseId> <internal note> (or reply to an alert with /note <internal note>).',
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
          await postTelegramMessage(target, 'Usage: /resolve <caseId> [optional closing reply]')
          return { handled: true, action: 'usage' }
        }
        await handleResolve(target, first, rest)
        return { handled: true, action: 'resolve' }
      }
      case 'reopen': {
        const query = cmd.args || repliedCaseId || ''
        if (!query) {
          await postTelegramMessage(target, 'Usage: /reopen <caseId> (or reply to a bot alert with /reopen).')
          return { handled: true, action: 'usage' }
        }
        await handleReopen(target, query)
        return { handled: true, action: 'reopen' }
      }
      default:
        await postTelegramMessage(
          target,
          'Unknown command. Use /inbox, /recent, /stats, /case, /resolve, or /help.',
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
    'Reply directly to any support alert or /case thread to answer that agent, or use /inbox, /recent, /stats, /help.',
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
