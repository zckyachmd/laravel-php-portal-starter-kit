import { useState, useCallback, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
  AccessIdentity,
} from '@/features/access-management/components/access-presentation'
import {
  accessDenied,
  useDebouncedSearch,
} from '@/features/access-management/api/use-access-list'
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
} from '../api/operations-client'
import {
  dateOffset,
  operationDateTime,
  displayActor,
  outcomeLabel,
} from '../operations-format'
import { OperationsDate } from '../components/operations-date'
import {
  useOperationsDay,
  useOperationsTimezone,
} from '../hooks/use-operations-time'
import { LogDetail } from '../components/log-detail'
import { LogExport } from '../components/log-export'
export function LogsPage() {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity()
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
    <div className="min-w-0 space-y-4">
      <AccessPageHeader
        title={t('Logs', 'Log')}
        description={t(
          'Trace operational outcomes and committed changes.',
          'Telusuri hasil operasional dan perubahan yang telah diterapkan.',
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
          tabs={2}
          filters={3}
        />
      ) : (
        <LogsTabs
          key={session.user?.id}
          activity={activity}
          audit={audit}
          scopes={access.data?.scopes ?? []}
        />
      )}
    </div>
  )
}
function LogsTabs({
  activity,
  audit,
  scopes,
}: {
  activity: boolean
  audit: boolean
  scopes: ScopeOption[]
}) {
  const { t } = useAuthLanguage(),
    [tab, setTab] = useState<Projection>('activity')
  const selected =
    tab === 'activity' && activity ? 'activity' : audit ? 'audit' : 'activity'
  return (
    <Tabs
      value={selected}
      onValueChange={(v) => {
        if ((v === 'activity' && activity) || (v === 'audit' && audit))
          setTab(v)
      }}
      className="min-w-0 gap-4"
    >
      <TabsList variant="line" className="min-h-11 border-b px-0">
        {activity && (
          <TabsTrigger value="activity" className="min-h-11 px-3">
            {t('Activity', 'Aktivitas')}
          </TabsTrigger>
        )}
        {audit && (
          <TabsTrigger value="audit" className="min-h-11 px-3">
            {t('Audit Trail', 'Jejak audit')}
          </TabsTrigger>
        )}
      </TabsList>
      {activity && (
        <TabsContent value="activity">
          <LogsPanel kind="activity" scope={null} scopes={scopes} />
        </TabsContent>
      )}
      {audit && (
        <TabsContent value="audit">
          <LogsPanel kind="audit" scope={null} scopes={scopes} />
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
}: {
  kind: Projection
  scope: OperationsScope
  scopes?: ScopeOption[]
  detailAllowed?: boolean
}) {
  const { timezone, error, retry } = useOperationsTimezone(),
    { t } = useAuthLanguage(),
    session = useSessionIdentity()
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
        filters={3}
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
        (!scope && session.capabilities.includes(kind + '.export'))
      }
      detailAllowed={detailAllowed}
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
}: {
  accountId: string
  kind: Projection
  scope: OperationsScope
  timezone: string
  scopes: ScopeOption[]
  exportPermission: boolean
  detailAllowed: boolean
}) {
  const { t, language } = useAuthLanguage()
  const today = useOperationsDay(timezone)
  const defaults = () => ({
    search: '',
    direction: 'desc' as const,
    page: 1,
    per_page: 20 as const,
    scope: scope
      ? undefined
      : scopes.some((s) => s.id !== 'app' && s.id !== 'all')
        ? 'all'
        : 'app',
    from: dateOffset(today, -6),
    to: today,
  })
  const [filters, setFilters] = useState<LogFilters>(defaults),
    [hidden, setHidden] = useState<string[]>([]),
    [selected, setSelected] = useState<LogRow | null>(null)
  const debounced = useDebouncedSearch(filters.search),
    pendingSearch = debounced !== filters.search
  const queryFilters = { ...filters, search: debounced }
  const q = useQuery({
    queryKey: [...operationsKey(accountId, scope), kind, 'list', queryFilters],
    queryFn: ({ signal }) => getLogs(scope, kind, queryFilters, signal),
    enabled: !pendingSearch,
    placeholderData: (previous) => previous,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const denied = accessDenied(q.error),
    busy = pendingSearch || q.isPending || q.isFetching || q.isPlaceholderData,
    close = useCallback(() => setSelected(null), [])
  useEffect(() => {
    if (
      selected &&
      (!detailAllowed ||
        (q.isSuccess &&
          !q.isFetching &&
          !q.data.data.some((row) => row.id === selected.id && row.can_detail)))
    )
      close()
  }, [selected, detailAllowed, q.isSuccess, q.isFetching, q.data, close])
  if (denied) {
    // A denied list cannot retain a selection for a later reauthorization.
    if (selected !== null) setSelected(null)
    return <SettingsError code={403} />
  }
  function filter(v: Partial<LogFilters>) {
    setFilters((old) => ({ ...old, ...v, page: v.page ?? 1 }))
    close()
  }
  const data = q.data,
    canExport = exportPermission && data?.can_export === true && !q.isError
  const outcome = (row: LogRow) => (
    <Badge
      variant="outline"
      className={
        row.outcome === 'succeeded'
          ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
          : row.outcome === 'failed'
            ? 'border-destructive/35 text-destructive'
            : row.outcome === 'queued'
              ? 'border-amber-500/40 text-amber-700 dark:text-amber-300'
              : 'text-muted-foreground'
      }
    >
      {outcomeLabel(row.outcome, t)}
    </Badge>
  )
  const columns: DataColumn<LogRow>[] = [
    {
      id: 'time',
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
      label:
        kind === 'audit' ? t('Action', 'Tindakan') : t('Event', 'Peristiwa'),
      required: true,
      cell: (r) => (
        <div>
          {detailAllowed && r.can_detail ? (
            <button
              type="button"
              className="text-left font-medium break-words hover:underline"
              disabled={busy}
              onClick={() => setSelected(r)}
            >
              {r.action_label}
            </button>
          ) : (
            <span className="font-medium break-words">{r.action_label}</span>
          )}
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
    { id: 'module', label: t('Module', 'Modul'), cell: (r) => r.module },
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
      ? [{ id: 'outcome', label: t('Outcome', 'Hasil'), cell: outcome }]
      : []),
    ...(detailAllowed
      ? [
          {
            id: 'inspect',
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
                  onClick={() => setSelected(r)}
                >
                  <ChevronRight aria-hidden />
                </Button>
              ) : null,
          } satisfies DataColumn<LogRow>,
        ]
      : []),
  ]
  const options = (o: Option[] | undefined, label: string) => [
    { value: 'all', label },
    ...(o ?? []).map((v) => ({ value: v.key, label: v.label })),
  ]
  const all = defaults()
  return (
    <div className="min-w-0 space-y-3">
      <AccessToolbar
        search={filters.search}
        onSearch={(search) => filter({ search })}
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
              data?.filters.modules,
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
                  data?.filters.actions,
                  t('All actions', 'Semua tindakan'),
                ),
                onChange: (action) =>
                  filter({ action: action === 'all' ? undefined : action }),
              }
            : {
                label: t('Outcome filter', 'Filter hasil'),
                value: filters.outcome ?? 'all',
                options: options(
                  data?.filters.outcomes,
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
                      .map((o) => ({ value: o.id, label: o.label })),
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
          filters.scope !== all.scope ||
          filters.from !== all.from ||
          filters.to !== all.to
        }
        onClear={() => {
          setFilters(defaults())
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
            ascendingLabel={t('Ascending', 'Naik')}
            descendingLabel={t('Descending', 'Turun')}
            disabled={busy}
            compact
          />
        }
        facets={
          <>
            <div className="min-w-0 flex-[1_1_9rem] max-[359px]:basis-full sm:flex-initial">
              <OperationsDate
                value={filters}
                historyDays={kind === 'audit' ? 365 : 90}
                today={today}
                timezone={timezone}
                onChange={(range) => filter(range)}
              />
            </div>
          </>
        }
        actions={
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
                    .filter((c) => c.id !== 'inspect' && !hidden.includes(c.id))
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
        }
      />
      <DataTable
        rows={data?.data ?? []}
        rowId={(r) => r.id}
        getRowAction={
          scope && detailAllowed
            ? (row) => ({
                label: t('View event details', 'Lihat detail peristiwa'),
                icon: ChevronRight,
                available: () => !busy && row.can_detail,
                onSelect: (selectedRow) => {
                  if (!busy && detailAllowed && selectedRow.can_detail)
                    setSelected(selectedRow)
                },
              })
            : undefined
        }
        columns={columns}
        hiddenColumns={hidden}
        locale={language}
        compactMobile={{
          orderInToolbar: true,
          identity: (r) => {
            const identity = (
              <AccessIdentity
                compact
                name={r.action_label}
                secondary={[
                  r.target.label,
                  scope ? null : r.scope.label,
                  displayActor(r, t),
                  operationDateTime(r.time, timezone, language),
                  kind === 'activity' ? outcomeLabel(r.outcome, t) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            )
            return detailAllowed && r.can_detail ? (
              <button
                className="w-full min-w-0 text-left"
                type="button"
                disabled={busy}
                onClick={() => setSelected(r)}
              >
                {identity}
              </button>
            ) : (
              identity
            )
          },
          sortLabel: t('Order', 'Urutan'),
          ascendingLabel: t('Ascending', 'Naik'),
          descendingLabel: t('Descending', 'Turun'),
        }}
        sort={{
          columnId: 'time',
          direction: filters.direction,
          onChange: () =>
            filter({ direction: filters.direction === 'asc' ? 'desc' : 'asc' }),
          onSelect: (_, direction) => filter({ direction }),
        }}
        loading={
          scope ? pendingSearch || q.isPending || q.isPlaceholderData : busy
        }
        refreshing={!!scope && q.isFetching}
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
        detailAllowed &&
        !q.isError &&
        data?.data.some((row) => row.id === selected.id && row.can_detail) && (
          <LogDetail
            key={selected.id}
            accountId={accountId}
            scope={scope}
            kind={kind}
            row={selected}
            timezone={timezone}
            onClose={close}
          />
        )}
    </div>
  )
}
