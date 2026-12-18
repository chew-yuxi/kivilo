import { currentStakeholder } from '@/lib/auth'
import { matchingClientSlotsForStakeholder } from '@/lib/cea/agency-agreements'
import { agencyAgreementPdfUrl } from '@/lib/cea/agency-agreement-pdf'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store, max-age=0' }

/// Signed CEA Prescribed Estate Agency Agreement PDF for an authorized client signer.
/// Signed-out visitors, unauthorized accounts, incomplete agreements, and missing IDs
/// all receive an identical 404 so agreement IDs cannot be enumerated.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ agreementId: string }> },
) {
  const { agreementId } = await params
  const signer = await currentStakeholder()
  if (!signer) return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })

  const row = await db.ceaAgencyAgreement.findFirst({
    where: {
      id: agreementId,
      status: 'COMPLETED',
      property: { trashedAt: null },
    },
    include: {
      tenancy: { select: { landlordId: true, tenantId: true } },
    },
  })

  if (!row || matchingClientSlotsForStakeholder(row, signer).length === 0) {
    return new Response('Not found', { status: 404, headers: NO_STORE_HEADERS })
  }

  const { url } = await agencyAgreementPdfUrl(row.id, signer.id, { skipAuth: true })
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
