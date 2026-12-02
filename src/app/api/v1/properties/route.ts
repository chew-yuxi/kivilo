import { authed } from '@/lib/api/route'
import { createStandaloneProperty } from '@/lib/properties'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, _params, request) => {
  const body = await request.json()
  return createStandaloneProperty(agent.id, body)
})
