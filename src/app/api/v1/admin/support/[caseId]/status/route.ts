import { authed } from '@/lib/api/route'
import { isAdmin } from '@/lib/admin'
import { updateSupportCaseStatusAsAdmin } from '@/lib/support'

export const PATCH = authed<{ caseId: string }>(async (agent, params, request) => {
  if (!isAdmin(agent.email)) throw new Error('Case not found')
  return updateSupportCaseStatusAsAdmin(params.caseId, await request.json())
})
