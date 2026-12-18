import { z } from 'zod'
import type { CddRiskLevel } from '@/generated/prisma'
import { FATF_LISTS_URL, RED_FLAG_CODES } from './cea-forms'

/// The agent's risk assessment of one client, from CEA's PMLPFTF 2025 risk factors
/// (Form B / Form U5, Form C / Form U6, and Form D). A yes to any core question or red
/// flag indicator makes the client higher risk, which needs Enhanced CDD recorded.
/// The version is stored with every assessment, so changing a question never changes
/// what an earlier one meant.
export const RISK_CHECKLIST_VERSION = 'cea-2025-06-30'

export const RISK_QUESTIONS = [
  {
    key: 'pep',
    text: 'Is the client, or a family member or close associate, a politically exposed person?',
    help: 'A current or former senior public official in Singapore or elsewhere. Starts from the client’s own declaration.',
  },
  {
    key: 'highRiskCountry',
    text: 'Is the client a national or resident of a country on the FATF black or grey list?',
    help: `FATF updates the lists in February, June and October. Check the current lists at ${FATF_LISTS_URL}.`,
  },
  {
    key: 'cash',
    text: 'Will any deposit or rent be paid in cash?',
    help: null,
  },
  {
    key: 'actingForAnother',
    text: 'Is someone else acting for the client, or paying on their behalf?',
    help: null,
  },
  {
    key: 'unusual',
    text: 'Is anything about this deal unusual?',
    help: 'For example a rent far from the market, reluctance to give details, or an ID that does not look right.',
  },
] as const

export type RiskKey = (typeof RISK_QUESTIONS)[number]['key']

export const redFlagsSchema = z.object({
  indicators: z
    .record(z.string().max(40), z.boolean())
    .refine(
      (record) => Object.keys(record).every((key) => RED_FLAG_CODES.has(key)),
      'Red flag indicators must use official CEA indicator codes (rf_1 to rf_29)',
    )
    .optional(),
  exemptionOrder: z.enum(['NO', 'YES', 'NA']).optional(),
  strConsidered: z.boolean().optional(),
  strFiled: z.boolean().optional(),
  riskConclusion: z.string().max(2000).nullable().optional(),
  submittedToEaAt: z.string().max(40).nullable().optional(),
})

export type RedFlagsInput = z.infer<typeof redFlagsSchema>

export const enhancedApprovalSchema = z.object({
  approved: z.boolean(),
  approverId: z.string(),
  approverName: z.string(),
  designation: z.string().max(120).nullable().optional(),
  approvedAt: z.string(),
  assessmentRevision: z.number().int().positive().optional(),
  alignsWithResRecommendation: z.boolean(),
  reason: z.string().max(2000).nullable().optional(),
  separationOfDutiesWarning: z.boolean(),
  soleProprietor: z.boolean().optional(),
  approverSignatureDataUrl: z.string().max(3_000_000).nullable().optional(),
})

export type EnhancedApproval = z.infer<typeof enhancedApprovalSchema>

export const enhancedDetailsSchema = z.object({
  transactionPurpose: z.enum(['OWN_STAY', 'INVESTMENT', 'OTHERS']).nullable().optional(),
  transactionPurposeOther: z.string().max(200).nullable().optional(),
  totalTransactionAmount: z.string().max(80).nullable().optional(),
  monthlyRental: z.string().max(80).nullable().optional(),
  sourceOfFundsCategories: z.array(z.string().max(100)).max(20).optional(),
  sourceOfFundsLoanInstitution: z.string().max(200).nullable().optional(),
  sourceOfFundsOther: z.string().max(500).nullable().optional(),
  sourceOfFundsDocuments: z.array(z.string().max(120)).max(20).optional(),
  sourceOfFundsBankStatementMonths: z.string().max(40).nullable().optional(),
  sourceOfFundsDocumentsOther: z.string().max(500).nullable().optional(),
  estimatedNetWorth: z.string().max(80).nullable().optional(),
  sourceOfWealthCategories: z.array(z.string().max(100)).max(20).optional(),
  sourceOfWealthCompany: z.string().max(200).nullable().optional(),
  sourceOfWealthInvestmentType: z.string().max(200).nullable().optional(),
  sourceOfWealthOther: z.string().max(500).nullable().optional(),
  sourceOfWealthDocuments: z.array(z.string().max(120)).max(20).optional(),
  sourceOfWealthDocumentsOther: z.string().max(500).nullable().optional(),
  highRiskBasis: z.string().max(2000).nullable().optional(),
  resRecommendation: z.enum(['RECOMMENDED', 'NOT_RECOMMENDED']).nullable().optional(),
  resRecommendationReason: z.string().max(2000).nullable().optional(),
})

export type EnhancedDetailsInput = z.infer<typeof enhancedDetailsSchema>

export const storedEnhancedDetailsSchema = enhancedDetailsSchema.extend({
  approval: enhancedApprovalSchema.nullable().optional(),
})

export type StoredEnhancedDetails = z.infer<typeof storedEnhancedDetailsSchema>

export const ongoingEaReviewInputSchema = z.object({
  agreesWithRes: z.boolean(),
  riskRatingAction: z.enum(['MAINTAINED', 'INCREASED', 'DECREASED']),
  followUpActions: z.string().max(1000).nullable().optional(),
  designation: z.string().trim().min(1).max(120).nullable().optional(),
  expectedAssessmentRevision: z.number().int().positive().optional(),
  expectedSubmissionSeq: z.number().int().positive().optional(),
}).strict()

export type OngoingEaReviewInput = z.infer<typeof ongoingEaReviewInputSchema>

export const storedOngoingEaReviewSchema = z.object({
  agreesWithRes: z.boolean(),
  riskRatingAction: z.enum(['MAINTAINED', 'INCREASED', 'DECREASED']),
  followUpActions: z.string().max(1000).nullable().optional(),
  actorId: z.string().optional(),
  approverName: z.string().max(120).nullable().optional(),
  designation: z.string().max(120).nullable().optional(),
  reviewedAt: z.string().max(40).nullable().optional(),
})

export const ongoingReviewSchema = z.object({
  natureOfRelationship: z.string().max(200).nullable().optional(),
  relationshipCommencedAt: z.string().max(40).nullable().optional(),
  transactionFrequency: z.string().max(120).nullable().optional(),
  reviewFrequency: z.string().max(120).nullable().optional(),
  lastReviewDate: z.string().max(40).nullable().optional(),
  nextReviewDate: z.string().max(40).nullable().optional(),
  informationStillCurrent: z.boolean().nullable().optional(),
  changedItems: z.array(z.string().max(120)).max(20).optional(),
  changedDetails: z.string().max(1000).nullable().optional(),
  updatedDocumentObtained: z.boolean().nullable().optional(),
  transactionsConsistent: z.boolean().nullable().optional(),
  unusualPatterns: z.string().max(1000).nullable().optional(),
  actionsTaken: z.string().max(1000).nullable().optional(),
  resFollowUpAction: z.enum(['NO_CHANGES', 'UPDATES_REQUIRED']).nullable().optional(),
  resFollowUpDetails: z.string().max(1000).nullable().optional(),
})

export type OngoingReviewInput = z.infer<typeof ongoingReviewSchema>

export const storedOngoingReviewSchema = ongoingReviewSchema.extend({
  eaReview: storedOngoingEaReviewSchema.nullable().optional(),
})

export type StoredOngoingReview = z.infer<typeof storedOngoingReviewSchema>

export const riskAnswersInput = z.object({
  answers: z.object(
    Object.fromEntries(RISK_QUESTIONS.map((question) => [question.key, z.boolean()])) as Record<RiskKey, z.ZodBoolean>,
  ).strict(),
  sourceOfFunds: z.string().max(2000).nullable().optional(),
  redFlags: redFlagsSchema.nullable().optional(),
  enhancedDetails: enhancedDetailsSchema.nullable().optional(),
  ongoingReview: ongoingReviewSchema.nullable().optional(),
  resSignatureDataUrl: z.string().max(3_000_000).nullable().optional(),
}).strict()

export function riskLevel(answers: Record<RiskKey, boolean>, redFlags?: RedFlagsInput | null): CddRiskLevel {
  if (RISK_QUESTIONS.some((question) => answers[question.key])) return 'HIGHER'
  if (redFlags?.indicators && Object.values(redFlags.indicators).some(Boolean)) return 'HIGHER'
  return 'STANDARD'
}
