import { authed } from '@/lib/api/route'
import { assessRisk } from '@/lib/cdd/review'
import { riskAnswersInput } from '@/lib/cdd/risk'

export const dynamic = 'force-dynamic'

/// The agent's answers to the risk checklist the case read returned, plus optional
/// 2025 CEA Form B/U5 red flags, Form C/U6 enhanced CDD, and Form D ongoing review fields.
export const POST = authed(async (agent, { id }: { id: string }, request) => {
  const { answers, sourceOfFunds, redFlags, enhancedDetails, ongoingReview, resSignatureDataUrl } =
    riskAnswersInput.parse(await request.json())
  await assessRisk(id, agent.id, answers, sourceOfFunds, {
    redFlags,
    enhancedDetails,
    ongoingReview,
    resSignatureDataUrl,
  })
  return { ok: true }
})
