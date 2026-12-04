import { runAdminAiReview } from '@/lib/admin-ai-review'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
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
