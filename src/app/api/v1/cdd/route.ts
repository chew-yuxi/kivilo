import { authed } from '@/lib/api/route'
import { casesForAgent, startDeal } from '@/lib/cdd/cases'
import { startDealInput } from '@/lib/cdd/input'
import { clientChecksLeft, hasActiveProTeam } from '@/lib/plan'

export const dynamic = 'force-dynamic'

/// The agent's due-diligence cases, those needing them first (plans/compliance-pack.md),
/// and how many free checks a deal started here may still use (null on Pro).
export const GET = authed(async (agent, _params, request) => {
  const selected = new URL(request.url).searchParams.get('agencyId')
  const agencyId = selected === null ? undefined : selected === 'personal' ? null : selected
  const freeChecksLeft = agencyId !== undefined
    ? await clientChecksLeft(agent, agencyId)
    : (await hasActiveProTeam(agent.id))
      ? null
      : await clientChecksLeft(agent)
  return {
    cases: await casesForAgent(agent.id),
    freeChecksLeft,
  }
})

/// Start a deal: due diligence for one client, before any lease or check-in exists.
export const POST = authed(async (agent, _params, request) => {
  const created = await startDeal(agent.id, startDealInput.parse(await request.json()))
  return { id: created.id }
})
