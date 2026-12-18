import { authed } from '@/lib/api/route'
import { CddInputError } from '@/lib/cdd/errors'
import { getRentalChecklist, recallRentalChecklist, saveRentalChecklist } from '@/lib/cea/rental-checklist'

export const dynamic = 'force-dynamic'

export const GET = authed(async (agent, { id }: { id: string }) => {
  return getRentalChecklist(id, agent.id)
})

export const PUT = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  const checklist = await saveRentalChecklist(id, agent.id, body)
  return { checklist }
})

export const PATCH = authed(async (agent, { id }: { id: string }, request) => {
  const body: unknown = await request.json()
  if (body && typeof body === 'object' && 'action' in body && (body as { action?: unknown }).action === 'recall') {
    const checklist = await recallRentalChecklist(id, agent.id)
    return { checklist }
  }
  throw new CddInputError('Unsupported checklist action')
})
