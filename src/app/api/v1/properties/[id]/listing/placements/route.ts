import { authed } from '@/lib/api/route'
import { updateListingPlacement } from '@/lib/listings'

export const dynamic = 'force-dynamic'

export const POST = authed<{ id: string }>(async (agent, { id }, request) =>
  updateListingPlacement(id, agent.id, await request.json()),
)
