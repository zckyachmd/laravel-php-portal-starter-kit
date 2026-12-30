import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { useDashboardIdentity } from '@/features/dashboard/components/dashboard-header'
import { getNewsDashboard } from '../api/news-client'
import { NewsDashboardCard } from './news-dashboard-card'
import type { NewsContext } from '../news-state'
export function ConnectedNewsDashboard({ context }: { context: NewsContext }) {
  const session = useSessionIdentity(),
    navigate = useNavigate(),
    { language } = useAuthLanguage(),
    { timezone } = useDashboardIdentity()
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
    queryFn: ({ signal }) => getNewsDashboard(team, signal),
    enabled: permitted,
    retry: false,
    gcTime: 0,
    staleTime: 15000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: 30000,
  })
  if (!permitted || query.isError || !query.isSuccess) return null
  const open = (id?: string) =>
    team
      ? void navigate({
          to: '/workspace/$teamId/news',
          params: { teamId: team },
          search: { id },
        })
      : void navigate({ to: '/news', search: { id } })
  return (
    <NewsDashboardCard
      view={{ kind: 'ready', data: query.data }}
      context={context}
      now={Date.now()}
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
