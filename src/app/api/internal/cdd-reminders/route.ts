import { sendDueReminders } from '@/lib/cdd/cases'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/// Hourly: reminds clients who have not sent their due-diligence particulars.
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  return Response.json({ reminded: await sendDueReminders() })
}
