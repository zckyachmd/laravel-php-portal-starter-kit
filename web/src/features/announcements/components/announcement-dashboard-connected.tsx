import { useAnnouncementClock } from '../use-announcement-clock'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { useDashboardIdentity } from '@/features/dashboard/components/use-dashboard-identity'
import { getAnnouncementDashboard } from '../api/announcement-client'
import { AnnouncementDashboardCard } from './announcement-dashboard-card'
import type { AnnouncementContext } from '../announcement-state'
export function ConnectedAnnouncementDashboard({
  context,
}: {
  context: AnnouncementContext
}) {
  const session = useSessionIdentity(),
    navigate = useNavigate(),
    { language } = useAuthLanguage(),
    { timezone } = useDashboardIdentity()
  const now = useAnnouncementClock()
  const team = context.kind === 'team' ? context.teamId : undefined
  const permitted =
    !!session.user &&
    (team
      ? ['authenticated', 'team_workspace'].includes(session.state)
      : session.state === 'authenticated' &&
        session.capabilities.includes('announcements.view'))
  const query = useQuery({
    queryKey: [
      'news',
      session.user?.id,
      'dashboard',
      authBoundaryIdentity(session),
      team ?? 'app',
    ],
    queryFn: ({ signal }) => getAnnouncementDashboard(team, signal),
    enabled: permitted,
    retry: false,
    gcTime: 0,
    staleTime: 15000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: 30000,
  })
  if (!permitted || query.isError) return null
  const open = (id?: string) =>
    team
      ? void navigate({
          to: '/workspace/$teamId/announcements',
          params: { teamId: team },
          search: { id },
        })
      : void navigate({ to: '/announcements', search: { id } })
  return (
    <AnnouncementDashboardCard
      view={
        query.isSuccess
          ? { kind: 'ready', data: query.data }
          : { kind: 'loading' }
      }
      context={context}
      now={now}
      formatDate={(value) =>
        new Intl.DateTimeFormat(language, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: timezone,
        }).format(new Date(value))
      }
      onOpen={open}
      onViewAll={() => open()}
    />
  )
}
