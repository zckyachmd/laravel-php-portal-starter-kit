import { useQuery } from '@tanstack/react-query'
import { useSessionIdentity } from '@/features/auth'
import {
  getWorkspaces,
  workspaceKey,
  type WorkspaceMembership,
} from './workspace-state'

export function useWorkspaceList(observeOnly = false) {
  const session = useSessionIdentity()
  return useQuery({
    queryKey: workspaceKey(session.user?.id ?? ''),
    queryFn: ({ signal }) => getWorkspaces(signal),
    enabled:
      !observeOnly &&
      (session.state === 'team_workspace' || session.state === 'authenticated'),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}

export function workspaceInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return (
    (words.length === 1
      ? Array.from(words[0]).slice(0, 2).join('')
      : words
          .slice(0, 2)
          .map((part) => Array.from(part)[0])
          .join('')
    ).toUpperCase() || '?'
  )
}
export function workspaceSubtitle(
  team: WorkspaceMembership,
  t: (en: string, id: string) => string,
) {
  if (team.team_admin) return t('Team admin', 'Admin tim')
  return (
    team.roles.map((role) => role.name).join(', ') ||
    t('Team member', 'Anggota tim')
  )
}
