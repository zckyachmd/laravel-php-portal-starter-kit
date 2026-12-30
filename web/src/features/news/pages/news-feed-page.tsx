import { useNavigate, useParams } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
} from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import { useDashboardIdentity } from '@/features/dashboard/components/dashboard-header'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthOperationFeedback } from '@/features/auth'
import {
  getNewsList,
  getNewsDetail,
  markNewsRead,
  getNewsOptions,
} from '../api/news-client'
import { NewsFeed, type NewsFeedFilters } from '../components/news-feed'
import type { NewsContext, NewsView } from '../news-state'
import { validateNewsSearch } from '../news-route-state'
function queryView<T>(
  query: {
    isError: boolean
    isPending: boolean
    data: T | undefined
    error: unknown
  },
  enabled: boolean,
): NewsView<T> {
  if (!enabled || (query.isError && accessDenied(query.error)))
    return { kind: 'unavailable' }
  if (query.isError) return { kind: 'error' }
  if (query.isPending || query.data === undefined) return { kind: 'loading' }
  return { kind: 'ready', data: query.data }
}
function Feed({
  context,
  eligible = true,
}: {
  context: NewsContext
  eligible?: boolean
}) {
  const session = useSessionIdentity(),
    client = useQueryClient(),
    { language, t } = useAuthLanguage(),
    navigate = useNavigate(),
    { timezone } = useDashboardIdentity(),
    action = useAuthAction()
  const identity = authBoundaryIdentity(session),
    account = session.user?.id ?? '',
    team = context.kind === 'team' ? context.teamId : undefined
  const enabled =
    eligible &&
    !!account &&
    (team
      ? ['authenticated', 'team_workspace'].includes(session.state)
      : session.state === 'authenticated' &&
        session.capabilities.includes('announcements.view'))
  const route = usePageRouteState(validateNewsSearch),
    filters: NewsFeedFilters = {
      search: route.value.search ?? '',
      audience: team ? (route.value.audience ?? 'all') : 'all',
      unread: route.value.unread ?? false,
    },
    selected = route.value.id ?? null
  const prefix = ['news', account, identity, team ?? 'app'],
    settings = {
      enabled,
      retry: false,
      gcTime: 0,
      refetchOnWindowFocus: 'always' as const,
      refetchOnReconnect: 'always' as const,
      refetchInterval: 30000,
    }
  const rows = useFilteredQuery({
    filterScope: prefix,
    queryKey: [...prefix, 'list', filters],
    queryFn: ({ signal }) => getNewsList(team, filters, signal),
    placeholderData: (previous) => previous,
    ...settings,
  })
  const detail = useQuery({
    queryKey: [...prefix, 'detail', selected],
    queryFn: ({ signal }) => getNewsDetail(team, selected ?? '', signal),
    ...settings,
    enabled: enabled && !!selected && !rows.isError,
  })
  const management = useQuery({
    queryKey: [...prefix, 'management-options'],
    queryFn: ({ signal }) => getNewsOptions(team, signal),
    ...settings,
    enabled:
      enabled &&
      !rows.isError &&
      (team ? true : session.capabilities.includes('announcements.manage')),
  })
  const managementAction =
    management.isSuccess && !management.isError && enabled ? (
      <Button
        variant="outline"
        onClick={() =>
          team
            ? void navigate({
                to: '/workspace/$teamId/news/manage',
                params: { teamId: team },
              })
            : void navigate({ to: '/news/manage' })
        }
      >
        {t('Manage announcements', 'Kelola pengumuman')}
      </Button>
    ) : null
  const mark = (ids: string[]) =>
    void action.run(async () => {
      if (
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
        identity
      )
        return
      await markNewsRead(team, ids)
      if (
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
        identity
      )
        return
      await client.invalidateQueries({ queryKey: ['news', account] })
      await client.invalidateQueries({
        queryKey: ['account', account, 'notifications'],
      })
    })
  return (
    <>
      <NewsFeed
        managementAction={managementAction}
        view={queryView(rows, enabled)}
        detail={selected ? queryView(detail, enabled && !rows.isError) : null}
        selectedId={selected}
        context={context}
        now={Date.now()}
        filters={filters}
        onFilters={(next) =>
          route.update(
            {
              ...next,
              search: next.search || undefined,
              audience: next.audience === 'all' ? undefined : next.audience,
              unread: next.unread || undefined,
              id: undefined,
            },
            { replace: next.search !== filters.search },
          )
        }
        onOpen={(id) => {
          if (!rows.isPlaceholderData) route.update({ id })
        }}
        onBack={() => route.update({ id: undefined })}
        formatDate={(value) =>
          new Intl.DateTimeFormat(language, {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: timezone,
          }).format(new Date(value))
        }
        canMarkVisibleRead={!action.busy && !rows.isPlaceholderData}
        onMarkVisibleRead={mark}
        onRetry={() => void rows.refetch()}
      />
      <AuthOperationFeedback error={action.error} operationId="news.read" />
    </>
  )
}
export function NewsFeedPage() {
  const list = useWorkspaceList(true)
  return <Feed context={{ kind: 'console', teamsEnabled: list.isSuccess }} />
}
export function WorkspaceNewsFeedPage() {
  const { teamId } = useParams({ strict: false }),
    list = useWorkspaceList(),
    membership =
      !list.isError && list.data
        ? eligibleWorkspace(list.data, teamId)
        : undefined
  return (
    <TeamContextShell
      teams={!list.isError ? (list.data ?? []) : []}
      membership={membership}
    >
      {list.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <Feed
          context={{
            kind: 'team',
            teamId: teamId ?? '',
            teamName: membership?.name ?? '',
          }}
          eligible={!!membership}
        />
      )}
    </TeamContextShell>
  )
}
