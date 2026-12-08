import { runAdminAiReview } from '@/lib/admin-ai-review'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const digest = await runAdminAiReview({
    periodDays: 7,
    createdById: null,
    notifyTelegram: true,
  })
  return Response.json({
    id: digest.id,
    model: digest.model,
    createdAt: digest.createdAt.toISOString(),
  })
}
