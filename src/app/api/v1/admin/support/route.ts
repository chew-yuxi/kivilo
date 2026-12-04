import { authed } from '@/lib/api/route'
import { isAdmin } from '@/lib/admin'
import { listAdminSupportCases } from '@/lib/support'

export const GET = authed(async (agent, _params, request) => {
  if (!isAdmin(agent.email)) throw new Error('Route not found')
  const url = new URL(request.url)
  const filter = url.searchParams.get('filter') ?? undefined
  return listAdminSupportCases(filter)
})
