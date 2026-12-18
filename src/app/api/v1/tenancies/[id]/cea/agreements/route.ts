import { authed } from '@/lib/api/route'
import { createAgencyAgreement } from '@/lib/cea/agency-agreements'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const agreement = await createAgencyAgreement(id, agent.id, body)
  return Response.json({ agreement }, { status: 201 })
})
