import { authed } from '@/lib/api/route'
import { requestMarketingUpload } from '@/lib/marketing-media'

export const POST = authed<{ id: string }>(async (agent, { id }, request) =>
  requestMarketingUpload(id, agent.id, await request.json()),
)
