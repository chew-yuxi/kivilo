import { authed } from '@/lib/api/route'
import {
  deleteMarketingCampaign,
  listMarketingAssets,
  registerMarketingAsset,
} from '@/lib/marketing-media'

export const GET = authed<{ id: string }>(async (agent, { id }) =>
  listMarketingAssets(id, agent.id),
)

export const POST = authed<{ id: string }>(async (agent, { id }, request) =>
  registerMarketingAsset(id, agent.id, await request.json()),
)

export const DELETE = authed<{ id: string }>(async (agent, { id }) =>
  deleteMarketingCampaign(id, agent.id),
)
