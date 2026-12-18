import { authed } from '@/lib/api/route'
import { getAgencyAgreement, updateAgencyAgreement } from '@/lib/cea/agency-agreements'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent, { id }: { id: string }) => {
  const agreement = await getAgencyAgreement(id, agent.id)
  return { agreement }
})

export const PATCH = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const agreement = await updateAgencyAgreement(id, agent.id, body)
  return { agreement }
})
