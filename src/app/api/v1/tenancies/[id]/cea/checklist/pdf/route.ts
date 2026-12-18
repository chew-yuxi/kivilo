import { authed } from '@/lib/api/route'
import { rentalChecklistPdfUrl } from '@/lib/cea/rental-checklist-pdf'

export const dynamic = 'force-dynamic'

export const POST = authed(async (agent, { id }: { id: string }) => {
  return rentalChecklistPdfUrl(id, agent.id)
})
