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
  const snippet = payload.excerpt.trim().slice(0, 600)
  const text = [
    payload.urgent ? `URGENT ${payload.heading}` : payload.heading,
    `Case: ${payload.caseId}`,
    `From: ${sender}`,
    payload.reason ? `Reason: ${payload.reason}` : '',
    snippet,
    url,
    'Reply to this message to answer the agent, or start with /note for an internal note.',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 4000)
  return { text, url }
}

export function formatSupportAiLogText(payload: SupportAiLogPayload): { text: string; url: string } {
  const url = adminSupportCaseUrl(payload.caseId)
  const sender = payload.agentEmail
    ? `${payload.agentName} (${payload.agentEmail})`
    : payload.agentName
  const customerSnippet = payload.customerExcerpt.trim().slice(0, 400)
  const aiLabel = payload.model ? `Kivilo AI (${payload.model})` : 'Kivilo AI'
  const aiSnippet = payload.assistantReply.trim().slice(0, 600)
  const text = [
    'Support: AI handled',
    `Case: ${payload.caseId}`,
    `From: ${sender}`,
    `Agent: ${customerSnippet}`,
    `${aiLabel}: ${aiSnippet}`,
    url,
    'Reply to this message to take over and message the agent directly.',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 4000)
  return { text, url }
}

export async function postTelegramMessage(
  target: TelegramTarget,
  text: string,
  options?: {
    buttons?: TelegramInlineButton[][]
    disableNotification?: boolean
  },
): Promise<boolean> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${target.token}/sendMessage`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: target.chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
        ...(options?.disableNotification !== undefined
          ? { disable_notification: options.disableNotification }
          : {}),
        ...(options?.buttons?.length
          ? { reply_markup: { inline_keyboard: options.buttons } }
          : {}),
      }),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) {
      console.error(`Telegram sendMessage HTTP ${response.status}`)
      return false
    }
    return true
  } catch (error) {
    console.error('Telegram sendMessage failed:', error instanceof Error ? error.name : 'error')
    return false
  }
}

export async function answerTelegramCallback(
  target: TelegramTarget,
  callbackQueryId: string,
  text?: string,
): Promise<boolean> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${target.token}/answerCallbackQuery`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        ...(text ? { text: text.slice(0, 180) } : {}),
      }),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) {
      console.error(`Telegram answerCallbackQuery HTTP ${response.status}`)
      return false
    }
    return true
  } catch (error) {
    console.error('Telegram answerCallbackQuery failed:', error instanceof Error ? error.name : 'error')
    return false
  }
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
export async function sendSupportOwnerPing(payload: SupportAlertPayload): Promise<void> {
  if (!isProdAlertsEnabled()) return
  const { text } = formatSupportTelegramText(payload)
  const target = supportTelegramTarget()
  if (target) {
    const ok = await postTelegramMessage(target, text, {
      buttons: supportCaseButtons(payload.caseId),
    })
    if (ok) return
  }
  try {
    await sendOwnerAlertEmail(payload.urgent ? `URGENT ${payload.heading}` : payload.heading, text)
  } catch (error) {
    console.error('Support email ping failed:', error instanceof Error ? error.message : 'unknown')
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
    const ok = await postTelegramMessage(
      { token: opsToken, chatId: opsChat },
      `${summaryText.slice(0, 3800)}\n\n${url}`,
      { buttons: [[{ text: 'Open Admin Insights', url }]] },
    )
    if (ok) return
  }
  try {
    await sendOwnerAlertEmail('Kivilo daily AI product & support brief', `${summaryText}\n\n${url}`)
  } catch (error) {
    console.error('Ops digest email failed:', error instanceof Error ? error.message : 'unknown')
  }
}
