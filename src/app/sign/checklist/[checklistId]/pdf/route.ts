import { currentStakeholder } from '@/lib/auth'
import { resolveChecklistParties } from '@/lib/cea/rental-checklist'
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
      },
    },
    select: {
      id: true,
      tenancyId: true,
      frozenSnapshot: true,
      tenancy: {
        select: {
          startDate: true,
          endDate: true,
          landlordId: true,
          tenantId: true,
          property: { select: { line1: true, unit: true, postalCode: true, type: true, country: true } },
          landlord: { select: { name: true, email: true } },
          tenant: { select: { name: true, email: true } },
        },
      },
    },
  })

  if (!row) return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })

  const parties = resolveChecklistParties(row.frozenSnapshot, row.tenancy)
  if (parties.landlordId !== signer.id && parties.tenantId !== signer.id) {
    return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })
  }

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
