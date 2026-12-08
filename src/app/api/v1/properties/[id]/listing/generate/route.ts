import { authed } from '@/lib/api/route'
import { generatePropertyListingCopy } from '@/lib/listing-copy'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export const POST = authed<{ id: string }>(async (agent, { id }, request) => {
  const rawBody = await request.text()
  const body: unknown = rawBody.trim() ? JSON.parse(rawBody) : {}
  return generatePropertyListingCopy(id, agent.id, body)
})
