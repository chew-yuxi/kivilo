import { after } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/admin'
import { isSupportAiConfigured } from '@/lib/ai-provider'
import { stagingUsageForActor } from '@/lib/marketing-media'
import { scheduleNotificationDelivery } from '@/lib/notification-outbox'
import { sendSupportAiHandledLog, sendSupportOwnerPing } from '@/lib/support-alerts'
import {
  generateKiviloSupportReply,
  supportFallbackReply,
  supportHoldingLine,
} from '@/lib/support-ai'

const HOLDING_LINE_COOLDOWN_MS = 6 * 3600 * 1000

const sendCustomerMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  caseId: z.string().trim().min(1).max(128).optional().nullable(),
  clientId: z.string().trim().min(1).max(128).optional().nullable(),
  source: z.string().trim().min(1).max(40).optional().default('mobile'),
  locale: z.string().trim().min(2).max(20).optional().nullable(),
})

const adminReplySchema = z.object({
  body: z.string().trim().min(1).max(4000),
  kind: z.enum(['STAFF', 'INTERNAL_NOTE']).default('STAFF'),
  nextStatus: z.enum(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED']).optional(),
})

const adminStatusSchema = z.object({
  status: z.enum(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED']),
})

export function deriveSupportSubject(body: string): string {
  const firstLine = body
    .split(/\r?\n/)[0]
    ?.replace(/\s+/g, ' ')
    .trim()
  if (!firstLine) return 'Kivilo Support request'
  return firstLine.length > 80 ? `${firstLine.slice(0, 77).trim()}...` : firstLine
}

export async function getCustomerSupportOverview(stakeholderId: string) {
  const cases = await db.supportCase.findMany({
    where: { stakeholderId },
    orderBy: { updatedAt: 'desc' },
    take: 15,
    include: {
      messages: {
        where: { author: { not: 'INTERNAL_NOTE' } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          author: true,
          body: true,
          createdAt: true,
        },
      },
    },
  })

  const active = cases.find((c) => c.status !== 'CLOSED') ?? null
  return {
    meta: {
      assistantEnabled: isSupportAiConfigured(),
      assistantName: 'Kivilo AI',
    },
    activeCase: active ? serializeCustomerCase(active) : null,
    cases: cases.map((c) => ({
      id: c.id,
      subject: c.subject,
      status: c.status,
      handedOff: c.assistantHandedOffAt !== null,
      updatedAt: c.updatedAt.toISOString(),
      messageCount: c.messages.length,
    })),
  }
}

function serializeCustomerCase(c: {
  id: string
  subject: string
  status: string
  assistantHandedOffAt: Date | null
  updatedAt: Date
  createdAt: Date
  messages: Array<{ id: string; author: string; body: string; createdAt: Date }>
}) {
  return {
    id: c.id,
    subject: c.subject,
    status: c.status,
    handedOff: c.assistantHandedOffAt !== null,
    handedOffAt: c.assistantHandedOffAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    messages: [...c.messages].reverse().map((m) => ({
      id: m.id,
      author: m.author,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    })),
  }
}

export async function runSupportAssistantTurn(params: {
  caseId: string
  triggerMessageId: string
  triggerBody: string
  source: string
  locale: string | null
}) {
  const supportCase = await db.supportCase.findUnique({
    where: { id: params.caseId },
    include: {
      stakeholder: { select: { name: true, email: true } },
      messages: {
        where: { author: { not: 'INTERNAL_NOTE' } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, author: true, body: true, createdAt: true },
      },
    },
  })
  if (!supportCase) return

  const latestCustomer = [...supportCase.messages]
    .reverse()
    .find((m) => m.author === 'CUSTOMER')
  if (!latestCustomer || latestCustomer.id !== params.triggerMessageId) {
    return
  }

  // Case already belongs to a person on the Kivilo team: do not call AI again.
  if (supportCase.assistantHandedOffAt) {
    const recentHolding = [...supportCase.messages]
      .reverse()
      .find((m) => m.author === 'ASSISTANT' && m.body === supportHoldingLine())
    const withinWindow =
      recentHolding && Date.now() - recentHolding.createdAt.getTime() < HOLDING_LINE_COOLDOWN_MS
    if (!withinWindow) {
      await db.supportMessage.create({
        data: {
          caseId: supportCase.id,
          author: 'ASSISTANT',
          body: supportHoldingLine(),
        },
      })
    }
    await sendSupportOwnerPing({
      heading: 'Support: needs you (agent replied)',
      caseId: supportCase.id,
      agentName: supportCase.stakeholder.name,
      agentEmail: supportCase.stakeholder.email,
      excerpt: params.triggerBody,
      reason: supportCase.handoffReason ?? 'follow_up',
      urgent: supportCase.urgent,
    })
    return
  }

  if (!isSupportAiConfigured()) {
    await db.supportCase.update({
      where: { id: supportCase.id },
      data: { assistantHandedOffAt: new Date(), handoffReason: 'assistant_unconfigured' },
    })
    await db.supportMessage.create({
      data: {
        caseId: supportCase.id,
        author: 'ASSISTANT',
        body: supportFallbackReply(),
      },
    })
    await sendSupportOwnerPing({
      heading: 'Support: new request',
      caseId: supportCase.id,
      agentName: supportCase.stakeholder.name,
      agentEmail: supportCase.stakeholder.email,
      excerpt: params.triggerBody,
      reason: 'assistant_unconfigured',
    })
    return
  }

  let reply: string
  let handoff: { reason: string; urgent: boolean } | null = null
  let model: string | null = null
  try {
    const generated = await generateKiviloSupportReply({
      stakeholderId: supportCase.stakeholderId,
      locale: params.locale ?? supportCase.locale,
      source: params.source,
      transcript: supportCase.messages.map((m) => ({ author: m.author, body: m.body })),
    })
    reply = generated.reply
    handoff = generated.handoff
    model = generated.model
  } catch (error) {
    console.error('Support AI turn failed:', error instanceof Error ? error.message : 'unknown')
    reply = supportFallbackReply()
    handoff = { reason: 'assistant_unavailable', urgent: false }
  }

  const now = new Date()
  const savedTurn = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "SupportCase" WHERE "id" = ${supportCase.id} FOR UPDATE`
    const current = await tx.supportCase.findUnique({
      where: { id: supportCase.id },
      include: {
        messages: {
          where: { author: 'CUSTOMER' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true },
        },
      },
    })
    if (
      !current ||
      current.status !== 'OPEN' ||
      current.assistantHandedOffAt !== null ||
      current.messages[0]?.id !== params.triggerMessageId
    ) {
      return false
    }
    await tx.supportMessage.create({
      data: {
        caseId: supportCase.id,
        author: 'ASSISTANT',
        body: reply,
        model,
      },
    })
    await tx.supportCase.update({
      where: { id: supportCase.id },
      data: {
        lastReplyAt: now,
        ...(handoff
          ? {
              assistantHandedOffAt: now,
              handoffReason: handoff.reason,
              urgent: handoff.urgent,
            }
          : {}),
      },
    })
    return true
  })

  if (!savedTurn) return

  if (handoff) {
    await sendSupportOwnerPing({
      heading: `Support: needs you (${handoff.reason})`,
      caseId: supportCase.id,
      agentName: supportCase.stakeholder.name,
      agentEmail: supportCase.stakeholder.email,
      excerpt: params.triggerBody,
      reason: handoff.reason,
      urgent: handoff.urgent,
    })
  } else {
    await sendSupportAiHandledLog({
      caseId: supportCase.id,
      agentName: supportCase.stakeholder.name,
      agentEmail: supportCase.stakeholder.email,
      customerExcerpt: params.triggerBody,
      assistantReply: reply,
      model,
    })
  }
}

export async function sendCustomerSupportMessage(
  stakeholderId: string,
  rawInput: unknown,
  options: { awaitAi?: boolean } = {},
) {
  const input = sendCustomerMessageSchema.parse(rawInput)
  const now = new Date()

  if (input.clientId) {
    const existing = await db.supportMessage.findUnique({
      where: { clientId: input.clientId },
      include: { supportCase: true },
    })
    if (existing) {
      if (existing.supportCase.stakeholderId !== stakeholderId) {
        throw new Error('Invalid support message request')
      }
      const overview = await getCustomerSupportOverview(stakeholderId)
      return { ...overview, messageId: existing.id }
    }
  }

  let saved: { caseId: string; messageId: string; locale: string | null }
  try {
    saved = await db.$transaction(async (tx) => {
      let targetCase = input.caseId
        ? await tx.supportCase.findFirst({
            where: { id: input.caseId, stakeholderId, status: { not: 'CLOSED' } },
          })
        : await tx.supportCase.findFirst({
            where: { stakeholderId, status: { not: 'CLOSED' } },
            orderBy: { updatedAt: 'desc' },
          })

      if (!targetCase) {
        targetCase = await tx.supportCase.create({
          data: {
            stakeholderId,
            subject: deriveSupportSubject(input.body),
            status: 'OPEN',
            source: input.source,
            locale: input.locale ?? null,
            lastCustomerAt: now,
          },
        })
      } else {
        targetCase = await tx.supportCase.update({
          where: { id: targetCase.id },
          data: {
            status: 'OPEN',
            lastCustomerAt: now,
            resolvedAt: null,
            ...(input.locale ? { locale: input.locale } : {}),
          },
        })
      }

      const message = await tx.supportMessage.create({
        data: {
          caseId: targetCase.id,
          author: 'CUSTOMER',
          authorId: stakeholderId,
          body: input.body,
          clientId: input.clientId ?? null,
        },
      })

      return { caseId: targetCase.id, messageId: message.id, locale: targetCase.locale }
    })
  } catch (error) {
    if (
      input.clientId &&
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      const raced = await db.supportMessage.findUnique({
        where: { clientId: input.clientId },
        include: { supportCase: true },
      })
      if (raced?.supportCase.stakeholderId === stakeholderId) {
        const overview = await getCustomerSupportOverview(stakeholderId)
        return { ...overview, messageId: raced.id }
      }
      throw new Error('Invalid support message request')
    }
    throw error
  }

  const runTask = () =>
    runSupportAssistantTurn({
      caseId: saved.caseId,
      triggerMessageId: saved.messageId,
      triggerBody: input.body,
      source: input.source,
      locale: saved.locale,
    })

  if (options.awaitAi) {
    await runTask()
  } else {
    try {
      after(runTask)
    } catch {
      void runTask()
    }
  }

  const overview = await getCustomerSupportOverview(stakeholderId)
  return { ...overview, messageId: saved.messageId }
}

export async function listAdminSupportCases(statusFilter?: string) {
  await requireAdmin()
  const where =
    statusFilter === 'NEEDS_REPLY'
      ? { status: { in: ['OPEN' as const, 'PENDING' as const] }, assistantHandedOffAt: { not: null } }
      : statusFilter && ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'].includes(statusFilter)
        ? { status: statusFilter as 'OPEN' | 'PENDING' | 'RESOLVED' | 'CLOSED' }
        : {}

  const [cases, waitingCount] = await Promise.all([
    db.supportCase.findMany({
      where,
      orderBy: [{ urgent: 'desc' }, { updatedAt: 'desc' }],
      take: 60,
      include: {
        stakeholder: { select: { id: true, name: true, email: true, country: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            author: true,
            body: true,
            model: true,
            createdAt: true,
          },
        },
      },
    }),
    db.supportCase.count({
      where: { status: 'OPEN', assistantHandedOffAt: { not: null } },
    }),
  ])

  const usageMap = new Map<string, Awaited<ReturnType<typeof stagingUsageForActor>> | null>()
  await Promise.all(
    [...new Set(cases.map((c) => c.stakeholderId))].map(async (sid) => {
      usageMap.set(sid, await stagingUsageForActor(sid, null).catch(() => null))
    }),
  )

  return {
    waitingCount,
    cases: cases.map((c) => {
      const usage = usageMap.get(c.stakeholderId)
      return {
        id: c.id,
        subject: c.subject,
        status: c.status,
        handedOffAt: c.assistantHandedOffAt?.toISOString() ?? null,
        handoffReason: c.handoffReason,
        urgent: c.urgent,
        source: c.source,
        locale: c.locale,
        lastCustomerAt: c.lastCustomerAt.toISOString(),
        lastReplyAt: c.lastReplyAt?.toISOString() ?? null,
        updatedAt: c.updatedAt.toISOString(),
        agent: {
          id: c.stakeholder.id,
          name: c.stakeholder.name,
          email: c.stakeholder.email,
          country: c.stakeholder.country,
          plan: usage?.unlimited ? 'UNLIMITED' : (usage?.plan ?? 'FREE'),
        },
        messages: c.messages.map((m) => ({
          id: m.id,
          author: m.author,
          body: m.body,
          model: m.model,
          createdAt: m.createdAt.toISOString(),
        })),
      }
    }),
  }
}

export async function postSupportStaffReply(
  caseId: string,
  authorId: string | null,
  rawInput: unknown,
) {
  const input = adminReplySchema.parse(rawInput)
  const now = new Date()

  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "SupportCase" WHERE "id" = ${caseId} FOR UPDATE`
    const existing = await tx.supportCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        stakeholderId: true,
        subject: true,
        status: true,
        assistantHandedOffAt: true,
        stakeholder: { select: { name: true, email: true } },
      },
    })
    if (!existing) throw new Error('Support case not found')

    const message = await tx.supportMessage.create({
      data: {
        caseId,
        author: input.kind,
        authorId,
        body: input.body,
      },
    })

    let nextStatus = existing.status
    if (input.kind === 'STAFF') {
      nextStatus = input.nextStatus ?? 'PENDING'
      await tx.supportCase.update({
        where: { id: caseId },
        data: {
          status: nextStatus,
          lastReplyAt: now,
          assistantHandedOffAt: existing.assistantHandedOffAt ?? now,
          ...(nextStatus === 'RESOLVED' ? { resolvedAt: now } : {}),
        },
      })

      const excerpt = input.body.length > 140 ? `${input.body.slice(0, 137).trim()}...` : input.body
      await tx.notification.create({
        data: {
          recipientId: existing.stakeholderId,
          tenancyId: null,
          kind: 'SUPPORT_REPLY',
          title: 'Reply from Kivilo Support',
          body: excerpt,
          href: '/support',
          dedupeKey: `support-reply:${message.id}`,
        },
      })
    }
    return {
      message,
      caseSubject: existing.subject,
      agentName: existing.stakeholder.name,
      agentEmail: existing.stakeholder.email,
      status: nextStatus,
    }
  })

  if (input.kind === 'STAFF') {
    scheduleNotificationDelivery()
  }
  return result
}

export async function replyToSupportCaseAsStaff(caseId: string, rawInput: unknown) {
  const admin = await requireAdmin()
  const result = await postSupportStaffReply(caseId, admin.id, rawInput)
  return result.message
}

export async function setSupportCaseStatus(caseId: string, rawInput: unknown) {
  const { status } = adminStatusSchema.parse(rawInput)
  const now = new Date()
  return db.supportCase.update({
    where: { id: caseId },
    data: {
      status,
      ...(status === 'RESOLVED' || status === 'CLOSED' ? { resolvedAt: now } : { resolvedAt: null }),
    },
    select: { id: true, status: true, subject: true, updatedAt: true },
  })
}

export async function updateSupportCaseStatusAsAdmin(caseId: string, rawInput: unknown) {
  await requireAdmin()
  const updated = await setSupportCaseStatus(caseId, rawInput)
  return { id: updated.id, status: updated.status, updatedAt: updated.updatedAt }
}
