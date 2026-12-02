import { authed } from '@/lib/api/route'
import { requestFloorPlanUpload } from '@/lib/floor-plans'

export const dynamic = 'force-dynamic'

export const POST = authed(async (actor, { id }: { id: string }, request) =>
  requestFloorPlanUpload(id, actor.id, await request.json()), { pinOwner: true })
