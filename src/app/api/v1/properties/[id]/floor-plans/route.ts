import { authed } from '@/lib/api/route'
import { listPropertyFloorPlans, registerFloorPlan } from '@/lib/floor-plans'

export const dynamic = 'force-dynamic'

export const GET = authed(async (actor, { id }: { id: string }) =>
  listPropertyFloorPlans(id, actor.id), { pinOwner: true })

export const POST = authed(async (actor, { id }: { id: string }, request) =>
  registerFloorPlan(id, actor.id, await request.json()), { pinOwner: true })
