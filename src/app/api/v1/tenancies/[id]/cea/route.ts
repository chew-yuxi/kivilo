import { authed } from '@/lib/api/route'
import { tenancyCeaPack } from '@/lib/cea/pack-overview'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent, { id }: { id: string }) => {
  return tenancyCeaPack(id, agent.id)
})
