import { z } from 'zod'
import { recallOrReopenInspection } from '@/lib/actions'
import { authed } from '@/lib/api/route'

const input = z.object({
  round: z.number().int().nonnegative(),
}).strict()

export const POST = authed(async (_agent, { id }: { id: string }, request) => {
  const { round } = input.parse(await request.json())
  await recallOrReopenInspection(id, round)
  return { ok: true }
})
