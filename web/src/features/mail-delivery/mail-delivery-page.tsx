import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ChevronRight, Info } from 'lucide-react'
import { useAuthLanguage, useSessionIdentity, AuthError } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { useAuthorizedNavigation } from '@/features/account/api/authorized-navigation'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import {
  AccessPageHeader,
  AccessToolbar,
} from '@/features/access-management/components/access-presentation'
import {
  DataTable,
  DataTableOrder,
  type DataColumn,
} from '@/components/shared/data-table'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { SettingsError } from '@/features/settings/components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import {
  useOperationsTimezone,
  useOperationsDay,
} from '@/features/operations/hooks/use-operations-time'
import {
  operationDateTime,
  dateOffset,
  dateWindowValid,
} from '@/features/operations/operations-format'
import { OperationsDate } from '@/features/operations/components/operations-date'
import {
  getMailDeliveries,
  validateMailSearch,
  mailSources,
  mailStates,
  type MailSearch,
  type MailRow,
} from './mail-delivery-client'
import { mailSourceLabel, mailStateLabel } from './mail-delivery-format'
import { MailStatus } from './mail-status'
import { MailDeliveryDialog } from './mail-delivery-dialog'
import { MailDeliveryOverview } from './mail-delivery-stats'

export function MailDeliveryPage() {
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity()
  const accountId = session.user?.id ?? ''
  const identity = authBoundaryIdentity(session)
  const navigation = useAuthorizedNavigation(accountId)
  const permission = session.capabilities.includes('mail-delivery.view')
  const configured =
    permission &&
    navigation.isSuccess &&
    !navigation.isError &&
    navigation.data.navigation.some(
      (node) => node.route_key === 'email-delivery',
    )
  const navigate = useNavigate()
  const {
    timezone,
    error: timeError,
    retry: retryTime,
  } = useOperationsTimezone()
  const today = useOperationsDay(timezone ?? 'UTC')
  const route = usePageRouteState(validateMailSearch)
  const search = route.value
  const range =
    search.from &&
    search.to &&
    dateWindowValid({ from: search.from, to: search.to }, 90, today)
      ? { from: search.from, to: search.to }
      : { from: dateOffset(today, -6), to: today }
  const filters: MailSearch = {
    ...search,
    ...range,
    page: search.page ?? 1,
    per_page: search.per_page ?? 20,
  }
  const q = useFilteredQuery({
    queryKey: ['mail-delivery', identity, filters],
    filterScope: ['mail-delivery', identity],
    queryFn: ({ signal }) => getMailDeliveries(filters, signal),
    enabled: configured && !!timezone,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const [selected, setSelected] = useState<{
    id: string
    identity: string
    reissued?: boolean
  } | null>(null)
  const canDetail =
    configured &&
    q.data?.can_detail === true &&
    !q.isError &&
    session.capabilities.includes('mail-delivery.detail')
  useEffect(() => {
    if (
      (permission && navigation.isSuccess && !configured) ||
      (q.error instanceof ApiHttpError && q.error.status === 404)
    )
      void navigate({ to: '/dashboard', replace: true })
  }, [permission, navigation.isSuccess, configured, q.error, navigate])
  const update = (patch: MailSearch, replace = false) => {
    setSelected(null)
    route.update({ ...patch, page: patch.page ?? 1 }, { replace })
  }
  const canClear = !!(
    search.search ||
    search.source ||
    search.state ||
    search.sort ||
    search.from ||
    search.to
  )
  const label = (r: MailRow) => r.subject ?? mailSourceLabel(r.source, t)
  const time = (r: MailRow) =>
    operationDateTime(r.updated_at, timezone ?? 'UTC', language)
  const columns: DataColumn<MailRow>[] = [
    {
      id: 'subject',
      label: t('Subject', 'Subjek'),
      cell: (r) => (
        <div className="min-w-0">
          <span className="block font-medium">{label(r)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {r.id}
          </span>
        </div>
      ),
      required: true,
    },
    {
      id: 'recipient',
      label: t('Recipient', 'Penerima'),
      cell: (r) => (
        <span className="whitespace-nowrap">
          {r.recipient ?? '—'}
          {r.recipient_count > 1 && (
            <span className="ml-1 text-xs text-muted-foreground">
              +{r.recipient_count - 1}
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'source',
      label: t('Source', 'Sumber'),
      cell: (r) => mailSourceLabel(r.source, t),
    },
    {
      id: 'status',
      label: t('Status', 'Status'),
      cell: (r) => <MailStatus state={r.state} />,
    },
    {
      id: 'attempts',
      label: t('Attempts', 'Percobaan'),
      cell: (r) => r.attempt_count,
    },
    {
      id: 'time',
      label: t('Last update', 'Pembaruan terakhir'),
      cell: time,
      sortable: true,
    },
  ]
  if (
    !permission ||
    (q.error instanceof ApiHttpError && q.error.status === 403)
  )
    return <SettingsError code={403} />
  return (
    <div className="min-w-0 space-y-4">
      <AccessPageHeader
        divider={false}
        title={t('Email Delivery', 'Pengiriman Email')}
        description={t(
          'Review email processing, relay acceptance and delivery issues.',
          'Tinjau pemrosesan email, penerimaan oleh relay, dan kendala pengiriman.',
        )}
      />
      <MailDeliveryOverview
        stats={!q.isError ? (q.data?.stats ?? null) : null}
        pending={
          !navigation.isError &&
          !timeError &&
          (!configured || !timezone || q.isPending)
        }
      />
      {!configured || !timezone ? (
        navigation.isError || timeError ? (
          <div className="rounded-lg border bg-card p-4 space-y-2">
            <AuthError error={navigation.error ?? timeError} />
            <button
              className="text-sm underline"
              onClick={() => {
                void navigation.refetch()
                retryTime()
              }}
            >
              {t('Try again', 'Coba lagi')}
            </button>
          </div>
        ) : (
          <DirectoryLoadingSkeleton
            label={t('Loading email delivery', 'Memuat pengiriman email')}
            filters={3}
          />
        )
      ) : (
        <>
          <AccessToolbar
            search={search.search ?? ''}
            onSearch={(value) =>
              update({ search: value.slice(0, 100) || undefined }, true)
            }
            placeholder={t(
              'Search subject or reference',
              'Cari subjek atau referensi',
            )}
            filters={[
              {
                label: t('Status', 'Status'),
                value: search.state ?? 'all',
                options: [
                  { value: 'all', label: t('All statuses', 'Semua status') },
                  ...mailStates.map((value) => ({
                    value,
                    label: mailStateLabel(value, t),
                  })),
                ],
                onChange: (value) =>
                  update({
                    state: mailStates.find((state) => state === value),
                  }),
              },
              {
                label: t('Source', 'Sumber'),
                value: search.source ?? 'all',
                options: [
                  { value: 'all', label: t('All sources', 'Semua sumber') },
                  ...mailSources.map((value) => ({
                    value,
                    label: mailSourceLabel(value, t),
                  })),
                ],
                onChange: (value) =>
                  update({
                    source: mailSources.find((source) => source === value),
                  }),
              },
            ]}
            canClear={canClear}
            onClear={() => {
              setSelected(null)
              route.update({}, { reset: true })
            }}
            order={
              <DataTableOrder
                locale={language}
                columns={columns}
                columnId="time"
                direction={search.sort === 'oldest' ? 'asc' : 'desc'}
                onSelect={(_, direction) =>
                  update({ sort: direction === 'asc' ? 'oldest' : undefined })
                }
                label={t('Order', 'Urutan')}
                ascendingLabel={t('Oldest first', 'Terlama dulu')}
                descendingLabel={t('Newest first', 'Terbaru dulu')}
                compact
              />
            }
            facets={
              <OperationsDate
                value={range}
                today={today}
                timezone={timezone}
                historyDays={90}
                onChange={update}
              />
            }
          />
          <DataTable
            rows={q.isError ? [] : (q.data?.data ?? [])}
            rowId={(r) => r.id}
            rowLabel={label}
            columns={columns}
            hiddenColumns={[]}
            locale={language}
            getRowAction={
              canDetail
                ? (row) => ({
                    label: t(
                      'View delivery details',
                      'Lihat detail pengiriman',
                    ),
                    icon: ChevronRight,
                    onSelect: () => setSelected({ id: row.id, identity }),
                  })
                : undefined
            }
            compactMobile={{
              skeletonIdentity: 'context',
              skeletonTrailing: ['badge', 'action'],
              sortLabel: t('Order', 'Urutan'),
              ascendingLabel: t('Oldest first', 'Terlama dulu'),
              descendingLabel: t('Newest first', 'Terbaru dulu'),
              identity: (row) => (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block break-words text-sm font-semibold">
                      {label(row)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {row.recipient ?? '—'}{' '}
                      {row.recipient_count > 1
                        ? '+' + (row.recipient_count - 1)
                        : ''}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {mailSourceLabel(row.source, t)} · {time(row)}
                    </span>
                  </span>
                  <MailStatus state={row.state} />
                  {canDetail && (
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  )}
                </span>
              ),
            }}
            loading={q.isPending}
            refreshing={q.isFetching && !q.isPending}
            error={q.isError}
            onRetry={() => void q.refetch()}
            navigation={{
              mode: 'pagination',
              page: q.data?.page ?? filters.page ?? 1,
              pageSize: q.data?.per_page ?? filters.per_page ?? 20,
              total: q.data?.total ?? 0,
              onPageChange: (page) => update({ page }),
              onPageSizeChange: (size) => {
                if (
                  size === 5 ||
                  size === 10 ||
                  size === 20 ||
                  size === 25 ||
                  size === 50
                )
                  update({ per_page: size })
              },
            }}
            emptyTitle={t(
              'No email deliveries found',
              'Pengiriman email tidak ditemukan',
            )}
            emptyDescription={t(
              'No new tracked email matches this period and filters.',
              'Tidak ada email terlacak baru sesuai periode dan filter ini.',
            )}
          />
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="size-4 shrink-0" aria-hidden />
            {t(
              'Accepted means the mail relay accepted the message, not that it was delivered to an inbox or read.',
              'Diterima berarti relay menerima pesan, bukan berarti email telah masuk ke kotak masuk atau dibaca.',
            )}
          </p>
          {selected?.identity === identity &&
            canDetail &&
            (selected.reissued ||
              q.data?.data.some((row) => row.id === selected.id)) && (
              <MailDeliveryDialog
                key={selected.id}
                id={selected.id}
                accountId={accountId}
                identity={identity}
                timezone={timezone}
                onClose={() => setSelected(null)}
                onChanged={(nextDeliveryId) => {
                  setSelected({ id: nextDeliveryId, identity, reissued: true })
                  void q.refetch()
                }}
              />
            )}
        </>
      )}
    </div>
  )
}
