import { authed } from '@/lib/api/route'
import { isAdmin } from '@/lib/admin'
import { runAdminAiReview } from '@/lib/admin-ai-review'

export const maxDuration = 120

export const POST = authed(async (agent, _params, request) => {
  if (!isAdmin(agent.email)) throw new Error('Route not found')
  let periodDays = 7
  try {
    const body = (await request.json()) as { periodDays?: unknown }
    if (body.periodDays === 30) periodDays = 30
  } catch {
    // Empty body defaults to 7 days.
  }
  const digest = await runAdminAiReview({
    periodDays,
    createdById: agent.id,
    notifyTelegram: false,
  })
  return {
    id: digest.id,
    periodDays: digest.periodDays,
    model: digest.model,
    summary: digest.summary,
    highlights: digest.highlights,
    createdAt: digest.createdAt.toISOString(),
  }
})
