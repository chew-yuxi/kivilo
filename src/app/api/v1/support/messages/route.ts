import { authed } from '@/lib/api/route'
import { sendCustomerSupportMessage } from '@/lib/support'

export const POST = authed(async (agent, _params, request) =>
  sendCustomerSupportMessage(agent.id, await request.json()),
)
