import { checkSupportSlaAndAlert } from '@/lib/support-sla'
import { ensureTelegramSupportWebhook } from '@/lib/telegram-bot-admin'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const [sla, webhook] = await Promise.all([
    checkSupportSlaAndAlert(),
    ensureTelegramSupportWebhook(),
  ])
  return Response.json({ sla, webhook })
}
