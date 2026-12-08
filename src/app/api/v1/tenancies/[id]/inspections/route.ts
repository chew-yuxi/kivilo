import { authed } from '@/lib/api/route'
import { startTenancyInspection } from '@/lib/tenancies'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  return startTenancyInspection(id, agent.id, await request.json())
})
