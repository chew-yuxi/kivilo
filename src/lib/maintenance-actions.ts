'use server'

import { revalidatePath } from 'next/cache'
import { ZodError } from 'zod'
import { requireStakeholder } from '@/lib/auth'
import {
  addMaintenanceComment,
  addMaintenanceVisit,
  answerResponsibility,
  proposeResponsibility,
  updateMaintenanceCase,
  verifyMaintenanceVisit,
} from '@/lib/maintenance'

export type RepairActionResult = { ok: true } | { ok: false; error: string }

function formatActionError(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message || 'Check the entered values and try again.'
  }
  if (error instanceof Error && error.message) {
    if (/not found/i.test(error.message)) {
      return 'This repair could not be updated. Refresh the page and try again.'
    }
    return error.message
  }
  return 'Could not complete that action right now. Please try again.'
}

function revalidateRepair(caseId: string) {
  revalidatePath('/repairs')
  revalidatePath(`/repairs/${caseId}`)
}

export async function updateRepairStatusAction(
  caseId: string,
  input: { status: 'ACKNOWLEDGED' | 'CLOSED_NO_ACTION'; resolutionReason?: string | null },
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await updateMaintenanceCase(caseId, actor.id, input)
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function addRepairVisitAction(
  caseId: string,
  input: {
    scheduledAt?: string | null
    completedAt?: string | null
    notes?: string | null
    cost?: string | null
  },
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await addMaintenanceVisit(caseId, actor.id, {
      providerId: null,
      scheduledAt: input.scheduledAt || null,
      completedAt: input.completedAt || null,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      cost: input.cost?.trim() ? input.cost.trim() : null,
    })
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function verifyRepairVisitAction(
  caseId: string,
  visitId: string,
  input: { outcome: 'FIXED' | 'NOT_FIXED'; note?: string | null },
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await verifyMaintenanceVisit(caseId, visitId, actor.id, {
      outcome: input.outcome,
      note: input.note?.trim() ? input.note.trim() : null,
    })
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function proposeRepairCostSplitAction(
  caseId: string,
  input: {
    arrangedBy: 'LANDLORD' | 'TENANT'
    payer: 'LANDLORD' | 'TENANT' | 'SHARED'
    tenantCap?: string | null
    basis: 'MINOR_REPAIR_CLAUSE' | 'TENANT_CAUSED' | 'FAIR_WEAR' | 'LANDLORD_OBLIGATION' | 'OTHER'
    reason: string
    clauseRef?: string | null
  },
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await proposeResponsibility(caseId, actor.id, {
      arrangedBy: input.arrangedBy,
      payer: input.payer,
      tenantCap: input.payer === 'SHARED' ? (input.tenantCap?.trim() || null) : null,
      basis: input.basis,
      reason: input.reason.trim(),
      clauseRef: input.clauseRef?.trim() ? input.clauseRef.trim() : null,
    })
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function answerRepairCostSplitAction(
  caseId: string,
  proposalId: string,
  input:
    | { decision: 'ACCEPT'; note?: string | null }
    | { decision: 'REJECT'; note: string }
    | { decision: 'WITHDRAW' },
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await answerResponsibility(caseId, proposalId, actor.id, input)
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}

export async function addRepairNoteAction(
  caseId: string,
  body: string,
): Promise<RepairActionResult> {
  const actor = await requireStakeholder()
  try {
    await addMaintenanceComment(caseId, actor.id, { body })
    revalidateRepair(caseId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: formatActionError(error) }
  }
}
