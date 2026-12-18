import { authed } from '@/lib/api/route'
import { recordOngoingEaReview } from '@/lib/cdd/review'
import { ongoingEaReviewInputSchema } from '@/lib/cdd/risk'

export const dynamic = 'force-dynamic'

/// Form D Section D.4: Authoritative Estate Agent Review for ongoing due diligence.
/// Restricted to an active agency owner/manager or verified sole proprietor.
export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const input = ongoingEaReviewInputSchema.parse(await request.json())
  return recordOngoingEaReview(id, agent.id, input)
})
