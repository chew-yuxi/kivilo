import { alertNewErrors } from '@/lib/errors'
import { pruneProductEvents } from '@/lib/product-events'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const [errors, usage] = await Promise.all([alertNewErrors(), pruneProductEvents()])
  return Response.json({ ...errors, usagePruned: usage.count })
}
