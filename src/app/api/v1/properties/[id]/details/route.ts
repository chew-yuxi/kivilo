import { authed } from '@/lib/api/route'
import { updatePropertyDetails } from '@/lib/properties'

export const dynamic = 'force-dynamic'

export const PATCH = authed(async (actor, { id }: { id: string }, request) => {
  return updatePropertyDetails(id, actor.id, await request.json())
})
