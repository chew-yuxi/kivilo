import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { CeaComplianceHub } from '@/components/cea-compliance-hub'
import { actsAsAgent, requireAgent } from '@/lib/auth'
import { tenancyCeaPack } from '@/lib/cea/pack-overview'
import { getRentalChecklist } from '@/lib/cea/rental-checklist'
import { db } from '@/lib/db'
import { propertyOverview } from '@/lib/property-work'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CEA Forms & Compliance' }

export default async function PropertyCeaPage({
  params,
  searchParams,
}: PageProps<'/properties/[id]/cea'>) {
  const agent = await requireAgent()
  const [{ id }, query] = await Promise.all([params, searchParams])

  let property
  try {
    property = await propertyOverview(id, agent.id)
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) notFound()
    throw error
  }

  if (property.state === 'TRASHED') notFound()
  if (property.country !== 'SG') redirect(`/properties/${property.id}`)

  const accessibleTenancyIds = new Set(
    (
      await db.tenancy.findMany({
        where: { propertyId: property.id, ...actsAsAgent(agent.id) },
        select: { id: true },
      })
    ).map((row) => row.id),
  )
  const workingTerms = property.terms.filter(
    (term) => term.canEditDetails || accessibleTenancyIds.has(term.tenancyId),
  )
  if (workingTerms.length === 0) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Link href={`/properties/${property.id}`} className="text-link inline-flex min-h-11 items-center text-sm">
          Back to property
        </Link>
        <section className="space-y-3 rounded-2xl bg-[#f5f5f7] p-6">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">CEA Forms &amp; Compliance</h1>
          <p className="text-sm text-[#52525b]">
            Add a tenancy for {property.address} first so Kivilo can pre-fill your Singapore CEA agency agreement, occupier verification checklist, and client checks.
          </p>
          <div className="action-group pt-1">
            <Link href={`/properties/${property.id}?addTenancy=1`} className="action-primary">
              Add tenancy
            </Link>
          </div>
        </section>
      </div>
    )
  }

  const requestedTenancyId = typeof query.tenancyId === 'string' ? query.tenancyId : null
  const activeTerm =
    (requestedTenancyId
      ? workingTerms.find((term) => term.tenancyId === requestedTenancyId)
      : null) ?? workingTerms[0]

  let pack
  let checklistWithUrls
  let tenancyMeta
  try {
    ;[pack, checklistWithUrls, tenancyMeta] = await Promise.all([
      tenancyCeaPack(activeTerm.tenancyId, agent.id),
      getRentalChecklist(activeTerm.tenancyId, agent.id),
      db.tenancy.findFirst({
        where: { id: activeTerm.tenancyId, ...actsAsAgent(agent.id) },
        select: { agencyId: true, agentId: true },
      }),
    ])
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) notFound()
    throw error
  }

  let canApproveHighRisk = false
  if (tenancyMeta?.agencyId) {
    const membership = await db.agencyMembership.findFirst({
      where: {
        agencyId: tenancyMeta.agencyId,
        stakeholderId: agent.id,
        status: 'ACTIVE',
        role: { in: ['OWNER', 'MANAGER'] },
      },
      select: { id: true },
    })
    canApproveHighRisk = Boolean(membership)
  } else if (tenancyMeta) {
    canApproveHighRisk = tenancyMeta.agentId === agent.id
  }

  const initialPack = {
    ...pack,
    checklist: checklistWithUrls.checklist ?? pack.checklist,
  }

  return (
    <CeaComplianceHub
      key={initialPack.tenancyId}
      initialPack={initialPack}
      terms={workingTerms.map((term) => ({
        tenancyId: term.tenancyId,
        tenant: term.tenant,
        startDate: term.startDate,
        endDate: term.endDate,
      }))}
      canApproveHighRisk={canApproveHighRisk}
      isSoleProprietor={!tenancyMeta?.agencyId}
    />
  )
}
