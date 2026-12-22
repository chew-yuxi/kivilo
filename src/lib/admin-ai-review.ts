import { z } from 'zod'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/admin'
import { runStructuredAiJson } from '@/lib/ai-provider'
import {
  collectAnonymizedMetricsForReview,
  type AnonymizedReviewMetrics,
} from '@/lib/admin-analytics'
import { sendOpsDigestAlert } from '@/lib/support-alerts'

export const adminAiDigestSchema = z.object({
  healthStatus: z.enum(['healthy', 'watch', 'attention']),
  summary: z.string().trim().min(10).max(800),
  topWins: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
  risksAndDropoffs: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
  supportThemes: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
  recommendedActions: z.array(z.string().trim().min(1).max(220)).max(5).default([]),
})

export type AdminAiReviewOutput = z.infer<typeof adminAiDigestSchema>

export async function generateReviewFromMetrics(metrics: AnonymizedReviewMetrics): Promise<{
  data: AdminAiReviewOutput
  model: string
}> {
  const system = [
    'You are the principal product & operations analyst for Kivilo (a Singapore/Malaysia real estate property inspection, check-in/check-out, tenancy renewal, CEA compliance, and virtual staging platform).',
    'Review the aggregated, anonymized telemetry JSON carefully and write an executive product and ops review.',
    'Product context:',
    '- Internal founder, QA, and App Store/Google Play reviewer accounts are already excluded from these numbers.',
    '- Rental agents run handovers and renewals on lease cadence (every few weeks, not daily), so evaluate small pilot cohorts calmly without overstating low daily frequency as churn.',
    '- Agents often export virtually staged photos directly to property portals (such as PropertyGuru or 99.co) rather than publishing a standalone Kivilo link, so zero published listings does not mean virtual staging is unused.',
    'Rules:',
    '- Be strictly empirical and cite only numbers present in the input JSON.',
    '- Never invent revenue figures or metrics that are zero or missing.',
    '- Never use em dashes (U+2014). Use colons, commas, parentheses, or periods instead.',
    '- Prioritize concrete bottlenecks (funnel drop-offs, CEA compliance adoption, staging engagement, support escalations, client error spikes).',
    'Return ONLY valid JSON matching:',
    '{"healthStatus":"healthy"|"watch"|"attention","summary":string,"topWins":string[],"risksAndDropoffs":string[],"supportThemes":string[],"recommendedActions":string[]}',
  ].join('\n')

  return runStructuredAiJson({
    task: 'admin_review',
    system,
    user: `Anonymized product metrics (${metrics.periodDays}-day review):\n${JSON.stringify(metrics, null, 2)}`,
    maxTokens: 1400,
    timeoutMs: 25_000,
    parse: (value) => adminAiDigestSchema.parse(value),
  })
}

export async function runAdminAiReview(options: {
  periodDays?: number
  createdById?: string | null
  notifyTelegram?: boolean
} = {}) {
  const periodDays = options.periodDays ?? 7
  const metrics = await collectAnonymizedMetricsForReview(periodDays)
  const { data, model } = await generateReviewFromMetrics(metrics)

  const digest = await db.adminAiDigest.create({
    data: {
      periodDays,
      model,
      summary: data.summary,
      highlights: {
        healthStatus: data.healthStatus,
        topWins: data.topWins,
        risksAndDropoffs: data.risksAndDropoffs,
        supportThemes: data.supportThemes,
        recommendedActions: data.recommendedActions,
      },
      metrics,
      createdById: options.createdById ?? null,
    },
  })

  if (options.notifyTelegram) {
    const lines = [
      `Kivilo AI Product Brief (${data.healthStatus.toUpperCase()}, ${model})`,
      data.summary,
      ...(data.recommendedActions.length > 0
        ? [`Next actions:\n${data.recommendedActions.map((a) => `- ${a}`).join('\n')}`]
        : []),
    ]
    await sendOpsDigestAlert(lines.join('\n\n'))
  }

  return digest
}

export async function listAdminAiDigests(limit = 7) {
  await requireAdmin()
  const rows = await db.adminAiDigest.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return rows.map((row) => ({
    id: row.id,
    periodDays: row.periodDays,
    model: row.model,
    summary: row.summary,
    highlights: row.highlights as AdminAiReviewOutput,
    createdAt: row.createdAt.toISOString(),
  }))
}
