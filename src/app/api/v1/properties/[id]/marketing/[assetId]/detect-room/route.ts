import { authed } from '@/lib/api/route'
import { detectMarketingAssetRoom } from '@/lib/marketing-media'

export const POST = authed<{ id: string; assetId: string }>(
  async (agent, { id, assetId }) => detectMarketingAssetRoom(id, assetId, agent.id),
)
