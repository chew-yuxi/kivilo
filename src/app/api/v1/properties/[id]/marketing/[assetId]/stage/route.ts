import { authed } from '@/lib/api/route'
import { stageMarketingAsset } from '@/lib/marketing-media'

export const POST = authed<{ id: string; assetId: string }>(
  async (agent, { id, assetId }, request) =>
    stageMarketingAsset(id, assetId, agent.id, await request.json()),
)
