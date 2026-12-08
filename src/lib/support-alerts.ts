import { Resend } from 'resend'

export type SupportAlertPayload = {
  heading: string
  caseId: string
  agentName: string
  agentEmail?: string | null
  excerpt: string
  reason?: string | null
  urgent?: boolean
}

export type SupportAiLogPayload = {
  caseId: string
  agentName: string
  agentEmail?: string | null
  customerExcerpt: string
  assistantReply: string
  model?: string | null
}

export type TelegramTarget = {
  token: string
  chatId: string
}

export type TelegramInlineButton = {
  text: string
  url?: string
  callback_data?: string
}

export type TelegramSendResult = {
  ok: boolean
  messageId?: number
  status?: number
  description?: string
  unchanged?: boolean
}

export function escapeTelegramHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function clipText(input: string, maxLen: number): string {
  const trimmed = input.trim()
  if (trimmed.length <= maxLen) return trimmed
  if (maxLen <= 3) return trimmed.slice(0, maxLen)
  return `${trimmed.slice(0, maxLen - 3).trimEnd()}...`
}

function stripTelegramHtmlTags(html: string): string {
  return html
    .replace(/<\/?(?:b|strong|i|em|u|s|code|pre|blockquote|a)[^>]*>/gi, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

export function isProdAlertsEnabled(): boolean {
  if (process.env.VITEST) return false
  if (process.env.KIVILO_ENABLE_ALERTS === 'false') return false
  if (process.env.KIVILO_ENABLE_ALERTS === 'true') return true
  return process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production'
}

export function isSupportAiLogEnabled(): boolean {
  const raw = process.env.TELEGRAM_SUPPORT_LOG_AI?.trim().toLowerCase()
  return raw !== 'false' && raw !== '0'
}

export function supportTelegramTarget(): TelegramTarget | null {
  const supportToken = process.env.TELEGRAM_SUPPORT_BOT_TOKEN?.trim()
  const supportChat = process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim()
  if (supportToken && supportChat) {
    return { token: supportToken, chatId: supportChat }
  }
  const opsToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const opsChat = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim()
  if (opsToken && opsChat) {
    return { token: opsToken, chatId: opsChat }
  }
  return null
}

export function appOrigin(): string {
  return (process.env.KIVILO_APP_URL?.trim() || 'https://my.kivilo.app').replace(/\/$/u, '')
}

export function adminSupportCaseUrl(caseId: string): string {
  return `${appOrigin()}/admin/support?case=${encodeURIComponent(caseId)}`
}

export function supportCaseButtons(caseId: string, resolved = false): TelegramInlineButton[][] {
  return [
    [
      { text: 'View thread', callback_data: `case:${caseId}` },
      resolved
        ? { text: 'Reopen', callback_data: `reopen:${caseId}` }
        : { text: 'Mark resolved', callback_data: `resolve:${caseId}` },
    ],
    [{ text: 'Open in Admin', url: adminSupportCaseUrl(caseId) }],
  ]
}

export function formatSupportTelegramText(payload: SupportAlertPayload): { text: string; url: string } {
  const url = adminSupportCaseUrl(payload.caseId)
  const sender = payload.agentEmail
    ? `${payload.agentName} (${payload.agentEmail})`
    : payload.agentName
  const title = payload.urgent ? `URGENT ${payload.heading}` : payload.heading
  const snippet = escapeTelegramHtml(clipText(payload.excerpt, 600))
  const text = [
    `<b>${escapeTelegramHtml(title)}</b>`,
    `Case: <code>${escapeTelegramHtml(payload.caseId)}</code>`,
    `From: <b>${escapeTelegramHtml(sender)}</b>`,
    payload.reason ? `Reason: <code>${escapeTelegramHtml(payload.reason)}</code>` : '',
    snippet ? `<blockquote>${snippet}</blockquote>` : '',
    '<i>Swipe-reply to answer the agent, or start with /note for an internal note.</i>',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000)
  return { text, url }
}

export function formatSupportAiLogText(payload: SupportAiLogPayload): { text: string; url: string } {
  const url = adminSupportCaseUrl(payload.caseId)
  const sender = payload.agentEmail
    ? `${payload.agentName} (${payload.agentEmail})`
    : payload.agentName
  const customerSnippet = escapeTelegramHtml(clipText(payload.customerExcerpt, 400))
  const aiLabel = payload.model ? `Kivilo AI (${payload.model})` : 'Kivilo AI'
  const aiSnippet = escapeTelegramHtml(clipText(payload.assistantReply, 600))
  const text = [
    '<b>Support: AI handled</b>',
    `Case: <code>${escapeTelegramHtml(payload.caseId)}</code>`,
    `From: <b>${escapeTelegramHtml(sender)}</b>`,
    '',
    `<b>Agent</b>\n<blockquote>${customerSnippet}</blockquote>`,
    `<b>${escapeTelegramHtml(aiLabel)}</b>\n<blockquote>${aiSnippet}</blockquote>`,
    '<i>Swipe-reply to take over and message the agent directly.</i>',
  ]
    .join('\n')
    .slice(0, 4000)
  return { text, url }
}

async function callTelegramApi(
  target: TelegramTarget,
  method: string,
  body: Record<string, unknown>,
): Promise<TelegramSendResult> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${target.token}/${method}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    })
    const parsed = (await response.json().catch(() => null)) as {
      ok?: boolean
      description?: string
      result?: { message_id?: number } | boolean
    } | null

    if (!response.ok || parsed?.ok === false) {
      const description = parsed?.description ?? `HTTP ${response.status}`
      if (
        method === 'editMessageText' &&
        response.status === 400 &&
        description.toLowerCase().includes('message is not modified')
      ) {
        return { ok: true, status: response.status, unchanged: true }
      }
      return { ok: false, status: response.status, description }
    }

    const messageId =
      parsed?.result && typeof parsed.result === 'object' && 'message_id' in parsed.result
        ? parsed.result.message_id
        : undefined
    return { ok: true, status: response.status, messageId }
  } catch (error) {
    return {
      ok: false,
      description: error instanceof Error ? error.name : 'network_error',
    }
  }
}

async function callTelegramWithHtmlFallback(
  target: TelegramTarget,
  method: 'sendMessage' | 'editMessageText',
  basePayload: Record<string, unknown>,
  rawText: string,
  parseMode?: 'HTML',
): Promise<TelegramSendResult> {
  const payload: Record<string, unknown> = {
    ...basePayload,
    text: rawText.slice(0, 4000),
    disable_web_page_preview: true,
    ...(parseMode ? { parse_mode: parseMode } : {}),
  }

  let result = await callTelegramApi(target, method, payload)
  if (
    !result.ok &&
    parseMode === 'HTML' &&
    result.status === 400 &&
    result.description?.toLowerCase().includes('parse')
  ) {
    console.error(`Telegram HTML parse fallback on ${method}:`, result.description)
    const fallbackPayload: Record<string, unknown> = {
      ...basePayload,
      text: stripTelegramHtmlTags(rawText).slice(0, 4000),
      disable_web_page_preview: true,
    }
    result = await callTelegramApi(target, method, fallbackPayload)
  }

  if (!result.ok) {
    console.error(`Telegram ${method} failed:`, result.status ?? '', result.description ?? '')
  }
  return result
}

export async function sendTelegramMessage(
  target: TelegramTarget,
  text: string,
  options?: {
    buttons?: TelegramInlineButton[][]
    disableNotification?: boolean
    parseMode?: 'HTML'
  },
): Promise<TelegramSendResult> {
  return callTelegramWithHtmlFallback(
    target,
    'sendMessage',
    {
      chat_id: target.chatId,
      ...(options?.disableNotification !== undefined
        ? { disable_notification: options.disableNotification }
        : {}),
      ...(options?.buttons?.length
        ? { reply_markup: { inline_keyboard: options.buttons } }
        : {}),
    },
    text,
    options?.parseMode,
  )
}

export async function postTelegramMessage(
  target: TelegramTarget,
  text: string,
  options?: {
    buttons?: TelegramInlineButton[][]
    disableNotification?: boolean
    parseMode?: 'HTML'
  },
): Promise<boolean> {
  const res = await sendTelegramMessage(target, text, options)
  return res.ok
}

export async function editTelegramMessage(
  target: TelegramTarget,
  messageId: number,
  text: string,
  options?: {
    buttons?: TelegramInlineButton[][]
    parseMode?: 'HTML'
  },
): Promise<TelegramSendResult> {
  return callTelegramWithHtmlFallback(
    target,
    'editMessageText',
    {
      chat_id: target.chatId,
      message_id: messageId,
      ...(options?.buttons?.length
        ? { reply_markup: { inline_keyboard: options.buttons } }
        : {}),
    },
    text,
    options?.parseMode,
  )
}

export async function answerTelegramCallback(
  target: TelegramTarget,
  callbackQueryId: string,
  text?: string,
): Promise<boolean> {
  const res = await callTelegramApi(target, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text: text.slice(0, 180) } : {}),
  })
  if (!res.ok) {
    console.error('Telegram answerCallbackQuery failed:', res.status ?? '', res.description ?? '')
  }
  return res.ok
}

async function sendOwnerAlertEmail(subject: string, text: string): Promise<boolean> {
  const to = process.env.ERROR_ALERT_TO?.trim()
  const key = process.env.RESEND_API_KEY?.trim()
  const from = process.env.RESEND_FROM_EMAIL?.trim()
  if (!to || !key || !from) return false
  const resend = new Resend(key)
  const { error } = await resend.emails.send({ from, to, subject, text })
  return !error
}

/**
 * Alerts the owner on Telegram (when TELEGRAM_SUPPORT_BOT_TOKEN/TELEGRAM_SUPPORT_CHAT_ID
 * or ops Telegram env vars are set), with automatic Resend fallback to ERROR_ALERT_TO
 * so support escalations never vanish silently.
 */
export async function sendSupportOwnerPing(payload: SupportAlertPayload): Promise<boolean> {
  if (!isProdAlertsEnabled()) return true
  const { text, url } = formatSupportTelegramText(payload)
  const target = supportTelegramTarget()
  if (target) {
    const ok = await postTelegramMessage(target, text, {
      parseMode: 'HTML',
      buttons: supportCaseButtons(payload.caseId),
    })
    if (ok) return true
  }
  try {
    return await sendOwnerAlertEmail(
      payload.urgent ? `URGENT ${payload.heading}` : payload.heading,
      `${stripTelegramHtmlTags(text)}\n\n${url}`,
    )
  } catch (error) {
    console.error('Support email ping failed:', error instanceof Error ? error.message : 'unknown')
    return false
  }
}

/**
 * Sends a silent Telegram audit entry when Kivilo AI replies without escalation.
 * Disabled when TELEGRAM_SUPPORT_LOG_AI is false/0; never falls back to email.
 */
export async function sendSupportAiHandledLog(payload: SupportAiLogPayload): Promise<void> {
  if (!isProdAlertsEnabled() || !isSupportAiLogEnabled()) return
  const target = supportTelegramTarget()
  if (!target) return
  const { text } = formatSupportAiLogText(payload)
  await postTelegramMessage(target, text, {
    parseMode: 'HTML',
    disableNotification: true,
    buttons: supportCaseButtons(payload.caseId),
  })
}

export async function sendOpsDigestAlert(summaryText: string): Promise<void> {
  if (!isProdAlertsEnabled()) return
  const opsToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || process.env.TELEGRAM_SUPPORT_BOT_TOKEN?.trim()
  const opsChat = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim()
  const url = `${appOrigin()}/admin`
  if (opsToken && opsChat) {
    const safeHtml = `<b>Kivilo Daily AI Product &amp; Support Brief</b>\n\n${escapeTelegramHtml(clipText(summaryText, 3600))}`
    const ok = await postTelegramMessage(
      { token: opsToken, chatId: opsChat },
      safeHtml,
      {
        parseMode: 'HTML',
        buttons: [[{ text: 'Open Admin Insights', url }]],
      },
    )
    if (ok) return
  }
  try {
    await sendOwnerAlertEmail('Kivilo daily AI product & support brief', `${summaryText}\n\n${url}`)
  } catch (error) {
    console.error('Ops digest email failed:', error instanceof Error ? error.message : 'unknown')
  }
}

export async function sendAccountDeletionAlert(payload: {
  requestId: string
  stakeholderName: string
  stakeholderEmail: string | null
  dueAt: Date
}): Promise<void> {
  if (!isProdAlertsEnabled()) return
  const accountLabel = payload.stakeholderEmail
    ? `${payload.stakeholderName} (${payload.stakeholderEmail})`
    : payload.stakeholderName
  const dueDate = payload.dueAt.toISOString().slice(0, 10)
  const text = [
    '<b>Account deletion requested</b>',
    `Request: <code>${escapeTelegramHtml(payload.requestId)}</code>`,
    `Account: <b>${escapeTelegramHtml(accountLabel)}</b>`,
    `Due by: <code>${escapeTelegramHtml(dueDate)}</code>`,
    '<i>Run scripts/fulfill-account-deletion.ts before the due date.</i>',
  ].join('\n')

  const target = supportTelegramTarget()
  if (target) {
    const ok = await postTelegramMessage(target, text, { parseMode: 'HTML' })
    if (ok) return
  }

  try {
    await sendOwnerAlertEmail('Account deletion requested', stripTelegramHtmlTags(text))
  } catch (error) {
    console.error('Account deletion alert failed:', error instanceof Error ? error.message : 'unknown')
  }
}
