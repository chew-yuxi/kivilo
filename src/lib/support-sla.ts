import { Prisma } from '@/generated/prisma'
import { db } from '@/lib/db'
import { supportFallbackReply } from '@/lib/support-ai'
import { isProdAlertsEnabled, sendSupportOwnerPing } from '@/lib/support-alerts'

const STUCK_ASSISTANT_MS = 5 * 60_000
const FOUR_HOURS_MS = 4 * 3_600_000
const TWENTY_FOUR_HOURS_MS = 24 * 3_600_000

export type SupportSlaInput = {
  id: string
  status: string
  assistantHandedOffAt: Date | null
  lastCustomerAt: Date
  urgent: boolean
  messages: Array<{
    author: string
    createdAt: Date
    clientId: string | null
  }>
}

export type SupportSlaMatch = {
  tier: '4h' | '24h'
  waitHours: number
  dedupeClientId: string
}

export type SupportSlaWatchItem = {
  caseId: string
  subject: string
  agentName: string
  agentEmail: string | null
  handoffReason: string | null
  urgent: boolean
  waitMinutes: number
  waitHours: number
  tier: 'ok' | '4h' | '24h'
  alertDue: '4h' | '24h' | null
}

/**
 * Determines whether an escalated OPEN support case is due for a 4h or 24h SLA reminder.
 */
export function evaluateSupportSla(input: SupportSlaInput, now = new Date()): SupportSlaMatch | null {
  if (input.status !== 'OPEN' || !input.assistantHandedOffAt) {
    return null
  }

  const handedOffMs = input.assistantHandedOffAt.getTime()
  const lastCustomerMs = input.lastCustomerAt.getTime()
  const hasStaffReplySince = input.messages.some(
    (m) =>
      m.author === 'STAFF' &&
      m.createdAt.getTime() >= lastCustomerMs &&
      m.createdAt.getTime() >= handedOffMs,
  )
  if (hasStaffReplySince) {
    return null
  }

  const waitAnchor = new Date(Math.max(lastCustomerMs, handedOffMs))
  const ageMs = now.getTime() - waitAnchor.getTime()
  const tier = ageMs >= TWENTY_FOUR_HOURS_MS ? '24h' : ageMs >= FOUR_HOURS_MS ? '4h' : null
  if (!tier) {
    return null
  }

  const dedupeClientId = `sla:${tier}:${input.id}:${waitAnchor.toISOString()}`
  if (input.messages.some((m) => m.clientId === dedupeClientId)) {
    return null
  }

  return {
    tier,
    waitHours: Math.floor(ageMs / 3_600_000),
    dedupeClientId,
  }
}

/**
 * Lists all escalated OPEN support cases still awaiting a staff reply, longest-waiting first.
 */
export async function listSlaWatchlist(now = new Date()): Promise<SupportSlaWatchItem[]> {
  const cases = await db.supportCase.findMany({
    where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    orderBy: [{ urgent: 'desc' }, { lastCustomerAt: 'asc' }],
    take: 50,
    include: {
      stakeholder: { select: { name: true, email: true } },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { author: true, createdAt: true, clientId: true },
      },
    },
  })

  const items: SupportSlaWatchItem[] = []
  for (const c of cases) {
    if (!c.assistantHandedOffAt) continue
    const handedOffMs = c.assistantHandedOffAt.getTime()
    const lastCustomerMs = c.lastCustomerAt.getTime()
    const hasStaffReplySince = c.messages.some(
      (m) =>
        m.author === 'STAFF' &&
        m.createdAt.getTime() >= lastCustomerMs &&
        m.createdAt.getTime() >= handedOffMs,
    )
    if (hasStaffReplySince) continue

    const waitAnchorMs = Math.max(lastCustomerMs, handedOffMs)
    const ageMs = Math.max(0, now.getTime() - waitAnchorMs)
    const tier: 'ok' | '4h' | '24h' =
      ageMs >= TWENTY_FOUR_HOURS_MS ? '24h' : ageMs >= FOUR_HOURS_MS ? '4h' : 'ok'
    const dueMatch = evaluateSupportSla(c, now)

    items.push({
      caseId: c.id,
      subject: c.subject,
      agentName: c.stakeholder.name,
      agentEmail: c.stakeholder.email,
      handoffReason: c.handoffReason,
      urgent: c.urgent,
      waitMinutes: Math.floor(ageMs / 60_000),
      waitHours: Math.floor(ageMs / 3_600_000),
      tier,
      alertDue: dueMatch?.tier ?? null,
    })
  }

  items.sort((a, b) => b.waitMinutes - a.waitMinutes)
  return items
}

/**
 * Determines whether an active non-escalated OPEN support case has waited >= 5 minutes
 * without any ASSISTANT or STAFF reply since `lastCustomerAt` (e.g. dropped `after()`).
 */
export function isStuckAssistantCase(input: SupportSlaInput, now = new Date()): boolean {
  if (input.status !== 'OPEN' || input.assistantHandedOffAt !== null) {
    return false
  }
  const lastCustomerMs = input.lastCustomerAt.getTime()
  if (now.getTime() - lastCustomerMs < STUCK_ASSISTANT_MS) {
    return false
  }
  return !input.messages.some(
    (m) =>
      (m.author === 'ASSISTANT' || m.author === 'STAFF') &&
      m.createdAt.getTime() >= lastCustomerMs,
  )
}

/**
 * Rescues OPEN support cases where the AI assistant never replied within 5 minutes
 * (e.g. serverless `after()` timeout), escalating cleanly with a fallback reply.
 */
export async function rescueStuckAssistantCases(
  now = new Date(),
  options?: { notify?: boolean },
): Promise<{ checked: number; rescued: number }> {
  const cutoff = new Date(now.getTime() - STUCK_ASSISTANT_MS)
  const cases = await db.supportCase.findMany({
    where: {
      status: 'OPEN',
      assistantHandedOffAt: null,
      lastCustomerAt: { lte: cutoff },
    },
    orderBy: { lastCustomerAt: 'asc' },
    take: 50,
    include: {
      stakeholder: { select: { name: true, email: true } },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { author: true, body: true, createdAt: true, clientId: true },
      },
    },
  })

  let rescued = 0
  for (const c of cases) {
    if (!isStuckAssistantCase(c, now)) continue

    const claimed = await db.$transaction(async (tx) => {
      const updated = await tx.supportCase.updateMany({
        where: {
          id: c.id,
          status: 'OPEN',
          assistantHandedOffAt: null,
          lastCustomerAt: c.lastCustomerAt,
          messages: {
            none: {
              author: { in: ['ASSISTANT', 'STAFF'] },
              createdAt: { gte: c.lastCustomerAt },
            },
          },
        },
        data: { assistantHandedOffAt: now, handoffReason: 'assistant_timeout' },
      })
      if (updated.count === 0) return false

      await tx.supportMessage.createMany({
        data: [
          {
            caseId: c.id,
            author: 'ASSISTANT',
            body: supportFallbackReply(),
            clientId: `assistant-timeout:${c.id}:${c.lastCustomerAt.toISOString()}`,
          },
        ],
        skipDuplicates: true,
      })
      return true
    })

    if (!claimed) continue
    rescued += 1

    if (options?.notify !== false) {
      const latestCustomerBody =
        c.messages.find((m) => m.author === 'CUSTOMER')?.body?.trim() || c.subject
      await sendSupportOwnerPing({
        heading: 'Support: AI timed out, needs human reply',
        caseId: c.id,
        agentName: c.stakeholder.name,
        agentEmail: c.stakeholder.email,
        excerpt: latestCustomerBody,
        reason: 'assistant_timeout',
        urgent: c.urgent,
      })
    }
  }

  return { checked: cases.length, rescued }
}

/**
 * Checks escalated OPEN support cases and fires deduped 4h / 24h Telegram SLA pings.
 */
export async function checkSupportSlaAndAlert(
  now = new Date(),
  options?: { force?: boolean },
) {
  const alertsActive = Boolean(options?.force) || isProdAlertsEnabled()
  const rescue = await rescueStuckAssistantCases(now, { notify: alertsActive })

  if (!alertsActive) {
    return {
      checked: 0,
      alerted4h: 0,
      alerted24h: 0,
      rescued: rescue.rescued,
      skipped: 'alerts_disabled' as const,
    }
  }

  const cases = await db.supportCase.findMany({
    where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    orderBy: [{ urgent: 'desc' }, { lastCustomerAt: 'asc' }],
    take: 100,
    include: {
      stakeholder: { select: { name: true, email: true } },
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { author: true, body: true, createdAt: true, clientId: true },
      },
    },
  })

  let alerted4h = 0
  let alerted24h = 0

  for (const c of cases) {
    const match = evaluateSupportSla(c, now)
    if (!match) continue

    let noteId: string
    try {
      const created = await db.supportMessage.create({
        data: {
          caseId: c.id,
          author: 'INTERNAL_NOTE',
          body: `Telegram SLA reminder sent (${match.tier} waiting without staff reply).`,
          clientId: match.dedupeClientId,
        },
        select: { id: true },
      })
      noteId = created.id
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        continue
      }
      throw error
    }

    const latestCustomerBody =
      c.messages.find((m) => m.author === 'CUSTOMER')?.body?.trim() || c.subject

    try {
      const delivered = await sendSupportOwnerPing({
        heading: `Support SLA: waiting ${match.waitHours}h without staff reply`,
        caseId: c.id,
        agentName: c.stakeholder.name,
        agentEmail: c.stakeholder.email,
        excerpt: latestCustomerBody,
        reason: c.handoffReason ?? `sla_${match.tier}`,
        urgent: match.tier === '24h' || c.urgent,
      })
      if (delivered === false) {
        await db.supportMessage.delete({ where: { id: noteId } }).catch(() => {})
        continue
      }
      if (match.tier === '24h') alerted24h += 1
      else alerted4h += 1
    } catch (error) {
      console.error('Support SLA Telegram ping failed:', c.id, error)
      await db.supportMessage.delete({ where: { id: noteId } }).catch(() => {})
    }
  }

  return { checked: cases.length, alerted4h, alerted24h, rescued: rescue.rescued }
}
