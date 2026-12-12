import type { Messages } from '@/lib/i18n'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { agencyList } from '@/lib/agency'
import { preferredWorkspace, workspaceCookieName } from '@/lib/web-workspace'
import { WorkspaceSelector } from '@/components/workspace-selector'

/// The workspace a list page shows: the one asked for, else the remembered one, checked
/// against current membership. Only narrows; the data layer still authorizes every row.
export async function chosenWorkspace(agentId: string, requested: string | string[] | undefined) {
  const [directory, cookieStore] = await Promise.all([agencyList(agentId), cookies()])
  const asked = typeof requested === 'string' ? requested : undefined
  if (asked && asked !== 'personal' && asked !== 'all' && !directory.agencies.some((team) => team.id === asked)) notFound()
  const workspace = preferredWorkspace(asked ?? cookieStore.get(workspaceCookieName(agentId))?.value, directory.agencies)
  const filters = workspace === 'personal' ? { personal: true } : workspace === 'all' ? { mine: true } : { agencyId: workspace }
  const newWorkspace = workspace === 'all' ? preferredWorkspace(undefined, directory.agencies, false) : workspace
  return {
    directory,
    workspace,
    asked,
    filters,
    moveOutHref: `/inspections/move-out?workspace=${encodeURIComponent(newWorkspace)}`,
    newHref: `/inspections/new?workspace=${encodeURIComponent(newWorkspace)}`,
  }
}

export function WorkspaceSection({
  w,
  agentId,
  chosen: { directory, workspace, asked },
  path,
}: {
  agentId: string
  w: Messages['pwa']
  chosen: Awaited<ReturnType<typeof chosenWorkspace>>
  path: string
}) {
  // Keep solo agents focused on their properties/repairs/studio above the fold;
  // team creation lives in a quiet footer link instead of a giant card on top.
  if (directory.agencies.length === 0 && directory.invitations.length === 0) {
    return null
  }
  const selectedTeam = directory.agencies.find((team) => team.id === workspace)
  return (
    <section className="mb-6 rounded-lg border border-gray-200 bg-white p-4" aria-label={w.chooseWorkspace}>
      <div className="flex flex-wrap items-end gap-3">
        <WorkspaceSelector agentId={agentId} teams={directory.agencies} workspace={workspace} rememberInitial={asked !== undefined} path={path} />
        {selectedTeam ? (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Link href={`/team/${selectedTeam.id}`} className="action-secondary px-3 text-center text-sm">{w.manageTeam}</Link>
            <Link href="/team" className="action-secondary px-3 text-center text-sm">{w.createOrJoinTeam}</Link>
          </div>
        ) : (
          <div className="action-group w-full sm:w-auto">
            <Link href="/team" className="action-secondary">{w.createOrJoinTeam}</Link>
          </div>
        )}
      </div>
      <p className="mt-3 text-sm text-gray-600">
        {selectedTeam
          ? selectedTeam.role === 'AGENT'
            ? w.workspaceAgentNote
            : w.workspaceManagerNote
          : workspace === 'personal'
            ? w.workspacePersonalNote
            : w.workspaceAllNote}
      </p>
      {directory.invitations.length > 0 && (
        <Link href="/team" className="text-link mt-3 inline-flex min-h-11 items-center text-sm">{w.viewInvitations(directory.invitations.length)}
        </Link>
      )}
    </section>
  )
}

export function WorkspaceTeamFooter({
  w,
  chosen: { directory },
}: {
  w: Messages['pwa']
  chosen: Awaited<ReturnType<typeof chosenWorkspace>>
}) {
  if (directory.agencies.length > 0 || directory.invitations.length > 0) {
    return null
  }
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-4 text-sm text-gray-600">
      <span>{w.noTeamsHint}</span>
      <Link href="/team" className="text-link inline-flex min-h-11 items-center font-medium">
        {w.createOrJoinTeam}
      </Link>
    </div>
  )
}
