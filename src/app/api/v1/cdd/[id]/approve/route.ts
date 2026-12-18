import { authed } from '@/lib/api/route'
import { approveRiskInput } from '@/lib/cdd/input'
import { approveHighRiskCase } from '@/lib/cdd/review'

export const dynamic = 'force-dynamic'

/// Form C / Form U6 Section D: Prior approval from an agency owner/manager (or sole
/// proprietor lead agent) for a higher-risk due-diligence case.
export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const rawBody = await request.text()
  const parsed: unknown = rawBody.trim() ? JSON.parse(rawBody) : {}
  const input = approveRiskInput.parse(parsed)
  return approveHighRiskCase(id, agent.id, input)
})
