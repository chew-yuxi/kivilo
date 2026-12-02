import { authed } from '@/lib/api/route'
import { getPropertyListingWorkspace, upsertPropertyListing } from '@/lib/listings'

export const dynamic = 'force-dynamic'

export const GET = authed<{ id: string }>(async (agent, { id }) =>
  getPropertyListingWorkspace(id, agent.id),
)

export const PUT = authed<{ id: string }>(async (agent, { id }, request) =>
  upsertPropertyListing(id, agent.id, await request.json()),
)
