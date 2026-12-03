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

function isProdAlertsEnabled(): boolean {
  if (process.env.VITEST) return false
  if (process.env.KIVILO_ENABLE_ALERTS === 'false') return false
  if (process.env.KIVILO_ENABLE_ALERTS === 'true') return true
  return process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production'
}

export function supportTelegramTarget(): { token: string; chatId: string } | null {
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

function appOrigin(): string {
  return (process.env.KIVILO_APP_URL?.trim() || 'https://my.kivilo.app').replace(/\/$/u, '')
}

export function formatSupportTelegramText(payload: SupportAlertPayload): { text: string; url: string } {
  const url = `${appOrigin()}/admin/support?case=${encodeURIComponent(payload.caseId)}`
  const sender = payload.agentEmail
    ? `${payload.agentName} (${payload.agentEmail})`
    : payload.agentName
  const snippet = payload.excerpt.trim().slice(0, 600)
  const text = [
    payload.urgent ? `URGENT ${payload.heading}` : payload.heading,
    `From: ${sender}`,
    payload.reason ? `Reason: ${payload.reason}` : '',
    snippet,
    url,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 4000)
  return { text, url }
}

async function postTelegramMessage(
  target: { token: string; chatId: string },
  text: string,
  button?: { text: string; url: string },
): Promise<boolean> {
  const response = await fetch(`https://api.telegram.org/bot${target.token}/sendMessage`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: target.chatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
      ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
    }),
    signal: AbortSignal.timeout(5000),
  })
  return response.ok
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
  const { text, url } = formatSupportTelegramText(payload)
  const target = supportTelegramTarget()
  if (target) {
    try {
      const ok = await postTelegramMessage(target, text, { text: 'Open in Admin', url })
      if (ok) return
    } catch (error) {
      console.error('Support Telegram ping failed:', error instanceof Error ? error.message : 'unknown')
    }
  }
  try {
    await sendOwnerAlertEmail(payload.urgent ? `URGENT ${payload.heading}` : payload.heading, text)
  } catch (error) {
    console.error('Support email ping failed:', error instanceof Error ? error.message : 'unknown')
  }
}

export async function sendOpsDigestAlert(summaryText: string): Promise<void> {
  if (!isProdAlertsEnabled()) return
  const opsToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || process.env.TELEGRAM_SUPPORT_BOT_TOKEN?.trim()
  const opsChat = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || process.env.TELEGRAM_SUPPORT_CHAT_ID?.trim()
  const url = `${appOrigin()}/admin`
  if (opsToken && opsChat) {
    try {
      await postTelegramMessage(
        { token: opsToken, chatId: opsChat },
        `${summaryText.slice(0, 3800)}\n\n${url}`,
        { text: 'Open Admin Insights', url },
      )
      return
    } catch (error) {
      console.error('Ops digest Telegram failed:', error instanceof Error ? error.message : 'unknown')
    }
  }
  try {
    await sendOwnerAlertEmail('Kivilo daily AI product & support brief', `${summaryText}\n\n${url}`)
  } catch (error) {
    console.error('Ops digest email failed:', error instanceof Error ? error.message : 'unknown')
  }
}
