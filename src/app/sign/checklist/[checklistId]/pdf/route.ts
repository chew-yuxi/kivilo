import { currentStakeholder } from '@/lib/auth'
import { rentalChecklistPdfUrl } from '@/lib/cea/rental-checklist-pdf'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' }

/// Signed CEA Annex A Rental Due Diligence Checklist PDF for the tenancy's Landlord
/// or Main Tenant. Signed-out visitors, unauthorized accounts, incomplete checklists,
/// and missing IDs all receive an identical 404 so checklist IDs cannot be enumerated.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ checklistId: string }> },
) {
  const { checklistId } = await params
  const signer = await currentStakeholder()
  if (!signer) return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })

  const row = await db.ceaRentalChecklist.findFirst({
    where: {
      id: checklistId,
      status: 'COMPLETED',
      tenancy: {
        property: { trashedAt: null },
        OR: [{ landlordId: signer.id }, { tenantId: signer.id }],
      },
    },
    select: { id: true, tenancyId: true },
  })

  if (!row) return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })

  const { url } = await rentalChecklistPdfUrl(row.tenancyId, signer.id, { skipAuth: true })
  return new Response(null, {
    status: 303,
    headers: {
      Location: url,
      'Cache-Control': 'private, no-store, max-age=0',
      Pragma: 'no-cache',
      Vary: 'Cookie',
    },
  })
}
