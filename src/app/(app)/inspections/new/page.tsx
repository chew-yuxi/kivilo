import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { NewInspectionForm } from '@/components/new-inspection-form'
import { requireAgent } from '@/lib/auth'
import { workspacePlan } from '@/lib/plan'
import { agencyList } from '@/lib/agency'
import { startableProperties } from '@/lib/property-work'
import { preferredWorkspace, workspaceCookieName } from '@/lib/web-workspace'
import { messages } from '@/lib/i18n'
import { requestLocale } from '@/lib/i18n/request'

export const dynamic = 'force-dynamic'
export async function generateMetadata() {
  return { title: messages(await requestLocale(await requireAgent())).pwa.newCheckIn }
}

/// `createInspection` refuses past the plan's limit, and that refusal is the control.
/// This check is the explanation: a thrown server action message is hidden in a
/// production build, so the agent would otherwise fill in the whole form for nothing.
export default async function NewInspectionPage({ searchParams }: PageProps<'/inspections/new'>) {
  const agent = await requireAgent()
  const w = messages(await requestLocale(agent)).pwa
  const [directory, query, cookieStore] = await Promise.all([
    agencyList(agent.id), searchParams, cookies(),
  ])
  const requested = typeof query.workspace === 'string' ? query.workspace : undefined
  if (requested && requested !== 'personal' && requested !== 'all' && !directory.agencies.some((team) => team.id === requested)) notFound()
  const requestedPropertyId = typeof query.propertyId === 'string' && query.propertyId.trim() ? query.propertyId.trim() : undefined
  const startable = requestedPropertyId ? await startableProperties(agent.id) : []
  const preselectedProperty = requestedPropertyId
    ? startable.find((property) => property.id === requestedPropertyId) ?? null
    : null
  const propertyWorkspace = preselectedProperty
    ? (preselectedProperty.agencyId && directory.agencies.some((team) => team.id === preselectedProperty.agencyId)
        ? preselectedProperty.agencyId
        : 'personal')
    : null
  const workspace = propertyWorkspace ?? preferredWorkspace(requested ?? cookieStore.get(workspaceCookieName(agent.id))?.value, directory.agencies, false)

  const plans = Object.fromEntries(await Promise.all(['personal', ...directory.agencies.map((team) => team.id)].map(async (id) => {
    const { active, limit, unlimitedProperties, needsMoreSeats } = await workspacePlan(agent, id === 'personal' ? null : id)
    return [id, { active, limit, unlimitedProperties, needsMoreSeats }]
  })))

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/inspections?workspace=${encodeURIComponent(workspace)}`} className="text-link inline-flex min-h-11 items-center text-sm">
        {w.backToInspections}
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">{w.newCheckIn}</h1>
      <p className="mt-1 text-sm text-gray-500">{w.newIntro}</p>
      <NewInspectionForm
        key={`${agent.id}:${workspace}:${preselectedProperty?.id ?? 'new'}`}
        agentId={agent.id}
        teams={directory.agencies}
        initialWorkspace={workspace}
        rememberInitial={requested !== undefined && !preselectedProperty}
        plans={plans}
        defaultCountry={agent.country === 'MY' ? 'MY' : 'SG'}
        initialProperty={preselectedProperty}
      />
    </div>
  )
}
