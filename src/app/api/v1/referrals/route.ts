import { authed } from '@/lib/api/route'
import { getReferralSummary } from '@/lib/referrals'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent) => getReferralSummary(agent.id))
