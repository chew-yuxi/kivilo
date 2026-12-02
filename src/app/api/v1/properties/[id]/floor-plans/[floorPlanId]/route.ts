import { authed } from '@/lib/api/route'
import { deleteFloorPlan, updateFloorPlan } from '@/lib/floor-plans'

export const dynamic = 'force-dynamic'

export const PATCH = authed(async (
  actor,
  { id, floorPlanId }: { id: string; floorPlanId: string },
  request,
) => updateFloorPlan(id, floorPlanId, actor.id, await request.json()), { pinOwner: true })

export const DELETE = authed(async (
  actor,
  { id, floorPlanId }: { id: string; floorPlanId: string },
) => deleteFloorPlan(id, floorPlanId, actor.id), { pinOwner: true })
