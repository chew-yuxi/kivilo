import { authed } from '@/lib/api/route'
import { submitParticularsInPerson } from '@/lib/cdd/cases'
import { particularsInput } from '@/lib/cdd/input'

export const dynamic = 'force-dynamic'

/// The agent takes the particulars with the client present, having seen their ID.
/// Accepts both Form A1/U1 (individual) and Form A2/U2 (company/entity with beneficial owners).
export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const input = particularsInput.parse(await request.json())
  if ('entityDetails' in input) {
    await submitParticularsInPerson(id, agent.id, input)
  } else {
    await submitParticularsInPerson(id, agent.id, { ...input, kind: 'INDIVIDUAL' })
  }
  return { ok: true }
})
