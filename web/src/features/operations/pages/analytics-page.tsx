import { useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { AnalyticsLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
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
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const filters = analyticsFiltersFromSearch(search, today, scopes, !!scope)
  const requestedScope = validateAnalyticsSearch(search).scope
  const scopeUnavailable =
    !scope &&
    requestedScope !== undefined &&
    requestedScope !== 'all' &&
    requestedScope !== filters.scope
  const q = useQuery({
    queryKey: [...operationsKey(accountId, scope), 'analytics', filters],
    queryFn: ({ signal }) => getAnalytics(scope, filters, signal),
    placeholderData: (previous) => previous,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  if (accessDenied(q.error)) return <SettingsError code={403} />
  const current = q.isPlaceholderData ? undefined : q.data,
    ready = q.isSuccess && !q.isFetching && !q.isPlaceholderData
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
    if (scope) {
      void navigate({
        to: '/workspace/$teamId',
        params: { teamId: scope.teamId },
        search: (previous) => ({
          ...previous,
          tab: 'analytics',
          ...validateScopedAnalyticsSearch({
            analyticsFrom: next.from,
            analyticsTo: next.to,
            analyticsModule: next.module,
          }),
        }),
        resetScroll: false,
      })
    } else {
      void navigate({
        to: '/analytics',
        search: validateAnalyticsSearch(next),
        resetScroll: false,
      })
    }
  }
  return (
    <div className="min-w-0 space-y-4">
      <AccessPageHeader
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
            ? t('Analytics / Module detail', 'Analitik / Detail modul')
            : t(
                'Module usage and service behavior, in aggregate.',
                'Penggunaan modul dan perilaku layanan dalam agregat.',
              )
        }
        actions={
          <>
            {current ? (
              <CollectionBadge status={current.collection_status} />
            ) : (
              <Skeleton className="h-6 w-24" />
            )}
          </>
        }
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <AccessFilterControl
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
            onChange: (v) => update({ module: v === 'all' ? undefined : v }),
          }}
        />
        {!scope && scopes.some((s) => s.id !== 'app' && s.id !== 'all') && (
          <AccessFilterControl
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
        )}
        <div className="min-w-0 flex-[1_1_9rem] max-[359px]:basis-full sm:flex-initial">
          <OperationsDate
            value={filters}
            today={today}
            timezone={timezone}
            onChange={(range) => update(range)}
          />
        </div>
        {scope && (
          <span className="rounded-lg border bg-card px-3 py-2.5 text-sm">
            {scope.teamName}
          </span>
        )}
        <p className="min-w-0 break-words text-xs text-muted-foreground">
          {timezone}
          {ready &&
            current?.updated_at &&
            ' · ' +
              t('Updated', 'Diperbarui') +
              ' ' +
              operationDateTime(current.updated_at, current.timezone, language)}
        </p>
      </div>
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
