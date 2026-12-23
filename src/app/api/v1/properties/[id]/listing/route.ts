import { authed } from '@/lib/api/route'
import {
  ListingValidationError,
  getPropertyListingWorkspace,
  upsertPropertyListing,
} from '@/lib/listings'

export const dynamic = 'force-dynamic'

export const GET = authed<{ id: string }>(async (agent, { id }) =>
  getPropertyListingWorkspace(id, agent.id),
)

export const PUT = authed<{ id: string }>(async (agent, { id }, request) => {
  try {
    return await upsertPropertyListing(id, agent.id, await request.json())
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
