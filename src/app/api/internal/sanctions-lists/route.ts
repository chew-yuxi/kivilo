import { refreshSanctionsLists } from '@/lib/screening/lists'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/// Daily. A failed source throws after the others are stored, so error tracking emails
/// the alert: screening keeps using the last good version, but someone must know.
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const results = await refreshSanctionsLists()
  const failed = results.filter((result) => 'error' in result)
  if (failed.length) {
    throw new Error(`Sanctions list refresh failed: ${failed.map((result) => `${result.source} ${'error' in result ? result.error : ''}`).join('; ')}`)
  }
  return Response.json(results)
}
