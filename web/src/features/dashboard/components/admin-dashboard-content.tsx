import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  Activity,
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
import {
  Card,
  CardContent,
  CardDescription,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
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
  DashboardMetric,
  DashboardMetricSkeleton,
  DashboardRetry,
  DashboardSectionTitle,
  OnlineDetail,
} from './dashboard-primitives'
import { DashboardActivity } from './dashboard-activity'

type DashboardAction = {
  label: string
  description: string
  icon: LucideIcon
  run: () => void
  count?: number
}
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
function Attention({ actions }: { actions: DashboardAction[] }) {
  const { t, language } = useAuthLanguage()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <CardSectionHeader className="space-y-1 bg-card">
        <CardTitle className="text-sm sm:text-base">
          {t('Needs attention', 'Perlu perhatian')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('Application access workflows', 'Alur akses aplikasi')}
        </CardDescription>
      </CardSectionHeader>
      <CardContent className="divide-y px-3 py-1 sm:px-4">
        {actions.map(({ label, description, icon, run, count }) => (
          <button
            key={label}
            type="button"
            onClick={run}
            className="flex min-h-16 w-full min-w-0 items-center gap-2.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring"
          >
            <ActionIcon
              icon={icon}
              highlighted={count !== undefined && count > 0}
            />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-medium">
                {label}
              </span>
              <span className="mt-0.5 block break-words text-xs text-muted-foreground">
                {description}
              </span>
            </span>
            {count !== undefined && (
              <span
                className={
                  'text-xl font-semibold tabular-nums ' +
                  (count > 0
                    ? 'text-[var(--portal-status-warning)]'
                    : 'text-muted-foreground')
                }
              >
                {new Intl.NumberFormat(
                  language === 'id' ? 'id-ID' : 'en-GB',
                ).format(count)}
              </span>
            )}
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
function Shortcuts({ actions }: { actions: DashboardAction[] }) {
  const { t } = useAuthLanguage()
  return (
    <Card className="min-w-0 gap-0 py-0">
      <CardSectionHeader className="space-y-1 bg-card">
        <CardTitle className="text-sm sm:text-base">
          {t('Quick shortcuts', 'Pintasan cepat')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('Available to your current access', 'Sesuai akses Anda saat ini')}
        </CardDescription>
      </CardSectionHeader>
      <CardContent className="grid grid-cols-2 items-stretch gap-2 p-3">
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
      <CardSectionHeader aria-hidden className="space-y-2 bg-card">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-40" />
      </CardSectionHeader>
      <CardContent aria-hidden className="px-3 py-2">
        <div className="flex min-h-16 items-center gap-2">
          <Skeleton className="size-9 shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-36 max-w-full" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
          <Skeleton className="h-6 w-6" />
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
  const attention: DashboardAction[] = []
  if (
    canUsers &&
    can('users.invitations.manage') &&
    data?.pending_invitations != null &&
    hasRoute('users')
  )
    attention.push({
      label: t('Pending account invitations', 'Undangan akun menunggu'),
      description:
        data.pending_invitations === 0
          ? t('No pending invitations', 'Tidak ada undangan menunggu')
          : t('Awaiting acceptance', 'Menunggu penerimaan'),
      icon: Mail,
      count: data.pending_invitations,
      run: () =>
        void navigate({
          to: '/users',
          search: { tab: 'invitations', inviteStatus: 'pending' },
        }),
    })
  if (
    data?.can_review_requests &&
    canUsers &&
    can('users.requests.manage') &&
    hasRoute('users')
  )
    attention.push({
      label: t('Application access requests', 'Permintaan akses aplikasi'),
      description: t('Open review queue', 'Buka antrean tinjauan'),
      icon: ListChecks,
      run: () => void navigate({ to: '/users', search: { tab: 'requests' } }),
    })
  const shortcuts: DashboardAction[] = []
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
  const skeletonCount =
    (canUsers ? 2 : 0) + (canTeams && hasRoute('teams') ? 1 : 0)
  const pendingAttention =
    pendingMetrics &&
    canUsers &&
    can('users.invitations.manage') &&
    hasRoute('users')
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
      {(attention.length > 0 || shortcuts.length > 0 || pendingAttention) && (
        <div
          className={
            'grid min-w-0 gap-4 ' +
            ((attention.length > 0 || pendingAttention) && shortcuts.length > 0
              ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]'
              : '')
          }
        >
          {pendingAttention ? (
            <AttentionSkeleton />
          ) : (
            attention.length > 0 && <Attention actions={attention} />
          )}{' '}
          {shortcuts.length > 0 && <Shortcuts actions={shortcuts} />}
        </div>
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
