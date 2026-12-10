import { authed } from '@/lib/api/route'
import { invitePropertyTenant } from '@/lib/properties'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }) => {
  return invitePropertyTenant(id, agent.id)
})
