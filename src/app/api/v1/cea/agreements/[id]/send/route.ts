import { authed } from '@/lib/api/route'
import { sendAgencyAgreement } from '@/lib/cea/agency-agreements'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }) => {
  return sendAgencyAgreement(id, agent.id)
})
