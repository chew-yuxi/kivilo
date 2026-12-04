import {
  handleTelegramSupportUpdate,
  verifyTelegramWebhookSecret,
  type TelegramUpdate,
} from '@/lib/telegram-support-bot'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  const expectedSecret = process.env.TELEGRAM_SUPPORT_WEBHOOK_SECRET
  if (!expectedSecret?.trim()) {
    return Response.json({ error: 'not_configured' }, { status: 500 })
  }

  const headerSecret = request.headers.get('x-telegram-bot-api-secret-token')
  if (!verifyTelegramWebhookSecret(headerSecret, expectedSecret)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }

  let update: TelegramUpdate
  try {
    update = (await request.json()) as TelegramUpdate
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 })
  }

  try {
    await handleTelegramSupportUpdate(update)
  } catch (error) {
    console.error(
      'Telegram support webhook processing failed:',
      error instanceof Error ? error.message : 'unknown',
    )
  }

  return Response.json({ ok: true })
}
