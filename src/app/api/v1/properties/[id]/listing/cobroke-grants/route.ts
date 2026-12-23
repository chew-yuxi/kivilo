import { authed } from '@/lib/api/route'
import {
  ListingValidationError,
  createCobrokeGrant,
  revokeCobrokeGrant,
} from '@/lib/listings'

export const dynamic = 'force-dynamic'

export const POST = authed<{ id: string }>(async (agent, { id }, request) => {
  try {
    return await createCobrokeGrant(id, agent.id, await request.json())
  } catch (error) {
    if (error instanceof ListingValidationError) {
      return Response.json(
        { error: 'validation_error', message: error.message, issues: error.issues },
        { status: 400 },
      )
    }
    throw error
  }
})

export const DELETE = authed<{ id: string }>(async (agent, { id }, request) =>
  revokeCobrokeGrant(id, agent.id, await request.json()),
)
