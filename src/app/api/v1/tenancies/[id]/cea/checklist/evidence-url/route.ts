import { authed } from '@/lib/api/route'
import { requestChecklistEvidenceUpload } from '@/lib/cea/rental-checklist'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  return requestChecklistEvidenceUpload(id, agent.id, body)
})
