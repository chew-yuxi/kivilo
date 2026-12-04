import { authed } from '@/lib/api/route'
import { enhanceMarketingAsset } from '@/lib/marketing-media'

export const maxDuration = 60

export const POST = authed<{ id: string; assetId: string }>(
  async (agent, { id, assetId }) => enhanceMarketingAsset(id, assetId, agent.id),
)
