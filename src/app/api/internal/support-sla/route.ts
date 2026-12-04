import { checkSupportSlaAndAlert } from '@/lib/support-sla'
import { ensureTelegramSupportWebhook } from '@/lib/telegram-bot-admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const [sla, webhook] = await Promise.all([
    checkSupportSlaAndAlert(),
    ensureTelegramSupportWebhook(),
  ])
  return Response.json({ sla, webhook })
}
