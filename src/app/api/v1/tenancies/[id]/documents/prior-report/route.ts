import { authed } from '@/lib/api/route'
import { preparePriorConditionReport } from '@/lib/supporting-documents'

export const dynamic = 'force-dynamic'

export const POST = authed(async (actor, { id }: { id: string }) =>
  preparePriorConditionReport(id, actor.id), { pinOwner: true })
