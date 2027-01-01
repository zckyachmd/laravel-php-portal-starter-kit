import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronRight,
  History,
  Mail,
  Shield,
  UsersRound,
  UserRound,
  LayoutGrid,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import {
  getLogs,
  operationsKey,
  type LogRow,
  type OperationsAccess,
  type OperationsScope,
} from '@/features/operations/api/operations-client'
import { LogDetail } from '@/features/operations/components/log-detail'
import { LogOutcome } from '@/features/operations/components/log-outcome'
import {
  dayInZone,
  displayActor,
  operationDateTime,
  operationModuleLabel,
} from '@/features/operations/operations-format'
import {
  useOperationsDay,
  useOperationsTimezone,
} from '@/features/operations/hooks/use-operations-time'
import { logDefaults } from '@/features/operations/logs-route-state'
import { defaultDashboardTimezone } from '../pages/dashboard-clock'
import { DashboardCardHeader, DashboardRetry } from './dashboard-primitives'
import { cn } from '@/lib/utils'

const moduleIcons: Record<string, LucideIcon> = {
  roles: Shield,
  users: UserRound,
  teams: UsersRound,
  modules: LayoutGrid,
  settings: Settings,
}

export function DashboardActivity({
  scope,
  access,
  accessPending,
  accessError,
  onRetryAccess,
  onOpenActivity,
}: {
  scope: OperationsScope
  access?: OperationsAccess
  accessPending: boolean
  accessError: unknown
  onRetryAccess: () => void
  onOpenActivity?: () => void
}) {
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity(),
    accountId = session.user?.id ?? ''
  const identity = authBoundaryIdentity(session)
  const {
    timezone,
    error: timezoneError,
    retry: retryTimezone,
  } = useOperationsTimezone()
  const today = useOperationsDay(timezone ?? defaultDashboardTimezone)
  const history = access?.log_options.activity?.history_days ?? 7
  const filters = logDefaults(today, history, scope ? undefined : 'app')
  const count = scope ? 2 : 3
  const [selected, setSelected] = useState<{
    id: string
    authority: string
  } | null>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const authority =
    identity + ':' + (scope ? `${scope.context}:${scope.teamId}` : 'console')
  const permitted = !!access?.can_activity && !accessError
  const query = useQuery({
    queryKey: [
      ...operationsKey(accountId, scope),
      'dashboard-activity',
      identity,
      timezone,
      filters,
    ],
    queryFn: ({ signal }) => getLogs(scope, 'activity', filters, signal),
    enabled: !!accountId && permitted && !!timezone,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const rows =
    permitted && !query.isError ? (query.data?.data.slice(0, count) ?? []) : []
  const detailAllowed =
    permitted && access?.can_activity_detail === true && !query.isError
  const selectedRow =
    selected?.authority === authority && detailAllowed
      ? rows.find((row) => row.id === selected.id && row.can_detail)
      : undefined
  if (selected && !selectedRow) setSelected(null)
  if (
    accessDenied(accessError) ||
    accessDenied(query.error) ||
    (!accessPending && !accessError && !permitted)
  )
    return null
  const close = () => setSelected(null)
  const restoreFocus = () => {
    if (returnFocus.current?.isConnected)
      returnFocus.current.focus({ preventScroll: true })
    returnFocus.current = null
  }
  function dateTime(row: LogRow) {
    if (!timezone) return '—'
    try {
      const date = new Date(row.time),
        locale = language === 'id' ? 'id-ID' : 'en-GB'
      return dayInZone(date, timezone) === today
        ? t('Today', 'Hari ini') +
            ', ' +
            new Intl.DateTimeFormat(locale, {
              timeZone: timezone,
              timeStyle: 'short',
            }).format(date)
        : new Intl.DateTimeFormat(locale, {
            timeZone: timezone,
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(date)
    } catch {
      return '—'
    }
  }
  const loading =
    accessPending ||
    (!timezone && !timezoneError) ||
    (permitted && query.isPending && !timezoneError)
  const error = accessError || timezoneError || query.isError
  const grid = scope
    ? 'flex items-center gap-2 sm:gap-3'
    : 'grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 md:grid-cols-[minmax(0,1.6fr)_minmax(0,.75fr)_minmax(0,.8fr)_minmax(0,.65fr)_18px] md:gap-3'
  return (
    <Card className="min-w-0 gap-0 py-0">
      <DashboardCardHeader
        icon={History}
        title={
          scope
            ? t('Recent team activity', 'Aktivitas tim terbaru')
            : t('Recent activity', 'Aktivitas terbaru')
        }
        description={
          scope
            ? t('Latest permitted events', 'Peristiwa terbaru yang diizinkan') +
              ' · ' +
              scope.teamName
            : t(
                'Permitted application events · Last 7 days',
                'Peristiwa aplikasi yang diizinkan · 7 hari terakhir',
              )
        }
        action={
          permitted &&
          !error &&
          (scope && onOpenActivity ? (
            <Button
              variant="text"
              size="sm"
              className="min-h-11 gap-1 px-1 text-xs"
              onClick={onOpenActivity}
            >
              {t('View activity', 'Lihat aktivitas')}
              <ChevronRight aria-hidden className="size-3.5" />
            </Button>
          ) : !scope ? (
            <Button
              asChild
              variant="text"
              size="sm"
              className="min-h-11 gap-1 px-1 text-xs"
            >
              <Link
                to="/logs"
                search={{
                  tab: 'activity',
                  scope: 'app',
                  from: filters.from,
                  to: filters.to,
                }}
              >
                {t('View activity', 'Lihat aktivitas')}
                <ChevronRight aria-hidden className="size-3.5" />
              </Link>
            </Button>
          ) : null)
        }
      />
      <CardContent className="p-0">
        {error ? (
          <div className="p-3">
            <DashboardRetry
              onRetry={
                accessError
                  ? onRetryAccess
                  : timezoneError
                    ? retryTimezone
                    : () => void query.refetch()
              }
            />
          </div>
        ) : loading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label={t('Loading activity', 'Memuat aktivitas')}
            className="divide-y"
          >
            {!scope && (
              <div
                aria-hidden
                className={cn(grid, 'hidden bg-muted/40 px-3 py-2 md:grid')}
              >
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-3 w-10" />
                <Skeleton className="h-3 w-12" />
                <span />
              </div>
            )}
            {Array.from({ length: count }, (_, i) => (
              <div
                key={i}
                aria-hidden
                className={cn(grid, 'min-h-16 px-3 py-2.5')}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Skeleton className="size-8 shrink-0 rounded-md max-[359px]:hidden" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-32 max-w-full" />
                    <Skeleton className="h-3 w-20 max-w-full" />
                    {!scope && (
                      <Skeleton className="h-3 w-24 max-w-full md:hidden" />
                    )}
                  </div>
                </div>
                {!scope && <Skeleton className="hidden h-3 w-20 md:block" />}
                <Skeleton
                  className={cn(
                    'h-3 w-20 max-w-full',
                    !scope && 'hidden md:block',
                  )}
                />
                {!scope && <Skeleton className="h-5 w-16 max-w-full" />}
                <Skeleton className="h-3 w-3" />
              </div>
            ))}
          </div>
        ) : rows.length ? (
          <div className="divide-y divide-border">
            {!scope && (
              <div
                aria-hidden
                className={cn(
                  grid,
                  'hidden bg-muted/40 px-3 py-2 text-xs text-muted-foreground md:grid',
                )}
              >
                <span>{t('Event', 'Peristiwa')}</span>
                <span>{t('Module', 'Modul')}</span>
                <span>{t('Time', 'Waktu')}</span>
                <span>{t('Outcome', 'Hasil')}</span>
                <span />
              </div>
            )}
            {rows.map((row) => {
              const Icon =
                row.module === 'users' && row.action.includes('invitation')
                  ? Mail
                  : (moduleIcons[row.module] ?? History)
              const clickable = detailAllowed && row.can_detail
              const actor =
                displayActor(row, t).trim() ||
                t('Unavailable', 'Tidak tersedia')
              const body = (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground max-[359px]:hidden">
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <div className="min-w-0 text-left">
                      <p className="break-words text-xs font-medium sm:text-sm">
                        {row.action_label}
                      </p>
                      <p className="mt-0.5 break-words text-xs text-muted-foreground">
                        {actor}
                      </p>
                      {!scope && (
                        <p className="mt-0.5 break-words text-xs text-muted-foreground md:hidden">
                          {operationModuleLabel(row.module, t)} ·{' '}
                          {dateTime(row)}
                        </p>
                      )}
                      {!clickable && (
                        <span className="text-xs text-muted-foreground">
                          {t('List only', 'Hanya daftar')}
                        </span>
                      )}
                    </div>
                  </div>
                  {!scope && (
                    <span className="hidden min-w-0 break-words text-xs text-muted-foreground md:block">
                      {operationModuleLabel(row.module, t)}
                    </span>
                  )}
                  <time
                    dateTime={row.time}
                    title={
                      timezone
                        ? operationDateTime(row.time, timezone, language)
                        : undefined
                    }
                    className={cn(
                      'text-xs text-muted-foreground',
                      scope ? 'shrink-0' : 'hidden md:block',
                    )}
                  >
                    {dateTime(row)}
                  </time>
                  {!scope && (
                    <span className="justify-self-start">
                      <LogOutcome outcome={row.outcome} />
                    </span>
                  )}
                  {clickable ? (
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 shrink-0 justify-self-end text-muted-foreground"
                    />
                  ) : (
                    <span className="size-3.5 shrink-0" />
                  )}
                </>
              )
              const className = cn(
                grid,
                'min-h-16 w-full min-w-0 px-3 py-2.5 text-left',
                clickable &&
                  'cursor-pointer hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
              )
              return clickable ? (
                <button
                  key={row.id}
                  type="button"
                  className={className}
                  aria-label={
                    t('View event details', 'Lihat detail peristiwa') +
                    ': ' +
                    row.action_label +
                    ' · ' +
                    actor
                  }
                  onClick={(event) => {
                    returnFocus.current = event.currentTarget
                    setSelected({ id: row.id, authority })
                  }}
                >
                  {body}
                </button>
              ) : (
                <div key={row.id} className={className}>
                  {body}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="flex items-center gap-3 p-4 text-sm text-muted-foreground">
            <History aria-hidden className="size-5 shrink-0" />
            <div>
              <p className="font-medium text-foreground">
                {t('No recent activity', 'Belum ada aktivitas terbaru')}
              </p>
              <p className="mt-1 text-xs">
                {t(
                  'No permitted events in this period.',
                  'Tidak ada peristiwa yang diizinkan pada periode ini.',
                )}
              </p>
            </div>
          </div>
        )}
      </CardContent>
      {selectedRow && timezone && (
        <LogDetail
          key={authority + ':' + selectedRow.id}
          accountId={accountId}
          scope={scope}
          kind="activity"
          row={selectedRow}
          timezone={timezone}
          onClose={close}
          onReturnFocus={restoreFocus}
        />
      )}
    </Card>
  )
}
