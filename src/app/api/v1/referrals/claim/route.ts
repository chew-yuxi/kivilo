import { z } from 'zod'
import { authed } from '@/lib/api/route'
import { claimReferralCode, getReferralSummary } from '@/lib/referrals'

export const dynamic = 'force-dynamic'

const claimSchema = z.object({
  code: z.string().trim().min(1).max(32),
})

export const POST = authed(async (agent, _params, request) => {
  const { code } = claimSchema.parse(await request.json())
  const claim = await claimReferralCode(agent.id, code)
  const summary = await getReferralSummary(agent.id)
  return { ...claim, summary }
})
