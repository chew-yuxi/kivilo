import { authed } from '@/lib/api/route'
import { isAdmin } from '@/lib/admin'
import { replyToSupportCaseAsStaff } from '@/lib/support'

export const POST = authed<{ caseId: string }>(async (agent, params, request) => {
  if (!isAdmin(agent.email)) throw new Error('Case not found')
  return replyToSupportCaseAsStaff(params.caseId, await request.json())
})
