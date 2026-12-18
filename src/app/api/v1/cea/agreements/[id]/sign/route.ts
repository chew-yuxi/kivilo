import { authed } from '@/lib/api/route'
import { signAgencyAgreementInPerson } from '@/lib/cea/agency-agreements'
import { sanitizeIpAddress } from '@/lib/cea/statutory-text'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const ip = sanitizeIpAddress(request.headers.get('x-forwarded-for'))
  const agreement = await signAgencyAgreementInPerson(id, agent.id, body, ip)
  return { agreement }
})
