import { authed } from '@/lib/api/route'
import { createOngoingTenancy } from '@/lib/tenancies'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  return createOngoingTenancy(id, agent.id, await request.json())
})
