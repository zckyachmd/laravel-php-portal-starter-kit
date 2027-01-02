import { useQuery } from '@tanstack/react-query'
import { useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { getAnnouncementOptions } from '../api/announcement-client'

/** Manager navigation uses the same server admission as management itself. */
export function useAnnouncementManagementAccess(
  team?: string,
  teamAdmin?: boolean,
) {
  const session = useSessionIdentity()
  const enabled =
    !!session.user &&
    (teamAdmin !== undefined
      ? !!team &&
        teamAdmin &&
        ['authenticated', 'team_workspace'].includes(session.state)
      : session.state === 'authenticated' &&
        session.capabilities.includes('announcements.view') &&
        session.capabilities.includes('announcements.manage'))
  const query = useQuery({
    queryKey: [
      'news',
      session.user?.id,
      authBoundaryIdentity(session),
      team ?? 'app',
      'manage-access',
    ],
    queryFn: async ({ signal }) => {
      await getAnnouncementOptions(team, signal)
      return true
    },
    enabled,
    retry: false,
    staleTime: 15000,
    gcTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  return {
    allowed: enabled && query.isSuccess && !query.isError,
    pending: enabled && query.isPending,
  }
}
