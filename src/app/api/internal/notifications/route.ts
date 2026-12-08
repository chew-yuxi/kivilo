import { deliverNotificationOutbox } from '@/lib/notification-outbox'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const result = await deliverNotificationOutbox()
  return Response.json(result, {
    status: result.email.failed.length || result.push.failed.length ? 503 : 200,
  })
}
