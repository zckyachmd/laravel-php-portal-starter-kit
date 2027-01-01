import { ConnectedAnnouncementDashboard } from '@/features/announcements/components/announcement-dashboard-connected'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Zap,
  Info,
  ChevronRight,
  ChartNoAxesCombined,
  ListChecks,
  Mail,
  Shield,
  UsersRound,
  UserRound,
  LayoutGrid,
  type LucideIcon,
} from 'lucide-react'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { useAuthorizedNavigation } from '@/features/account/api/authorized-navigation'
import type { PreparedRead } from '@/features/team-workspace/prepared-read'
import { Card, CardContent } from '@/components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getOperationsAccess,
  operationsKey,
} from '@/features/operations/api/operations-client'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import {
  validateModuleDirectorySearch,
  validateTeamDirectorySearch,
} from '@/features/access-management/directory-filter-state'
import { validateAnalyticsSearch } from '@/features/operations/analytics-route-state'
import {
  dashboardSummaryKey,
  getDashboardSummary,
} from '../api/dashboard-client'
import {
  DashboardCardHeader,
  DashboardCardHeaderSkeleton,
  DashboardMetric,
  DashboardMetricSkeleton,
  DashboardRetry,
  DashboardSectionTitle,
  OnlineDetail,
} from './dashboard-primitives'
import { DashboardActivity } from './dashboard-activity'
import {
  dashboardAttentionState,
  type DashboardAttentionState,
} from '../attention-state'

type DashboardAction = {
  label: string
  description: string
  icon: LucideIcon
  run: () => void
}
type AttentionAction = DashboardAction & { count: number }
function ActionIcon({
  icon: Icon,
  highlighted,
}: {
  icon: LucideIcon
  highlighted?: boolean
}) {
  return (
    <span
      className={
        'grid size-9 shrink-0 place-items-center rounded-lg ' +
        (highlighted
          ? 'bg-[color-mix(in_srgb,var(--portal-status-warning)_13%,transparent)] text-[var(--portal-status-warning)]'
          : 'bg-muted text-muted-foreground')
      }
    >
      <Icon aria-hidden className="size-4" />
    </span>
  )
}
function Attention({
  actions,
  state,
}: {
  actions: AttentionAction[]
  state: DashboardAttentionState
}) {
  const { t, language } = useAuthLanguage()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <DashboardCardHeader
        icon={ClipboardCheck}
        title={t('Needs attention', 'Perlu perhatian')}
        description={t('Application access workflows', 'Alur akses aplikasi')}
      />
      <CardContent
        className={
          actions.length === 0
            ? 'flex flex-1 min-w-0 px-3 sm:px-4'
            : 'divide-y px-3 py-1 sm:px-4'
        }
      >
        {actions.length === 0 && (
          <Empty className="min-h-32 gap-2 px-2 py-5">
            <EmptyHeader className="gap-1.5">
              <EmptyMedia
                variant="icon"
                className="mb-1 size-10 text-muted-foreground"
              >
                {state === 'clear' ? (
                  <CheckCircle2 aria-hidden className="size-5" />
                ) : (
                  <Info aria-hidden className="size-5" />
                )}
              </EmptyMedia>
              <EmptyTitle>
                {state === 'clear'
                  ? t('All caught up', 'Tidak ada tindakan tertunda')
                  : state === 'queue'
                    ? t('Review queue available', 'Antrean tinjauan tersedia')
                    : t('Counts unavailable', 'Jumlah belum tersedia')}
              </EmptyTitle>
              <EmptyDescription className="text-xs">
                {state === 'clear'
                  ? t(
                      'No pending access invitations.',
                      'Tidak ada undangan akses yang menunggu.',
                    )
                  : state === 'queue'
                    ? t(
                        'Open access requests in Quick shortcuts to review the queue.',
                        'Buka permintaan akses di Pintasan cepat untuk meninjau antrean.',
                      )
                    : t(
                        'Pending workflow counts cannot be confirmed right now.',
                        'Jumlah alur akses tertunda belum dapat dipastikan saat ini.',
                      )}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {actions.map(({ label, description, icon, run, count }) => (
          <button
            key={label}
            type="button"
            onClick={run}
            className="flex min-h-16 w-full min-w-0 items-center gap-2.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
          >
            <ActionIcon icon={icon} highlighted />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-medium">
                {label}
              </span>
              <span className="mt-0.5 block break-words text-xs text-muted-foreground">
                {description}
              </span>
            </span>
            <span className="text-xl font-semibold tabular-nums text-[var(--portal-status-warning)]">
              {new Intl.NumberFormat(
                language === 'id' ? 'id-ID' : 'en-GB',
              ).format(count)}
            </span>
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
          </button>
        ))}
      </CardContent>
    </Card>
  )
}
function Shortcuts({
  actions,
  wide,
}: {
  actions: DashboardAction[]
  wide: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <DashboardCardHeader
        icon={Zap}
        title={t('Quick shortcuts', 'Pintasan cepat')}
        description={t(
          'Available to your current access',
          'Sesuai akses Anda saat ini',
        )}
      />
      <CardContent
        className={
          'grid items-stretch gap-2 p-3 ' +
          (actions.length === 1
            ? 'grid-cols-1'
            : wide
              ? 'grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(0,1fr))]'
              : 'grid-cols-2')
        }
      >
        {actions.map(({ label, description, icon: Icon, run }) => (
          <button
            key={label}
            type="button"
            onClick={run}
            className="flex min-h-14 min-w-0 items-center gap-1.5 rounded-lg bg-muted/50 px-2 py-2.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring sm:gap-2"
          >
            <Icon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground max-[359px]:size-3.5"
            />
            <span className="min-w-0 flex-1 break-words text-xs font-medium sm:text-sm">
              {label}
              <span className="mt-0.5 hidden text-xs font-normal text-muted-foreground sm:block">
                {description}
              </span>
            </span>
            <ChevronRight
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </button>
        ))}
      </CardContent>
    </Card>
  )
}
function AttentionSkeleton() {
  const { t } = useAuthLanguage()
  return (
    <Card
      className="gap-0 py-0"
      role="status"
      aria-busy="true"
      aria-label={t(
        'Loading access workflow counts',
        'Memuat ringkasan alur akses',
      )}
    >
      <DashboardCardHeaderSkeleton />
      <CardContent aria-hidden className="flex min-w-0 flex-1 px-3 sm:px-4">
        <div className="flex min-h-32 w-full flex-col items-center justify-center gap-2 px-2 py-5">
          <Skeleton className="mb-1 size-10 rounded-lg" />
          <Skeleton className="h-4 w-36 max-w-full" />
          <Skeleton className="h-3 w-48 max-w-full" />
        </div>
      </CardContent>
    </Card>
  )
}
export function AdminDashboardContent({
  access,
  preparedNavigation,
}: {
  access: string[]
  preparedNavigation?: PreparedRead
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity(),
    navigate = useNavigate()
  const accountId = session.user?.id ?? '',
    identity = authBoundaryIdentity(session)
  const navigation = useAuthorizedNavigation(accountId, preparedNavigation)
  // Match the server's current projection and the fresh console grant intersection.
  const can = (capability: string) =>
    access.includes(capability) && session.capabilities.includes(capability)
  const hasRoute = (key: string) =>
    !navigation.isError &&
    navigation.data?.navigation.some((item) => item.route_key === key) === true
  const canUsers = can('users.view'),
    canTeams = can('teams.view')
  const summary = useQuery({
    queryKey: dashboardSummaryKey(accountId, identity),
    queryFn: ({ signal }) => getDashboardSummary(signal),
    enabled: !!accountId && (canUsers || canTeams),
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const activityGrant = can('activity.view') && hasRoute('logs')
  const operations = useQuery({
    queryKey: [...operationsKey(accountId, null), 'access', identity],
    queryFn: ({ signal }) => getOperationsAccess(null, signal),
    enabled: !!accountId && activityGrant,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const data = !summary.isError ? summary.data : undefined
  const accounts = canUsers ? data?.accounts : null,
    teams = canTeams ? data?.teams : null
  const metrics: {
    key: string
    label: string
    value: number | null
    detail: ReactNode
    icon: LucideIcon
    link?: 'users' | 'teams'
    online?: boolean
  }[] = [
    ...(accounts
      ? [
          {
            key: 'active',
            label: t('Active accounts', 'Akun aktif'),
            value: accounts.active,
            detail:
              new Intl.NumberFormat(
                language === 'id' ? 'id-ID' : 'en-GB',
              ).format(accounts.total) +
              ' ' +
              t('total accounts', 'total akun'),
            icon: UserRound,
            link: hasRoute('users') ? ('users' as const) : undefined,
          },
          {
            key: 'online',
            label: t('Users online', 'Pengguna daring'),
            value: accounts.online,
            detail: <OnlineDetail value={accounts.online} />,
            icon: Activity,
            online: true,
          },
        ]
      : []),
    ...(teams
      ? [
          {
            key: 'teams',
            label: t('Active teams', 'Tim aktif'),
            value: teams.active,
            detail:
              new Intl.NumberFormat(
                language === 'id' ? 'id-ID' : 'en-GB',
              ).format(teams.total) +
              ' ' +
              t('total teams', 'total tim'),
            icon: UsersRound,
            link: hasRoute('teams') ? ('teams' as const) : undefined,
          },
        ]
      : []),
  ]
  const attention: AttentionAction[] = []
  if (
    canUsers &&
    can('users.invitations.manage') &&
    data?.pending_invitations != null &&
    data.pending_invitations > 0 &&
    hasRoute('users')
  )
    attention.push({
      label: t('Pending account invitations', 'Undangan akun menunggu'),
      description: t('Awaiting acceptance', 'Menunggu penerimaan'),
      icon: Mail,
      count: data.pending_invitations,
      run: () =>
        void navigate({
          to: '/users',
          search: { tab: 'invitations', inviteStatus: 'pending' },
        }),
    })
  const shortcuts: DashboardAction[] = []
  // The server projects queue access, not a pending request count.
  if (
    data?.can_review_requests &&
    canUsers &&
    can('users.requests.manage') &&
    hasRoute('users')
  )
    shortcuts.push({
      label: t('Application access requests', 'Permintaan akses aplikasi'),
      description: t('Open review queue', 'Buka antrean tinjauan'),
      icon: ListChecks,
      run: () => void navigate({ to: '/users', search: { tab: 'requests' } }),
    })
  if (canUsers && hasRoute('users'))
    shortcuts.push({
      label: t('User directory', 'Direktori pengguna'),
      description: t('Manage accounts', 'Tinjau akun'),
      icon: UsersRound,
      run: () => void navigate({ to: '/users', search: { tab: 'users' } }),
    })
  if (can('roles.view') && can('roles.manage') && hasRoute('roles'))
    shortcuts.push({
      label: t('Create role', 'Buat peran'),
      description: t('Application role', 'Peran aplikasi'),
      icon: Shield,
      run: () =>
        void navigate({
          to: '/roles',
          search: { tab: 'application', editor: 'create' },
        }),
    })
  if (can('modules.view') && hasRoute('modules'))
    shortcuts.push({
      label: can('modules.manage')
        ? t('Module access', 'Akses modul')
        : t('Modules', 'Modul'),
      description: can('modules.manage')
        ? t('Manage availability', 'Kelola ketersediaan')
        : t('Review modules', 'Tinjau modul'),
      icon: LayoutGrid,
      run: () =>
        void navigate({
          to: '/modules',
          search: validateModuleDirectorySearch({}),
        }),
    })
  if (can('analytics.view') && hasRoute('analytics'))
    shortcuts.push({
      label: t('Analytics', 'Analitik'),
      description: t('Usage overview', 'Ringkasan penggunaan'),
      icon: ChartNoAxesCombined,
      run: () =>
        void navigate({
          to: '/analytics',
          search: validateAnalyticsSearch({}),
        }),
    })
  const pendingMetrics = summary.isPending && (canUsers || canTeams)
  const skeletonCount = (canUsers ? 2 : 0) + (canTeams ? 1 : 0)
  const attentionState = dashboardAttentionState({
    invitationsAuthorized:
      canUsers && can('users.invitations.manage') && hasRoute('users'),
    requestsAuthorized:
      canUsers && can('users.requests.manage') && hasRoute('users'),
    invitationCount: data?.pending_invitations,
    requestQueueAvailable: data?.can_review_requests,
    loading: pendingMetrics,
  })
  const showAttention = attentionState !== 'hidden'
  return (
    <div className="min-w-0 space-y-5">
      {summary.isError &&
        !accessDenied(summary.error) &&
        (canUsers || canTeams) && (
          <DashboardRetry onRetry={() => void summary.refetch()} />
        )}
      {(metrics.length > 0 || (pendingMetrics && skeletonCount > 0)) && (
        <section className="min-w-0 space-y-2.5">
          <DashboardSectionTitle>
            {t('Operational overview', 'Ringkasan operasional')}
          </DashboardSectionTitle>
          {pendingMetrics ? (
            <DashboardMetricSkeleton count={skeletonCount} />
          ) : (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {metrics.map((metric, index) => {
                const wide =
                  metrics.length % 2 === 1 && index === metrics.length - 1
                const className =
                  (wide ? 'col-span-2 lg:col-span-1 ' : '') + 'min-w-0'
                const tile = (
                  <DashboardMetric
                    label={metric.label}
                    value={metric.value}
                    detail={metric.detail}
                    icon={metric.icon}
                    online={metric.online}
                    linked={!!metric.link}
                    wideMobile={wide && metrics.length > 1}
                  />
                )
                return metric.link === 'users' ? (
                  <Link
                    key={metric.key}
                    className={
                      className +
                      ' rounded-xl focus-visible:outline-2 focus-visible:outline-ring'
                    }
                    to="/users"
                    search={{ tab: 'users', userStatus: 'active' }}
                  >
                    {tile}
                  </Link>
                ) : metric.link === 'teams' ? (
                  <Link
                    key={metric.key}
                    className={
                      className +
                      ' rounded-xl focus-visible:outline-2 focus-visible:outline-ring'
                    }
                    to="/teams"
                    search={validateTeamDirectorySearch({ status: 'active' })}
                  >
                    {tile}
                  </Link>
                ) : (
                  <div key={metric.key} className={className}>
                    {tile}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
      {(showAttention || shortcuts.length > 0) && (
        <div
          className={
            'grid min-w-0 items-start gap-4 ' +
            (showAttention && shortcuts.length > 0
              ? 'lg:items-stretch lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]'
              : '')
          }
        >
          {showAttention &&
            (attentionState === 'loading' ? (
              <AttentionSkeleton />
            ) : (
              <Attention actions={attention} state={attentionState} />
            ))}
          {shortcuts.length > 0 && (
            <Shortcuts actions={shortcuts} wide={!showAttention} />
          )}
        </div>
      )}
      {can('announcements.view') && (
        <ConnectedAnnouncementDashboard
          context={{ kind: 'console', teamsEnabled: false }}
        />
      )}
      {activityGrant && (
        <DashboardActivity
          scope={null}
          access={operations.isError ? undefined : operations.data}
          accessPending={operations.isPending}
          accessError={operations.error}
          onRetryAccess={() => void operations.refetch()}
        />
      )}
    </div>
  )
}
