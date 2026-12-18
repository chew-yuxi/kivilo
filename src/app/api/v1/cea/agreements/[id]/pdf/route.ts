import { authed } from '@/lib/api/route'
import { agencyAgreementPdfUrl } from '@/lib/cea/agency-agreement-pdf'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }) => {
  return agencyAgreementPdfUrl(id, agent.id)
})
