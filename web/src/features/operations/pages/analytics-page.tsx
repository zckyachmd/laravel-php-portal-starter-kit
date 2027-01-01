import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { ChevronLeft } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useSearch } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { AnalyticsLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent } from '@/components/ui/card'
import {
  AccessPageHeader,
  AccessFilterControl,
} from '@/features/access-management/components/access-presentation'
import { useAuthLanguage, useSessionIdentity, AuthError } from '@/features/auth'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { SettingsError } from '@/features/settings/components/settings-error'
import {
  getAnalytics,
  getOperationsAccess,
  type ScopeOption,
  operationsKey,
  type AnalyticsFilters,
  type OperationsScope,
} from '../api/operations-client'
import { operationDateTime } from '../operations-format'
import {
  analyticsFiltersFromSearch,
  analyticsModuleLabels,
  hasAnalyticsScopeChoice,
  validateAnalyticsSearch,
  validateScopedAnalyticsSearch,
} from '../analytics-route-state'
import { OperationsDate } from '../components/operations-date'
import {
  useOperationsDay,
  useOperationsTimezone,
} from '../hooks/use-operations-time'
import { AnalyticsView, CollectionBadge } from '../components/analytics-view'
export function AnalyticsPage() {
  const search = useSearch({ strict: false })
  const session = useSessionIdentity(),
    { t } = useAuthLanguage(),
    grant = session.capabilities.includes('analytics.view')
  const access = useQuery({
    queryKey: [...operationsKey(session.user?.id ?? '', null), 'access'],
    queryFn: ({ signal }) => getOperationsAccess(null, signal),
    enabled: grant,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  if (
    !grant ||
    accessDenied(access.error) ||
    (access.isSuccess && !access.data.can_analytics)
  )
    return <SettingsError code={403} />
  if (access.isError)
    return (
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <AuthError error={access.error} />
        <Button variant="outline" onClick={() => void access.refetch()}>
          {t('Retry', 'Coba lagi')}
        </Button>
      </div>
    )
  if (!access.data)
    return (
      <AnalyticsLoadingSkeleton
        label={t('Loading analytics', 'Memuat analitik')}
        chrome
        module={!!validateAnalyticsSearch(search).module}
      />
    )
  return <AnalyticsPanel scope={null} scopes={access.data.scopes} />
}
export function AnalyticsPanel({
  scope,
  scopes = [],
}: {
  scope: OperationsScope
  scopes?: ScopeOption[]
}) {
  const search = useSearch({ strict: false })
  const session = useSessionIdentity(),
    { timezone, error, retry } = useOperationsTimezone(),
    { t } = useAuthLanguage()
  if (error)
    return (
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <AuthError error={error} />
        <Button variant="outline" onClick={retry}>
          {t('Retry', 'Coba lagi')}
        </Button>
      </div>
    )
  if (!timezone)
    return (
      <AnalyticsLoadingSkeleton
        label={t('Loading preferences', 'Memuat preferensi')}
        chrome
        module={
          !!(scope
            ? validateScopedAnalyticsSearch(search).analyticsModule
            : validateAnalyticsSearch(search).module)
        }
        teamScoped={!!scope}
        scopeSelector={!scope && hasAnalyticsScopeChoice(scopes)}
      />
    )
  return (
    <AnalyticsWorkspace
      key={
        session.user?.id +
        ':' +
        (scope?.teamId ?? 'console') +
        ':' +
        timezone +
        ':' +
        scopes.map((s) => s.id).join(',')
      }
      accountId={session.user?.id ?? ''}
      scope={scope}
      scopes={scopes}
      timezone={timezone}
    />
  )
}
function AnalyticsWorkspace({
  accountId,
  scope,
  timezone,
  scopes,
}: {
  accountId: string
  scope: OperationsScope
  timezone: string
  scopes: ScopeOption[]
}) {
  const { t, language } = useAuthLanguage()
  const today = useOperationsDay(timezone)
  const { value: search, update: updateRoute } = usePageRouteState<
    Record<string, unknown>
  >(scope ? validateTeamTabSearch : validateAnalyticsSearch)
  const filters = analyticsFiltersFromSearch(search, today, scopes, !!scope)
  const scopeSelector = !scope && hasAnalyticsScopeChoice(scopes)
  const showScope = !!scope || scopeSelector
  const requestedScope = validateAnalyticsSearch(search).scope
  const scopeUnavailable =
    !scope &&
    requestedScope !== undefined &&
    requestedScope !== 'all' &&
    requestedScope !== filters.scope
  const q = useFilteredQuery({
    filterScope: [
      accountId,
      scope?.teamId,
      scope?.context,
      timezone,
      'analytics',
    ],
    queryKey: [...operationsKey(accountId, scope), 'analytics', filters],
    queryFn: ({ signal }) => getAnalytics(scope, filters, signal),
    retry: false,
    staleTime: 0,
    networkMode: 'online',
    refetchInterval: (query) =>
      accessDenied(query.state.error) ? false : 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  if (accessDenied(q.error)) return <SettingsError code={403} />
  const current = q.data
  const selected = current?.filters.modules.find(
    (m) => m.key === filters.module,
  )
  const moduleTitle = filters.module
    ? (selected?.label ??
      analyticsModuleLabels[
        filters.module as keyof typeof analyticsModuleLabels
      ])
    : undefined
  function update(v: Partial<AnalyticsFilters>) {
    const next = { ...filters, ...v }
    const resetScroll =
      Object.hasOwn(v, 'module') && next.module !== filters.module
    if (scope) {
      updateRoute(
        {
          tab: 'analytics',
          analyticsFrom: next.from,
          analyticsTo: next.to,
          analyticsModule: next.module,
        },
        { resetScroll },
      )
    } else {
      updateRoute(validateAnalyticsSearch(next), { resetScroll })
    }
  }
  return (
    <div className="min-w-0 space-y-4">
      <AccessPageHeader
        compactActions
        title={moduleTitle ?? t('Analytics', 'Analitik')}
        back={
          filters.module && (
            <Button
              variant="text"
              className="-ml-2.5 min-h-11 px-2.5"
              onClick={() => update({ module: undefined })}
            >
              <ChevronLeft aria-hidden />
              {t('Back to analytics', 'Kembali ke analitik')}
            </Button>
          )
        }
        description={
          filters.module
            ? t(
                'Module analytics · Usage and service behavior for this module.',
                'Analitik modul · Penggunaan dan perilaku layanan modul ini.',
              )
            : t(
                'Understand module usage and service behavior across authorized scopes.',
                'Pahami penggunaan modul dan perilaku layanan dalam cakupan berizin.',
              )
        }
        actions={
          current ? (
            <CollectionBadge
              key={current.collection_status}
              status={current.collection_status}
            />
          ) : (
            <div className="flex min-h-11 items-center">
              <Skeleton className="h-5 w-28" />
            </div>
          )
        }
      />
      <Card className="min-w-0 gap-0 py-0">
        <CardContent className="grid min-w-0 grid-cols-2 items-end gap-3 p-3 sm:flex sm:flex-wrap">
          <div
            className={
              'min-w-0 space-y-1.5 sm:min-w-40 ' +
              (showScope ? '' : 'col-span-2')
            }
          >
            <p
              className="text-xs font-medium text-muted-foreground"
              aria-hidden
            >
              {t('Module', 'Modul')}
            </p>
            <AccessFilterControl
              full
              f={{
                label: t('Module filter', 'Filter modul'),
                value: filters.module ?? 'all',
                options: [
                  { value: 'all', label: t('All modules', 'Semua modul') },
                  ...Object.entries(analyticsModuleLabels).map(
                    ([value, label]) => ({
                      value,
                      label:
                        current?.filters.modules.find((m) => m.key === value)
                          ?.label ?? label,
                    }),
                  ),
                ],
                onChange: (v) =>
                  update({ module: v === 'all' ? undefined : v }),
              }}
            />
          </div>
          {showScope && (
            <div className="min-w-0 space-y-1.5 sm:min-w-40">
              <p
                className="text-xs font-medium text-muted-foreground"
                aria-hidden={scopeSelector}
              >
                {t('Scope', 'Cakupan')}
              </p>
              {scopeSelector ? (
                <AccessFilterControl
                  full
                  f={{
                    label: t('Scope filter', 'Filter cakupan'),
                    value: filters.scope ?? 'all',
                    options: [
                      {
                        value: 'all',
                        label: t('Authorized scopes', 'Cakupan berizin'),
                      },
                      ...scopes
                        .filter((s) => s.id !== 'all')
                        .map((s) => ({ value: s.id, label: s.label })),
                    ],
                    onChange: (scope) => update({ scope }),
                  }}
                />
              ) : (
                <div className="flex min-h-(--portal-control-height-sm) min-w-0 items-center rounded-lg border bg-background px-3 py-1.5 text-sm break-words">
                  {scope?.teamName}
                </div>
              )}
            </div>
          )}
          <div className="col-span-2 min-w-0 space-y-1.5 sm:min-w-52">
            <p
              className="text-xs font-medium text-muted-foreground"
              aria-hidden
            >
              {t('Date range', 'Rentang tanggal')}
            </p>
            <OperationsDate
              value={filters}
              today={today}
              timezone={timezone}
              onChange={(range) => update(range)}
            />
          </div>
          <div className="col-span-2 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground sm:ml-auto sm:self-center">
            <span>{timezone}</span>
            {current?.updated_at && (
              <span className="font-medium text-foreground">
                {t('Updated', 'Diperbarui')}{' '}
                {operationDateTime(
                  current.updated_at,
                  current.timezone,
                  language,
                )}
              </span>
            )}
          </div>
        </CardContent>
      </Card>
      {scopeUnavailable && (
        <p role="status" className="text-sm text-muted-foreground">
          {t(
            'The requested scope is no longer available. Showing application analytics.',
            'Cakupan yang diminta tidak lagi tersedia. Menampilkan analitik aplikasi.',
          )}
        </p>
      )}
      {q.isError ? (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <AuthError error={q.error} />
          <Button variant="outline" onClick={() => void q.refetch()}>
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      ) : !current ? (
        <AnalyticsLoadingSkeleton
          label={t('Loading analytics', 'Memuat analitik')}
          module={!!filters.module}
          teamScoped={!!scope}
        />
      ) : (
        <AnalyticsView
          data={current}
          module={filters.module}
          onModule={(module) => {
            if (current.filters.modules.some((m) => m.key === module))
              update({ module })
          }}
          teamScoped={!!scope}
        />
      )}
    </div>
  )
}
