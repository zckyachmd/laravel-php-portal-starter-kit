import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AccessPageHeader } from '@/features/access-management/components/access-presentation'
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
import { dateOffset, operationDateTime } from '../operations-format'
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
  if (!access.data) return <Skeleton className="h-64 w-full" />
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
      <div
        role="status"
        aria-label={t('Loading preferences', 'Memuat preferensi')}
      >
        <Skeleton className="h-11 w-48" />
        <Skeleton className="mt-3 h-64 w-full" />
      </div>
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
  const [filters, setFilters] = useState<AnalyticsFilters>(() => ({
    from: dateOffset(today, -6),
    to: today,
    scope: scope
      ? undefined
      : scopes.some((s) => s.id !== 'app' && s.id !== 'all')
        ? 'all'
        : 'app',
  }))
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
  const current = q.data,
    ready = q.isSuccess && !q.isFetching && !q.isPlaceholderData
  const selected = current?.filters.modules.find(
    (m) => m.key === filters.module,
  )
  function update(v: Partial<AnalyticsFilters>) {
    setFilters((old) => ({ ...old, ...v }))
  }
  return (
    <div className="min-w-0 space-y-4">
      <AccessPageHeader
        title={selected?.label ?? t('Analytics', 'Analitik')}
        description={
          selected
            ? t('Analytics / Module detail', 'Analitik / Detail modul')
            : t(
                'Module usage and service behavior, in aggregate.',
                'Penggunaan modul dan perilaku layanan dalam agregat.',
              )
        }
        actions={
          <>
            {selected && (
              <Button
                variant="outline"
                onClick={() => update({ module: undefined })}
              >
                {t('All modules', 'Semua modul')}
              </Button>
            )}
            {ready && current ? (
              <CollectionBadge status={current.collection_status} />
            ) : (
              <Skeleton className="h-6 w-24" />
            )}
          </>
        }
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-[1_1_9rem] sm:flex-initial">
          <OperationsDate
            value={filters}
            today={today}
            onChange={(range) => update(range)}
          />
        </div>
        {!selected && (
          <Select
            value={filters.module ?? 'all'}
            onValueChange={(v) =>
              update({ module: v === 'all' ? undefined : v })
            }
          >
            <SelectTrigger
              size="lg"
              aria-label={t('Module filter', 'Filter modul')}
              className="min-w-0 flex-[1_1_9rem] sm:flex-initial"
            >
              <SelectValue placeholder={t('All modules', 'Semua modul')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t('All modules', 'Semua modul')}
              </SelectItem>
              {current?.filters.modules.map((m) => (
                <SelectItem key={m.key} value={m.key}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!scope && scopes.some((s) => s.id !== 'app' && s.id !== 'all') && (
          <Select
            value={filters.scope ?? 'all'}
            onValueChange={(scope) => update({ scope })}
          >
            <SelectTrigger
              size="lg"
              aria-label={t('Scope filter', 'Filter cakupan')}
              className="min-w-0 flex-[1_1_10rem] sm:flex-initial"
            >
              <SelectValue
                placeholder={t('Authorized scopes', 'Cakupan berizin')}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t('Authorized scopes', 'Cakupan berizin')}
              </SelectItem>
              {scopes
                .filter((s) => s.id !== 'all')
                .map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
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
      {q.isError ? (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <AuthError error={q.error} />
          <Button variant="outline" onClick={() => void q.refetch()}>
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      ) : !ready || !current ? (
        <div
          role="status"
          aria-label={t('Loading analytics', 'Memuat analitik')}
          className="grid gap-3 lg:grid-cols-3"
        >
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
          <Skeleton className="h-40 lg:col-span-2" />
          <Skeleton className="h-40" />
        </div>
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
