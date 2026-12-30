import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useSearch } from '@tanstack/react-router'
import { useState, useCallback, useEffect, useRef } from 'react'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { validateTeamTabSearch } from '@/features/teams/team-tab-state'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Info, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  DataTable,
  DataTableColumnsMenu,
  DataTableOrder,
  type DataColumn,
} from '@/components/shared/data-table'
import {
  AccessPageHeader,
  AccessToolbar,
} from '@/features/access-management/components/access-presentation'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage, useSessionIdentity, AuthError } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import {
  getLogs,
  getOperationsAccess,
  operationsKey,
  type Projection,
  type OperationsScope,
  type LogFilters,
  type LogRow,
  type Option,
  type Outcome,
  type ExportColumn,
  type ScopeOption,
  type LogOptions,
  type OperationsAccess,
} from '../api/operations-client'
import {
  operationDateTime,
  displayActor,
  operationModuleLabel,
  outcomeLabel,
} from '../operations-format'
import { OperationsDate } from '../components/operations-date'
import {
  useOperationsDay,
  useOperationsTimezone,
} from '../hooks/use-operations-time'
import { LogDetail } from '../components/log-detail'
import { LogAdvancedFilters } from '../components/log-advanced-filters'
import { validateAdvancedLogFields } from '../log-advanced-fields'
import { dateWindowValid } from '../operations-format'
import { LogExport } from '../components/log-export'
import { LogOverview } from '../components/log-overview'
import { LogOutcome } from '../components/log-outcome'
import {
  logDefaults,
  logOutcomes,
  logSummaryKey,
  logsSearchFromFilters,
  resolveLogsSearch,
  readScopedLogsSearch,
  scopedLogsPatch,
  validateLogsSearch,
  type LogsSearch,
} from '../logs-route-state'
type GlobalRoute = {
  search: LogsSearch
  onChange: (search: LogsSearch, replace?: boolean) => void
  options: LogOptions
}
export function LogsPage() {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity()
  const requested = validateLogsSearch(useSearch({ strict: false })).tab
  const activityGrant = session.capabilities.includes('activity.view')
  const auditGrant = session.capabilities.includes('audit.view')
  const access = useQuery({
    queryKey: [...operationsKey(session.user?.id ?? '', null), 'access'],
    queryFn: ({ signal }) => getOperationsAccess(null, signal),
    enabled: activityGrant || auditGrant,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  if ((!activityGrant && !auditGrant) || accessDenied(access.error))
    return <SettingsError code={403} />
  const activity = activityGrant && access.data?.can_activity === true
  const audit = auditGrant && access.data?.can_audit === true
  if (access.isSuccess && !activity && !audit)
    return <SettingsError code={403} />
  return (
    <div className="min-w-0 space-y-4 [&>header]:border-b-0 [&>header]:pb-0">
      <AccessPageHeader
        title={t('Logs', 'Log')}
        description={t(
          'Trace operational outcomes and audit history across permitted scopes.',
          'Telusuri hasil operasional dan riwayat audit dalam cakupan yang diizinkan.',
        )}
      />
      {access.isError ? (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <AuthError error={access.error} />
          <Button variant="outline" onClick={() => void access.refetch()}>
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      ) : access.isPending ? (
        <DirectoryLoadingSkeleton
          label={t('Checking access', 'Memeriksa akses')}
          tabs={Number(activityGrant) + Number(auditGrant)}
          filters={3}
          variant={
            (requested === 'audit' && auditGrant) || !activityGrant
              ? 'logs-audit'
              : 'logs-activity'
          }
          overview
        />
      ) : access.data ? (
        <LogsTabs
          key={session.user?.id}
          activity={activity}
          audit={audit}
          access={access.data}
        />
      ) : null}
    </div>
  )
}
function LogsTabs({
  activity,
  audit,
  access,
}: {
  activity: boolean
  audit: boolean
  access: OperationsAccess
}) {
  const { t } = useAuthLanguage()
  const { value: route, update } = usePageRouteState(validateLogsSearch)
  const selected =
    route.tab === 'audit' && audit ? 'audit' : activity ? 'activity' : 'audit'
  const options = access.log_options[selected]
  const onChange = useCallback(
    (search: LogsSearch, replace = false) => {
      update(search, { reset: true, replace })
    },
    [update],
  )
  return (
    <Tabs
      value={selected}
      onValueChange={(tab) => {
        if ((tab === 'activity' && activity) || (tab === 'audit' && audit)) {
          if (tab === selected) return
          onChange(
            validateLogsSearch({
              ...route,
              tab,
              page: 1,
              action: undefined,
              changed_key: undefined,
              outcome: undefined,
              scope:
                route.scope === 'team' && tab !== 'audit' ? 'all' : route.scope,
            }),
          )
        }
      }}
      className="min-w-0 gap-4"
    >
      <TabsList
        variant="line"
        className="min-h-11 w-full justify-start border-b px-0"
      >
        {activity && (
          <TabsTrigger value="activity" className="min-h-11 flex-none px-3">
            {t('Activity', 'Aktivitas')}
          </TabsTrigger>
        )}
        {audit && (
          <TabsTrigger value="audit" className="min-h-11 flex-none px-3">
            {t('Audit Trail', 'Jejak audit')}
          </TabsTrigger>
        )}
      </TabsList>
      {options && (
        <TabsContent key={selected} value={selected}>
          <LogsPanel
            kind={selected}
            scope={null}
            scopes={options.scopes}
            detailAllowed={
              selected === 'activity'
                ? access.can_activity_detail
                : access.can_audit_detail
            }
            globalRoute={{ search: route, onChange, options }}
          />
        </TabsContent>
      )}
    </Tabs>
  )
}
export function LogsPanel({
  kind,
  scope,
  scopes = [],
  detailAllowed = true,
  scopedOptions,
  globalRoute,
}: {
  kind: Projection
  scope: OperationsScope
  scopes?: ScopeOption[]
  detailAllowed?: boolean
  scopedOptions?: LogOptions
  globalRoute?: GlobalRoute
}) {
  const { timezone, error, retry } = useOperationsTimezone(),
    { t } = useAuthLanguage(),
    session = useSessionIdentity()
  const { value: teamRoute, update: updateTeamRoute } = usePageRouteState(
    validateTeamTabSearch,
  )
  const scopedRoute: GlobalRoute | undefined =
    scope && scopedOptions
      ? {
          search: readScopedLogsSearch(teamRoute, kind),
          options: scopedOptions,
          onChange: (search, replace) =>
            updateTeamRoute(scopedLogsPatch(kind, search), { replace }),
        }
      : undefined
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
      <DirectoryLoadingSkeleton
        label={t('Loading preferences', 'Memuat preferensi')}
        filters={scope ? 2 : 3}
        variant={kind === 'audit' ? 'logs-audit' : 'logs-activity'}
        overview={!!globalRoute}
        scoped={!!scope}
      />
    )
  if (!scope && !session.capabilities.includes(kind + '.view'))
    return <SettingsError code={403} />
  return (
    <LogsTable
      key={
        session.user?.id +
        ':' +
        (scope ? scope.context + ':' + scope.teamId : 'console') +
        ':' +
        kind +
        ':' +
        timezone +
        ':' +
        scopes.map((s) => s.id).join(',')
      }
      accountId={session.user?.id ?? ''}
      kind={kind}
      scope={scope}
      timezone={timezone}
      scopes={scopes}
      exportPermission={
        scope?.context === 'workspace' ||
        session.capabilities.includes(kind + '.export')
      }
      detailAllowed={detailAllowed}
      globalRoute={globalRoute}
      scopedRoute={scopedRoute}
    />
  )
}
function LogsTable({
  accountId,
  kind,
  scope,
  timezone,
  scopes,
  exportPermission,
  detailAllowed,
  globalRoute,
  scopedRoute,
}: {
  accountId: string
  kind: Projection
  scope: OperationsScope
  timezone: string
  scopes: ScopeOption[]
  exportPermission: boolean
  detailAllowed: boolean
  globalRoute?: GlobalRoute
  scopedRoute?: GlobalRoute
}) {
  const routeState = globalRoute ?? scopedRoute
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity()
  const today = useOperationsDay(timezone)
  const historyDays =
    routeState?.options.history_days ?? (kind === 'audit' ? 365 : 90)
  const defaults = () =>
    logDefaults(today, historyDays, scope ? undefined : 'all')
  const [localFilters, setLocalFilters] = useState<LogFilters>(defaults),
    [localHidden, setLocalHidden] = useState<string[]>([]),
    [selected, setSelected] = useState<{
      row: LogRow
      filterKey: string
    } | null>(null)
  const rowsRef = useRef<HTMLDivElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const resolved = routeState
    ? resolveLogsSearch(routeState.search, kind, routeState.options, today)
    : null
  const filters = resolved?.filters ?? localFilters
  const hidden = resolved?.columns ?? localHidden
  const filterKey = JSON.stringify(filters)
  useEffect(() => {
    if (
      routeState &&
      resolved &&
      JSON.stringify(routeState.search) !== JSON.stringify(resolved.route)
    )
      routeState.onChange(resolved.route, true)
  }, [routeState, resolved])
  const queryFilters = filters
  const q = useFilteredQuery({
    filterScope: [accountId, scope?.teamId, scope?.context, kind, 'logs'],
    queryKey: [...operationsKey(accountId, scope), kind, 'list', queryFilters],
    queryFn: ({ signal }) => getLogs(scope, kind, queryFilters, signal),
    placeholderData: (previous, previousQuery) => {
      if (!previous) return undefined
      const prior = previousQuery?.queryKey.at(-1) as LogFilters | undefined
      if (prior?.scope !== queryFilters.scope) return undefined
      // The summary may survive a change to its own facet or page; never reuse
      // counts after a change to another filter or date window.
      return globalRoute &&
        prior &&
        logSummaryKey(kind, prior) === logSummaryKey(kind, queryFilters)
        ? previous
        : { ...previous, summary: null }
    },
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const denied = accessDenied(q.error),
    loading = q.isPending || q.isPlaceholderData,
    busy = loading || q.isFetching,
    close = useCallback(() => setSelected(null), [])
  useEffect(() => {
    if (
      selected &&
      (!detailAllowed ||
        selected.filterKey !== filterKey ||
        (q.isSuccess &&
          !q.isFetching &&
          !q.data.data.some(
            (row) => row.id === selected.row.id && row.can_detail,
          )))
    )
      close()
  }, [
    selected,
    detailAllowed,
    filterKey,
    q.isSuccess,
    q.isFetching,
    q.data,
    close,
  ])
  useEffect(() => {
    if (
      routeState &&
      q.isSuccess &&
      !q.isPlaceholderData &&
      !q.isFetching &&
      q.data.current_page !== filters.page
    ) {
      routeState.onChange(
        logsSearchFromFilters(
          kind,
          { ...filters, page: q.data.current_page },
          hidden,
        ),
        true,
      )
    }
  }, [
    routeState,
    q.isSuccess,
    q.isPlaceholderData,
    q.isFetching,
    q.data,
    filters,
    hidden,
    kind,
  ])
  const restoreFocus = useCallback(() => {
    const node = returnFocus.current
    returnFocus.current = null
    if (node?.isConnected && node.getClientRects().length > 0)
      node.focus({ preventScroll: true })
  }, [])
  if (denied) {
    // A denied list cannot retain a selection for a later reauthorization.
    if (selected !== null) setSelected(null)
    if (filters.changed_key)
      return (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <p className="text-sm">
            {t(
              'The changed-field query is not authorized for this scope.',
              'Pencarian field berubah tidak diizinkan untuk cakupan ini.',
            )}
          </p>
          <Button
            variant="outline"
            onClick={() => filter({ changed_key: undefined })}
          >
            {t('Remove changed-field condition', 'Hapus kondisi field berubah')}
          </Button>
        </div>
      )
    return <SettingsError code={403} />
  }
  function canSearchChanged(selectedScope: string | undefined) {
    return (
      kind === 'audit' &&
      detailAllowed &&
      (!!scope ||
        selectedScope === 'app' ||
        !scopes.some((item) => item.id !== 'app' && item.id !== 'all') ||
        session.capabilities.includes('teams.audit.detail'))
    )
  }
  const allowChanged = canSearchChanged(filters.scope)
  function filter(v: Partial<LogFilters>) {
    const next = { ...filters, ...v, page: v.page ?? 1 }
    if (next.changed_key && !canSearchChanged(next.scope))
      next.changed_key = undefined
    if (routeState)
      routeState.onChange(
        logsSearchFromFilters(kind, next, hidden),
        'search' in v,
      )
    else setLocalFilters(next)
    close()
  }
  function setHidden(next: string[]) {
    if (routeState)
      routeState.onChange(logsSearchFromFilters(kind, filters, next))
    else setLocalHidden(next)
  }
  function openDetails(row: LogRow) {
    if (busy || !detailAllowed || !row.can_detail) return
    const node = [
      ...(rowsRef.current?.querySelectorAll<HTMLElement>('[data-row-id]') ??
        []),
    ].find(
      (el) => el.dataset.rowId === row.id && el.getClientRects().length > 0,
    )
    const active = document.activeElement
    returnFocus.current =
      active instanceof HTMLElement && node?.contains(active)
        ? active
        : (node?.querySelector<HTMLElement>('button') ?? node ?? null)
    setSelected({ row, filterKey })
  }
  const data = q.data,
    canExport =
      !filters.changed_key &&
      exportPermission &&
      data?.can_export === true &&
      !q.isError
  const outcome = (row: LogRow) => <LogOutcome outcome={row.outcome} />
  const columns: DataColumn<LogRow>[] = [
    {
      id: 'time',
      skeleton: 'date' as const,
      label: t('Time', 'Waktu'),
      sortable: true,
      required: true,
      cell: (r) => (
        <time className="whitespace-nowrap text-xs" dateTime={r.time}>
          {operationDateTime(r.time, timezone, language)}
        </time>
      ),
    },
    ...(kind === 'audit'
      ? [
          {
            id: 'actor',
            label: t('Actor', 'Pelaku'),
            cell: (r: LogRow) => (
              <span className="break-words font-medium">
                {displayActor(r, t)}
              </span>
            ),
          },
        ]
      : []),
    {
      id: 'action',
      skeleton: kind === 'activity' ? 'title' : 'text',
      label:
        kind === 'audit' ? t('Action', 'Tindakan') : t('Event', 'Peristiwa'),
      required: true,
      cell: (r) => (
        <div>
          <span className="font-medium break-words">{r.action_label}</span>
          {kind === 'activity' && (
            <p className="text-xs text-muted-foreground">
              {displayActor(r, t)}
            </p>
          )}
        </div>
      ),
    },
    {
      id: 'target',
      label: t('Target', 'Target'),
      cell: (r) => <span className="break-words">{r.target.label ?? '—'}</span>,
    },
    {
      id: 'module',
      label: t('Module', 'Modul'),
      cell: (r) => operationModuleLabel(r.module, t),
    },
    ...(kind === 'audit' && !scope
      ? [
          {
            id: 'scope',
            label: t('Scope', 'Cakupan'),
            cell: (r: LogRow) => r.scope.label,
          },
        ]
      : []),
    ...(kind === 'activity'
      ? [
          {
            id: 'outcome',
            skeleton: 'badge' as const,
            label: t('Outcome', 'Hasil'),
            cell: outcome,
          },
        ]
      : []),
    ...(detailAllowed
      ? [
          {
            id: 'inspect',
            skeleton: 'action' as const,
            label: t('Details', 'Detail'),
            required: true,
            cell: (r) =>
              detailAllowed && r.can_detail ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={
                    t('View event details', 'Lihat detail peristiwa') +
                    ': ' +
                    r.action_label
                  }
                  disabled={busy}
                  onClick={() => openDetails(r)}
                >
                  <ChevronRight aria-hidden />
                </Button>
              ) : (
                <span
                  className="flex size-9 items-center justify-center text-muted-foreground"
                  title={t('List only', 'Hanya daftar')}
                >
                  <Lock className="size-3.5" aria-hidden />
                  <span className="sr-only">
                    {t('List only', 'Hanya daftar')}
                  </span>
                </span>
              ),
          } satisfies DataColumn<LogRow>,
        ]
      : []),
  ]
  const options = (o: Option[] | undefined, label: string) => [
    { value: 'all', label },
    ...(o ?? []).map((v) => ({ value: v.key, label: v.label })),
  ]
  const all = resolved?.defaults ?? defaults()
  const advancedSummary = [
    filters.actor_kind && [t('Actor kind', 'Jenis pelaku'), filters.actor_kind],
    filters.target_type && [
      t('Target type', 'Jenis target'),
      filters.target_type,
    ],
    filters.event_ref && [
      t('Event reference', 'Referensi peristiwa'),
      filters.event_ref,
    ],
    kind === 'activity' &&
      filters.action && [t('Event type', 'Jenis peristiwa'), filters.action],
    filters.changed_key && [
      t('Changed field', 'Field berubah'),
      filters.changed_key,
    ],
  ].filter((item): item is string[] => Array.isArray(item))
  return (
    <div className="min-w-0 space-y-3">
      {globalRoute && (
        <LogOverview
          kind={kind}
          summary={!q.isError ? (data?.summary ?? null) : null}
          filters={filters}
          canTeam={scopes.some((s) => s.id === 'team')}
          pending={loading}
          fixedScope={!!filters.changed_key}
          onFilter={filter}
        />
      )}
      <AccessToolbar
        search={filters.search}
        onSearch={(search) =>
          filter({ search: [...search].slice(0, 100).join('') })
        }
        placeholder={
          kind === 'audit'
            ? t(
                'Search actor, action or target…',
                'Cari pelaku, tindakan, atau target…',
              )
            : t('Search events…', 'Cari peristiwa…')
        }
        filters={[
          {
            label: t('Module filter', 'Filter modul'),
            value: filters.module ?? 'all',
            options: options(
              routeState?.options.modules ?? data?.filters.modules,
              t('All modules', 'Semua modul'),
            ),
            onChange: (module) =>
              filter({ module: module === 'all' ? undefined : module }),
          },
          kind === 'audit'
            ? {
                label: t('Action filter', 'Filter tindakan'),
                value: filters.action ?? 'all',
                options: options(
                  routeState?.options.actions ?? data?.filters.actions,
                  t('All actions', 'Semua tindakan'),
                ),
                onChange: (action) =>
                  filter({ action: action === 'all' ? undefined : action }),
              }
            : {
                label: t('Outcome filter', 'Filter hasil'),
                value: filters.outcome ?? 'all',
                options: options(
                  globalRoute
                    ? logOutcomes.map((key) => ({
                        key,
                        label: outcomeLabel(key, t),
                      }))
                    : data?.filters.outcomes,
                  t('All outcomes', 'Semua hasil'),
                ),
                onChange: (outcome) =>
                  filter({
                    outcome: [
                      'succeeded',
                      'failed',
                      'queued',
                      'cancelled',
                    ].includes(outcome)
                      ? (outcome as Outcome)
                      : undefined,
                  }),
              },
          ...(!scope && scopes.some((s) => s.id !== 'app' && s.id !== 'all')
            ? [
                {
                  label: t('Scope filter', 'Filter cakupan'),
                  value: filters.scope ?? 'all',
                  options: [
                    { value: 'all', label: t('All scopes', 'Semua cakupan') },
                    ...scopes
                      .filter((o) => o.id !== 'all')
                      .map((o) => ({
                        value: o.id,
                        label:
                          o.id === 'app'
                            ? t('Application', 'Aplikasi')
                            : o.id === 'team'
                              ? t('Team scope', 'Cakupan tim')
                              : o.label,
                      })),
                  ],
                  onChange: (scope: string) => filter({ scope }),
                },
              ]
            : []),
        ]}
        canClear={
          !!filters.search ||
          !!filters.module ||
          !!filters.action ||
          !!filters.outcome ||
          Object.keys(validateAdvancedLogFields(filters)).length > 0 ||
          filters.scope !== all.scope ||
          filters.from !== all.from ||
          filters.to !== all.to
        }
        onClear={() => {
          if (routeState)
            routeState.onChange(logsSearchFromFilters(kind, defaults(), hidden))
          else setLocalFilters(defaults())
          close()
        }}
        order={
          <DataTableOrder
            locale={language}
            columns={columns}
            columnId="time"
            direction={filters.direction}
            onSelect={(_, direction) => filter({ direction })}
            label={t('Order', 'Urutan')}
            ascendingLabel={t('Oldest first', 'Terlama dulu')}
            descendingLabel={t('Newest first', 'Terbaru dulu')}
            compact
          />
        }
        facets={
          <>
            <div className="min-w-0 flex-[1_1_9rem] max-[359px]:basis-full sm:flex-initial">
              <OperationsDate
                value={filters}
                historyDays={historyDays}
                today={today}
                timezone={timezone}
                onChange={(range) => filter(range)}
              />
            </div>
          </>
        }
        actions={
          <>
            <LogAdvancedFilters
              kind={kind}
              filters={filters}
              actions={
                routeState?.options.actions ?? data?.filters.actions ?? []
              }
              allowChanged={allowChanged}
              shortRange={dateWindowValid(filters, 31, filters.to)}
              onApply={filter}
            />
            <div className="flex min-w-0 basis-full gap-2 sm:basis-auto">
              <div className="flex-1">
                <DataTableColumnsMenu
                  columns={columns}
                  hiddenColumns={hidden}
                  onColumnsChange={setHidden}
                  locale={language}
                />
              </div>
              {canExport && (
                <div className="flex-1">
                  <LogExport
                    key={JSON.stringify([queryFilters, hidden])}
                    columns={columns
                      .filter(
                        (c) => c.id !== 'inspect' && !hidden.includes(c.id),
                      )
                      .map((c) => c.id as ExportColumn)}
                    accountId={accountId}
                    scope={scope}
                    kind={kind}
                    filters={queryFilters}
                    disabled={busy}
                    total={busy ? null : (data?.total ?? null)}
                  />
                </div>
              )}
            </div>
          </>
        }
      />
      {advancedSummary.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">
            {t('Match all:', 'Cocokkan semua:')}
          </span>
          {advancedSummary.map(([label, value]) => (
            <span
              key={label}
              className="max-w-full rounded-md border bg-card px-2 py-1 text-muted-foreground break-all"
            >
              {label}:{' '}
              <span className="font-medium text-foreground">{value}</span>
            </span>
          ))}
          {filters.changed_key && (
            <span className="text-muted-foreground">
              {t(
                'CSV export unavailable for changed fields.',
                'Ekspor CSV tidak tersedia untuk field berubah.',
              )}
            </span>
          )}
        </div>
      )}
      <div ref={rowsRef} className="rounded-xl bg-card">
        <DataTable
          rows={data?.data ?? []}
          rowId={(r) => r.id}
          rowLabel={(r) => r.action_label + ' · ' + r.target.label}
          getRowAction={
            detailAllowed
              ? (r) =>
                  !busy && r.can_detail
                    ? {
                        label: t(
                          'View event details',
                          'Lihat detail peristiwa',
                        ),
                        icon: ChevronRight,
                        onSelect: openDetails,
                      }
                    : undefined
              : undefined
          }
          columns={columns}
          hiddenColumns={hidden}
          locale={language}
          compactMobile={{
            skeletonIdentity: 'context',
            skeletonTrailing: [
              ...(kind === 'activity' && !hidden.includes('outcome')
                ? ['badge' as const]
                : []),
              ...(detailAllowed ? ['action' as const] : []),
            ],
            orderInToolbar: true,
            summaryColumnIds: columns.map((c) => c.id),
            identity: (r) => (
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block break-words text-sm font-semibold">
                    {r.action_label}
                  </span>
                  <span className="block break-words text-xs font-normal text-muted-foreground">
                    {[
                      hidden.includes('target') ? null : r.target.label,
                      scope || (kind === 'audit' && hidden.includes('scope'))
                        ? null
                        : r.scope.label,
                      hidden.includes('module')
                        ? null
                        : operationModuleLabel(r.module, t),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="block break-words text-xs font-normal text-muted-foreground">
                    {[
                      kind === 'audit' && hidden.includes('actor')
                        ? null
                        : displayActor(r, t),
                      operationDateTime(r.time, timezone, language),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {(!detailAllowed || !r.can_detail) && (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {t('List only', 'Hanya daftar')}
                    </span>
                  )}
                </span>
                {kind === 'activity' && !hidden.includes('outcome') && (
                  <LogOutcome outcome={r.outcome} />
                )}
                {detailAllowed && r.can_detail && (
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                )}
              </span>
            ),
            sortLabel: t('Order', 'Urutan'),
            ascendingLabel: t('Oldest first', 'Terlama dulu'),
            descendingLabel: t('Newest first', 'Terbaru dulu'),
          }}
          sort={{
            columnId: 'time',
            direction: filters.direction,
            onChange: () =>
              filter({
                direction: filters.direction === 'asc' ? 'desc' : 'asc',
              }),
            onSelect: (_, direction) => filter({ direction }),
          }}
          loading={loading}
          refreshing={q.isFetching && !loading}
          error={q.isError}
          onRetry={() => void q.refetch()}
          navigation={{
            mode: 'pagination',
            page: data?.current_page ?? filters.page,
            pageSize: data?.per_page ?? filters.per_page,
            total: data?.total ?? 0,
            onPageChange: (page) => filter({ page }),
            onPageSizeChange: (per_page) => {
              if (per_page === 20 || per_page === 50 || per_page === 100)
                filter({ per_page })
            },
          }}
          emptyTitle={t('No recorded events', 'Tidak ada peristiwa tercatat')}
          emptyDescription={t(
            'No events match this period and filters.',
            'Tidak ada peristiwa sesuai periode dan filter ini.',
          )}
        />
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info aria-hidden className="size-4 shrink-0" />
        {kind === 'audit'
          ? t(
              'Read-only history. Changes cannot be edited or deleted here.',
              'Riwayat hanya-baca. Perubahan tidak dapat diedit atau dihapus di sini.',
            )
          : t(
              'Meaningful operational outcomes, not every page visit or click.',
              'Hasil operasional bermakna, bukan setiap kunjungan atau klik.',
            )}
      </p>
      {selected &&
        selected.filterKey === filterKey &&
        detailAllowed &&
        !q.isError &&
        data?.data.some(
          (row) => row.id === selected.row.id && row.can_detail,
        ) && (
          <LogDetail
            key={selected.row.id}
            accountId={accountId}
            scope={scope}
            kind={kind}
            row={selected.row}
            timezone={timezone}
            onClose={close}
            onReturnFocus={restoreFocus}
          />
        )}
    </div>
  )
}
