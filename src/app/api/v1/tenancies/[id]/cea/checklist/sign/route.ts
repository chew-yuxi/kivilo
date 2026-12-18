import { authed } from '@/lib/api/route'
import { signRentalChecklist } from '@/lib/cea/rental-checklist'
import { sanitizeIpAddress } from '@/lib/cea/statutory-text'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const ip = sanitizeIpAddress(request.headers.get('x-forwarded-for'))
  return signRentalChecklist(id, agent.id, body, ip)
})
