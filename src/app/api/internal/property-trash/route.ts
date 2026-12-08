import { emptyExpiredPropertyTrash } from '@/lib/property-trash'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const result = await emptyExpiredPropertyTrash()
  return Response.json(result, { status: result.failed.length ? 503 : 200 })
}
