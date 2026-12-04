import { checkSupportSlaAndAlert } from '@/lib/support-sla'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const result = await checkSupportSlaAndAlert()
  return Response.json(result)
}
