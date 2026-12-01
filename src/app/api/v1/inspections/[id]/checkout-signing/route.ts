import { z } from 'zod'
import { changeCheckOutSigning, completeReview } from '@/lib/actions'
import { authed } from '@/lib/api/route'

const input = z.object({ action: z.enum(['send', 'finish', 'close', 'recall']), round: z.number().int().nonnegative() }).strict()

export const POST = authed(async (_agent, { id }: { id: string }, request) => {
  const { action, round } = input.parse(await request.json())
  if (action === 'send') await completeReview(id, round)
  else await changeCheckOutSigning(id, action, round)
  return { ok: true }
})
