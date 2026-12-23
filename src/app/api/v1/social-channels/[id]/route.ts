import { authed } from '@/lib/api/route'
import { deleteAgentSocialChannel, SocialPublishError } from '@/lib/social-publish'

export const dynamic = 'force-dynamic'

export const DELETE = authed<{ id: string }>(async (agent, { id }) => {
  try {
    return await deleteAgentSocialChannel(agent.id, id)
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
