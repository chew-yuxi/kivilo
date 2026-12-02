import { authed } from '@/lib/api/route'
import { saveFloorPlanPins } from '@/lib/floor-plans'

export const dynamic = 'force-dynamic'

export const PUT = authed(async (
  actor,
  { id, floorPlanId }: { id: string; floorPlanId: string },
  request,
) => saveFloorPlanPins(id, floorPlanId, actor.id, await request.json()), { pinOwner: true })
