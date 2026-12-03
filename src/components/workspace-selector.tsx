'use client'

import { useEffect, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { rememberWorkspace, type WorkspaceTeam } from '@/lib/web-workspace'
import { usePwa } from '@/components/locale'

export function WorkspaceSelector({
  agentId,
  teams,
  workspace,
  rememberInitial,
  path = '/inspections',
}: {
  agentId: string
  teams: WorkspaceTeam[]
  workspace: string
  rememberInitial: boolean
  path?: string
}) {
  const w = usePwa()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  useEffect(() => {
    if (rememberInitial) rememberWorkspace(agentId, workspace)
  }, [agentId, workspace, rememberInitial])

  return (
    <label className="block min-w-0 basis-full text-sm font-medium sm:flex-1">
      {w.workspace}
      <select
        className="field mt-1"
        value={workspace}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value
          rememberWorkspace(agentId, next)
          const params = new URLSearchParams(searchParams.toString())
          params.set('workspace', next)
          startTransition(() => router.push(`${path}?${params.toString()}`))
        }}
      >
        <option value="all">{w.allProperties}</option>
        <option value="personal">{w.personal}</option>
        {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
    </label>
  )
}
