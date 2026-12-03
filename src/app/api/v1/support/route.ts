import { authed } from '@/lib/api/route'
import { getCustomerSupportOverview } from '@/lib/support'

export const GET = authed(async (agent) => getCustomerSupportOverview(agent.id))
