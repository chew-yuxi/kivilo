import { authed } from '@/lib/api/route'
import { deleteMarketingAsset, updateMarketingAsset } from '@/lib/marketing-media'

export const PATCH = authed<{ id: string; assetId: string }>(
  async (agent, { id, assetId }, request) =>
    updateMarketingAsset(id, assetId, agent.id, await request.json()),
)

export const DELETE = authed<{ id: string; assetId: string }>(
  async (agent, { id, assetId }) => deleteMarketingAsset(id, assetId, agent.id),
)
