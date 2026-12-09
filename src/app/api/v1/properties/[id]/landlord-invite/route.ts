import { authed } from '@/lib/api/route'
import { invitePropertyLandlord } from '@/lib/properties'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }) => {
  return invitePropertyLandlord(id, agent.id)
})
