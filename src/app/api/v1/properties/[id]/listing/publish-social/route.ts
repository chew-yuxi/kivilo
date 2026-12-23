import { authed } from '@/lib/api/route'
import {
  publishListingToSocialChannel,
  SocialPublishError,
  withdrawListingSocialPlacement,
} from '@/lib/social-publish'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export const POST = authed<{ id: string }>(async (agent, { id }, request) => {
  try {
    return await publishListingToSocialChannel(id, agent.id, await request.json())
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

export const DELETE = authed<{ id: string }>(async (agent, { id }, request) => {
  try {
    return await withdrawListingSocialPlacement(id, agent.id, await request.json())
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
