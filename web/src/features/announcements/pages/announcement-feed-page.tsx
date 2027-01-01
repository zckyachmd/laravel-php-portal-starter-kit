import { useCallback } from 'react'
import { useAnnouncementClock } from '../use-announcement-clock'
import { useParams } from '@tanstack/react-router'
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
import { useDashboardIdentity } from '@/features/dashboard/components/use-dashboard-identity'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthOperationFeedback } from '@/features/auth'
import {
  getAnnouncementList,
  getAnnouncementDetail,
  markAnnouncementRead,
  recordAnnouncementReadReceipt,
} from '../api/announcement-client'
import {
  AnnouncementFeed,
  type AnnouncementFeedFilters,
} from '../components/announcement-feed'
import type {
  AnnouncementContext,
  AnnouncementReaderDetail,
} from '../announcement-state'
import { announcementReaderQueryView } from '../reader-query-view'
import { validateAnnouncementSearch } from '../announcement-route-state'
function Feed({
  context,
  eligible = true,
}: {
  context: AnnouncementContext
  eligible?: boolean
}) {
  const session = useSessionIdentity(),
    client = useQueryClient(),
    { language } = useAuthLanguage(),
    { timezone } = useDashboardIdentity(),
    action = useAuthAction()
  const now = useAnnouncementClock()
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
  const route = usePageRouteState(validateAnnouncementSearch),
    filters: AnnouncementFeedFilters = {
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
    queryFn: ({ signal }) => getAnnouncementList(team, filters, signal),
    placeholderData: (previous) => previous,
    ...settings,
  })
  const detail = useQuery({
    queryKey: [...prefix, 'detail', selected],
    queryFn: ({ signal }) =>
      getAnnouncementDetail(team, selected ?? '', signal),
    ...settings,
    enabled: enabled && !!selected && !rows.isError,
  })
  const receipt = useCallback(
    async (rendered: AnnouncementReaderDetail, signal: AbortSignal) => {
      if (
        signal.aborted ||
        rendered.publish_generation !== 1 ||
        !rendered.canDetail ||
        !enabled ||
        !account ||
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
          identity
      )
        return
      await recordAnnouncementReadReceipt(
        team,
        rendered.id,
        rendered.publish_generation,
        signal,
      )
      if (
        !signal.aborted &&
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) ===
          identity
      )
        await client.invalidateQueries({ queryKey: ['news', account] })
    },
    [account, client, enabled, identity, team],
  )
  const mark = (ids: string[]) =>
    void action.run(async () => {
      if (
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
        identity
      )
        return
      await markAnnouncementRead(team, ids)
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
      <AnnouncementFeed
        view={announcementReaderQueryView(rows, enabled)}
        detail={
          selected
            ? announcementReaderQueryView(detail, enabled && !rows.isError)
            : null
        }
        selectedId={selected}
        context={context}
        now={now}
        filters={filters}
        onFilters={(next, replace = false) =>
          route.update(
            {
              ...next,
              search: next.search || undefined,
              audience: next.audience === 'all' ? undefined : next.audience,
              unread: next.unread || undefined,
              id: undefined,
            },
            { replace },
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
        onReadReceipt={receipt}
        onRetry={() => void rows.refetch()}
      />
      <AuthOperationFeedback error={action.error} operationId="news.read" />
    </>
  )
}
export function AnnouncementFeedPage() {
  const list = useWorkspaceList(true)
  return <Feed context={{ kind: 'console', teamsEnabled: list.isSuccess }} />
}
export function WorkspaceAnnouncementFeedPage() {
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
