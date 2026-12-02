import { authed } from '@/lib/api/route'
import { getStudioOverview } from '@/lib/listings'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent, _params, request) => {
  const { searchParams } = new URL(request.url)
  const agencyId = searchParams.get('agencyId') || undefined
  const personal = searchParams.get('personal') === 'true'
  return getStudioOverview(agent.id, { agencyId, personal })
})
