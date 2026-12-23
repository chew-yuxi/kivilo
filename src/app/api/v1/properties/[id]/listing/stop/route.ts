import { authed } from '@/lib/api/route'
import { stopListingMarketing } from '@/lib/listings'
import {
  parseSocialPlacementChannelKey,
  withdrawSocialPlacement,
} from '@/lib/social-publish'

export const dynamic = 'force-dynamic'

export const POST = authed<{ id: string }>(async (agent, { id }, request) =>
  stopListingMarketing(id, agent.id, await request.json(), {
    withdrawSocialPlacement: async (placement) => {
      if (!parseSocialPlacementChannelKey(placement.channelKey)) return false
      const res = await withdrawSocialPlacement(agent.id, {
        id: placement.id,
        listingId: placement.listingId,
        channelKey: placement.channelKey,
        externalId: placement.externalId,
      })
      return res.withdrawn
    },
  }),
)
