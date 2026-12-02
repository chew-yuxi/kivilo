import { authed } from '@/lib/api/route'
import { deleteMaintenanceCase, maintenanceCaseDetail, updateMaintenanceCase } from '@/lib/maintenance'

export const dynamic = 'force-dynamic'

export const GET = authed(async (stakeholder, { caseId }: { caseId: string }) =>
  maintenanceCaseDetail(caseId, stakeholder.id))

export const PATCH = authed(async (stakeholder, { caseId }: { caseId: string }, request) => {
  await updateMaintenanceCase(caseId, stakeholder.id, await request.json())
  return { ok: true }
})

export const DELETE = authed(async (stakeholder, { caseId }: { caseId: string }) => {
  await deleteMaintenanceCase(caseId, stakeholder.id)
  return { ok: true }
})
