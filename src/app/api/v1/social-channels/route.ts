import { authed } from '@/lib/api/route'
import {
  listAgentSocialChannels,
  SocialPublishError,
  upsertAgentSocialChannel,
} from '@/lib/social-publish'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent) => {
  const channels = await listAgentSocialChannels(agent.id)
  return { channels }
})

export const POST = authed(async (agent, _params, request) => {
  try {
    const channel = await upsertAgentSocialChannel(agent.id, await request.json())
    return { channel }
  } catch (error) {
    if (error instanceof SocialPublishError) {
      return Response.json(
        { error: error.code, message: error.message, ...(error.details ?? {}) },
        { status: error.status },
      )
    }
    throw error
  }
})
