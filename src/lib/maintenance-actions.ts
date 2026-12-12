'use server'

import { revalidatePath } from 'next/cache'
import { z, ZodError } from 'zod'
import { requireStakeholder } from '@/lib/auth'
import {
  addMaintenanceComment,
  addMaintenanceVisit,
  answerResponsibility,
  createMaintenanceCase,
  proposeResponsibility,
  updateMaintenanceCase,
  verifyMaintenanceVisit,
} from '@/lib/maintenance'

export type RepairActionResult = { ok: true } | { ok: false; error: string }
export type CreateRepairActionResult = { ok: true; id: string } | { ok: false; error: string }

const idSchema = z.string().trim().min(1).max(128)

const createRepairInputSchema = z.object({
  tenancyId: idSchema,
  category: z.enum([
    'APPLIANCE',
    'PLUMBING',
    'LOCKSMITH',
    'ELECTRICAL',
    'AIR_CONDITIONING',
    'STRUCTURAL',
    'PEST',
    'OTHER',
  ]),
  priority: z.enum(['ROUTINE', 'URGENT', 'SAFETY_EMERGENCY']),
  title: z.string().trim().min(1, 'Enter a short title for the repair.').max(120),
  description: z.string().trim().min(1, 'Describe what needs to be repaired.').max(4000),
})

const updateStatusInputSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'CLOSED_NO_ACTION']),
  resolutionReason: z.string().trim().max(1000).nullable().optional(),
})

const addVisitInputSchema = z.object({
  scheduledAt: z.string().trim().max(64).nullable().optional(),
  completedAt: z.string().trim().max(64).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  cost: z.string().trim().max(32).nullable().optional(),
})

const verifyVisitInputSchema = z.object({
  outcome: z.enum(['FIXED', 'NOT_FIXED']),
  note: z.string().trim().max(2000).nullable().optional(),
})

const proposeCostSplitInputSchema = z.object({
  arrangedBy: z.enum(['LANDLORD', 'TENANT']),
  payer: z.enum(['LANDLORD', 'TENANT', 'SHARED']),
  tenantCap: z.string().trim().max(32).nullable().optional(),
  basis: z.enum([
    'MINOR_REPAIR_CLAUSE',
    'TENANT_CAUSED',
    'FAIR_WEAR',
    'LANDLORD_OBLIGATION',
    'OTHER',
  ]),
  reason: z.string().trim().min(1, 'Add a short reason for this cost split.').max(1000),
  clauseRef: z.string().trim().max(120).nullable().optional(),
})

const answerCostSplitInputSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('ACCEPT'), note: z.string().trim().max(1000).nullable().optional() }),
  z.object({ decision: z.literal('REJECT'), note: z.string().trim().min(1, 'Enter a reason before declining.').max(1000) }),
  z.object({ decision: z.literal('WITHDRAW') }),
])

const noteBodySchema = z.string().trim().min(1, 'Enter a note before posting.').max(4000)

const SAFE_ERROR_MESSAGES = new Map<string, string>([
  ['Invalid maintenance status transition', 'This repair cannot move to that status right now.'],
  ['Closing without action requires a reason', 'Enter a reason before closing without action.'],
  ['Only one cost split proposal can be pending at a time', 'Wait for or withdraw the pending cost split before sending a new one.'],
  ['A shared split needs the amount the tenant pays, and only a shared split has one', 'Enter the tenant cap amount for a shared split.'],
  ['After evidence requires a completed visit', 'Record a completed visit before attaching after photos.'],
  ['Maintenance evidence has not reached storage', 'The file upload did not finish. Please try again.'],
  ['Uploaded file does not match its declared type.', 'Choose a valid JPEG, PNG, WebP, PDF, or MP4 file.'],
  ['Uploaded file exceeds the maximum allowed size.', 'That file is too large to upload.'],
  ['The move-in defect window is fixed after the tenant signs', 'The move-in defect window is fixed after the tenant signs.'],
])

function formatActionError(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message || 'Check the entered values and try again.'
  }
  if (error instanceof Error && error.message) {
    if (/not found/i.test(error.message)) {
      return 'This repair could not be updated. Refresh the page and try again.'
    }
    const safe = SAFE_ERROR_MESSAGES.get(error.message)
    if (safe) return safe
  }
  console.error('[repair-action]', error)
  return 'Something went wrong. Please try again.'
}

function revalidateRepair(caseId: string) {
  revalidatePath('/repairs')
  revalidatePath(`/repairs/${caseId}`)
}

export async function createRepairCaseAction(
  input: unknown,
): Promise<CreateRepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const parsed = createRepairInputSchema.parse(input)
    const created = await createMaintenanceCase(parsed.tenancyId, actor.id, {
      category: parsed.category,
      priority: parsed.priority,
      title: parsed.title,
      description: parsed.description,
    })
    revalidatePath('/repairs')
    return { ok: true, id: created.id }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function updateRepairStatusAction(
  caseId: unknown,
  input: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const parsed = updateStatusInputSchema.parse(input)
    await updateMaintenanceCase(validCaseId, actor.id, {
      status: parsed.status,
      resolutionReason: parsed.resolutionReason || null,
    })
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function addRepairVisitAction(
  caseId: unknown,
  input: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const parsed = addVisitInputSchema.parse(input)
    await addMaintenanceVisit(validCaseId, actor.id, {
      providerId: null,
      scheduledAt: parsed.scheduledAt || null,
      completedAt: parsed.completedAt || null,
      notes: parsed.notes ? parsed.notes : null,
      cost: parsed.cost ? parsed.cost : null,
    })
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function verifyRepairVisitAction(
  caseId: unknown,
  visitId: unknown,
  input: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const validVisitId = idSchema.parse(visitId)
    const parsed = verifyVisitInputSchema.parse(input)
    await verifyMaintenanceVisit(validCaseId, validVisitId, actor.id, {
      outcome: parsed.outcome,
      note: parsed.note ? parsed.note : null,
    })
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function proposeRepairCostSplitAction(
  caseId: unknown,
  input: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const parsed = proposeCostSplitInputSchema.parse(input)
    await proposeResponsibility(validCaseId, actor.id, {
      arrangedBy: parsed.arrangedBy,
      payer: parsed.payer,
      tenantCap: parsed.payer === 'SHARED' ? (parsed.tenantCap || null) : null,
      basis: parsed.basis,
      reason: parsed.reason,
      clauseRef: parsed.clauseRef ? parsed.clauseRef : null,
    })
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function answerRepairCostSplitAction(
  caseId: unknown,
  proposalId: unknown,
  input: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const validProposalId = idSchema.parse(proposalId)
    const parsed = answerCostSplitInputSchema.parse(input)
    await answerResponsibility(validCaseId, validProposalId, actor.id, parsed)
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function addRepairNoteAction(
  caseId: unknown,
  body: unknown,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    const validCaseId = idSchema.parse(caseId)
    const validBody = noteBodySchema.parse(body)
    await addMaintenanceComment(validCaseId, actor.id, { body: validBody })
    revalidateRepair(validCaseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}
