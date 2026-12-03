import { authorizeReport } from '@/lib/auth'
import { authed } from '@/lib/api/route'
import { reportPdfUrl } from '@/lib/report-pdf/render'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/// Countersigned PDF download for anyone admitted by `authorizeReport` (agents, landlord, or tenant).
export const POST = authed(async (stakeholder, { id }: { id: string }) => {
  await authorizeReport(id, stakeholder.id)
  const url = await reportPdfUrl(id)
  if (!url) throw new Error('Only a countersigned report can be downloaded')
  return { url }
})
