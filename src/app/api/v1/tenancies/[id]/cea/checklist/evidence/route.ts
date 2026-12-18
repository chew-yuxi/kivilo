import { authed } from '@/lib/api/route'
import { deleteChecklistEvidence, registerChecklistEvidence } from '@/lib/cea/rental-checklist'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const checklist = await registerChecklistEvidence(id, agent.id, body)
  return { checklist }
})

export const DELETE = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const checklist = await deleteChecklistEvidence(id, agent.id, body)
  return { checklist }
})
