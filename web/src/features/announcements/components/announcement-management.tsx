import {
  Archive,
  CalendarClock,
  Eye,
  Pencil,
  Plus,
  Send,
  XCircle,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { AccessToolbar } from '@/features/access-management/components/access-presentation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuthLanguage } from '@/features/auth'
import {
  visibleAnnouncementManagementRows,
  type AnnouncementContext,
  type AnnouncementManagementRow,
  type AnnouncementStatus,
  type AnnouncementView,
} from '../announcement-state'
export type AnnouncementManagementFilters = {
  search: string
  status: 'all' | AnnouncementStatus
  audience: 'all' | 'global' | 'teams'
}
export function AnnouncementStatusBadge({
  status,
}: {
  status: AnnouncementStatus
}) {
  const { t } = useAuthLanguage()
  const labels = {
    draft: t('Draft', 'Draft'),
    scheduled: t('Scheduled', 'Terjadwal'),
    schedule_failed: t('Schedule failed', 'Jadwal gagal'),
    published: t('Published', 'Terbit'),
    expired: t('Expired', 'Kedaluwarsa'),
    archived: t('Archived', 'Diarsipkan'),
  }
  return (
    <Badge variant="outline" className="gap-1.5">
      <span
        aria-hidden
        className={
          'size-1.5 rounded-full ' +
          (status === 'published'
            ? 'bg-emerald-500'
            : status === 'scheduled'
              ? 'bg-primary'
              : status === 'draft' || status === 'schedule_failed'
                ? 'bg-amber-500'
                : 'bg-muted-foreground')
        }
      />
      {labels[status]}
    </Badge>
  )
}
export function AnnouncementManagementPanel({
  view,
  filters,
  onFilters,
  context,
  canCreate,
  onCreate,
  onDetail,
  onEdit,
  onPublish,
  onArchive,
  onDelivery,
  onSchedule,
  onCancelSchedule,
  scheduleAvailable = false,
  formatDate,
  pagination,
  onRetry,
}: {
  view: AnnouncementView<readonly AnnouncementManagementRow[]>
  filters: AnnouncementManagementFilters
  onFilters: (value: AnnouncementManagementFilters, replace?: boolean) => void
  context: AnnouncementContext
  canCreate: boolean
  onCreate: () => void
  onDetail: (row: AnnouncementManagementRow) => void
  onEdit: (row: AnnouncementManagementRow) => void
  onPublish: (row: AnnouncementManagementRow) => void
  onArchive: (row: AnnouncementManagementRow) => void
  onDelivery: (row: AnnouncementManagementRow) => void
  onSchedule?: (row: AnnouncementManagementRow) => void
  onCancelSchedule?: (row: AnnouncementManagementRow) => void
  scheduleAvailable?: boolean
  formatDate: (value: string) => string
  pagination: {
    page: number
    pageSize: number
    total: number
    onPageChange: (page: number) => void
  }
  onRetry?: () => void
}) {
  const { t, language } = useAuthLanguage()
  const available = view.kind === 'ready'
  const showAudience = context.kind === 'console' && context.teamsEnabled
  const header = (
    <PageHeader
      title={t('Announcements', 'Pengumuman')}
      description={
        context.kind === 'team'
          ? t(
              'Manage announcements for ' + context.teamName + '.',
              'Kelola pengumuman untuk ' + context.teamName + '.',
            )
          : t(
              'Manage authorized announcements.',
              'Kelola pengumuman yang diizinkan.',
            )
      }

      actions={
        available && canCreate ? (
          <Button onClick={onCreate}>
            <Plus aria-hidden className="size-4" />
            {t('Create announcement', 'Buat pengumuman')}
          </Button>
        ) : undefined
      }
    />
  )
  if (view.kind === 'unavailable')
    return (
      <div className="space-y-4">
        {header}
        <p
          role="status"
          className="rounded-lg border p-4 text-sm text-muted-foreground"
        >
          {t(
            'Announcement management unavailable.',
            'Pengelolaan pengumuman tidak tersedia.',
          )}
        </p>
      </div>
    )
  const identity = (r: AnnouncementManagementRow) => (
    <div className="min-w-0 space-y-1">
      <p className="break-words font-medium">{r.title}</p>
      <p className="text-xs text-muted-foreground">
        {r.updatedAfterPublish
          ? t('Updated after publication', 'Diubah setelah terbit')
          : 'Rev. ' + r.revision}
      </p>
    </div>
  )
  const columns: DataColumn<AnnouncementManagementRow>[] = [
    {
      id: 'title',
      label: t('Announcement', 'Pengumuman'),
      required: true,
      skeleton: 'title',
      cell: identity,
    },
    ...(showAudience
      ? [
          {
            id: 'audience',
            label: t('Audience', 'Audiens'),
            cell: (r: AnnouncementManagementRow) => (
              <Badge
                variant="outline"
                className="max-w-full whitespace-normal break-words"
              >
                {r.audienceLabel}
              </Badge>
            ),
          },
        ]
      : []),
    {
      id: 'status',
      label: t('Status', 'Status'),
      cell: (r) => <AnnouncementStatusBadge status={r.status} />,
    },
    ...(available && view.data.some((r) => typeof r.reader_count === 'number')
      ? [
          {
            id: 'reader_count',
            label: t('Reads', 'Dibaca'),
            cell: (r: AnnouncementManagementRow) => (
              <span className="tabular-nums text-xs">
                {typeof r.reader_count === 'number' ? r.reader_count : '—'}
              </span>
            ),
          },
        ]
      : []),
    {
      id: 'updated',
      label: t(
        scheduleAvailable ? 'Scheduled / Published' : 'Updated / Published',
        scheduleAvailable ? 'Terjadwal / Terbit' : 'Diperbarui / Terbit',
      ),
      cell: (r) => (
        <time
          dateTime={
            r.scheduled_at ??
            (r.updatedAfterPublish
              ? r.updated_at
              : (r.published_at ?? r.updated_at))
          }
        >
          {formatDate(
            r.scheduled_at ??
              (r.updatedAfterPublish
                ? r.updated_at
                : (r.published_at ?? r.updated_at)),
          )}
        </time>
      ),
    },
  ]
  const actions: DataRowAction<AnnouncementManagementRow>[] = [
    {
      label: t('View announcement', 'Lihat pengumuman'),
      icon: Eye,
      available: (r) => r.capabilities.canDetail,
      onSelect: onDetail,
    },
    {
      label: t('Edit', 'Edit'),
      icon: Pencil,
      available: (r) => r.capabilities.canEdit,
      onSelect: onEdit,
    },
    {
      label: t('Review publish', 'Tinjau penerbitan'),
      icon: Send,
      available: (r) => r.status === 'draft' && r.capabilities.canPublish,
      onSelect: onPublish,
    },
    {
      label: t('Schedule or reschedule', 'Jadwalkan atau jadwalkan ulang'),
      icon: CalendarClock,
      available: (r) => r.capabilities.canSchedule === true && !!onSchedule,
      onSelect: (r) => onSchedule?.(r),
    },
    {
      label: t('Cancel schedule', 'Batalkan jadwal'),
      icon: XCircle,
      destructive: true,
      available: (r) =>
        r.capabilities.canCancelSchedule === true && !!onCancelSchedule,
      onSelect: (r) => onCancelSchedule?.(r),
    },
    {
      label: t('Delivery summary', 'Ringkasan pengiriman'),
      available: (r) => r.capabilities.canViewDelivery,
      onSelect: onDelivery,
    },
    {
      label: t('Archive', 'Arsipkan'),
      icon: Archive,
      destructive: true,
      available: (r) => r.status !== 'archived' && r.capabilities.canArchive,
      onSelect: onArchive,
    },
  ]
  return (
    <div className="w-full min-w-0 space-y-4">
      {header}
      <AccessToolbar
        search={filters.search}
        onSearch={(search) => onFilters({ ...filters, search }, true)}
        placeholder={t('Search announcements…', 'Cari pengumuman…')}
        filters={[
          {
            label: t('Status', 'Status'),
            value: filters.status,
            options: [
              { value: 'all', label: t('All statuses', 'Semua status') },
              { value: 'draft', label: 'Draft' },
              ...(scheduleAvailable
                ? [
                    { value: 'scheduled', label: t('Scheduled', 'Terjadwal') },
                    {
                      value: 'schedule_failed',
                      label: t('Schedule failed', 'Jadwal gagal'),
                    },
                  ]
                : []),
              { value: 'published', label: t('Published', 'Terbit') },
              { value: 'expired', label: t('Expired', 'Kedaluwarsa') },
              { value: 'archived', label: t('Archived', 'Diarsipkan') },
            ],
            onChange: (value) =>
              onFilters({
                ...filters,
                status: [
                  'draft',
                  'scheduled',
                  'schedule_failed',
                  'published',
                  'expired',
                  'archived',
                ].includes(value)
                  ? (value as AnnouncementStatus)
                  : 'all',
              }),
          },
          ...(showAudience
            ? [
                {
                  label: t('Audience', 'Audiens'),
                  value: filters.audience,
                  options: [
                    {
                      value: 'all',
                      label: t('All audiences', 'Semua audiens'),
                    },
                    { value: 'global', label: 'Global' },
                    {
                      value: 'teams',
                      label: t('Selected teams', 'Tim terpilih'),
                    },
                  ],
                  onChange: (value: string) =>
                    onFilters({
                      ...filters,
                      audience:
                        value === 'global' || value === 'teams' ? value : 'all',
                    }),
                },
              ]
            : []),
        ]}
      />
      <DataTable
        rows={
          available ? visibleAnnouncementManagementRows(view.data, context) : []
        }
        rowId={(r) => r.id}
        columns={columns}
        hiddenColumns={[]}
        actions={actions}
        getRowAction={(r) =>
          r.capabilities.canDetail ? actions[0] : undefined
        }
        rowLabel={(r) => r.title}
        locale={language}
        loading={view.kind === 'loading'}
        error={view.kind === 'error'}
        onRetry={onRetry}
        navigation={{ mode: 'pagination', ...pagination }}
        compactMobile={{
          identity,
          summary: (r) => (
            <div className="flex flex-wrap items-center gap-2">
              <AnnouncementStatusBadge status={r.status} />
              <Badge
                variant="outline"
                className="max-w-full whitespace-normal break-words"
              >
                {context.kind === 'team' ? context.teamName : r.audienceLabel}
              </Badge>
              <time
                className="text-xs text-muted-foreground"
                dateTime={
                  r.scheduled_at ??
                  (r.updatedAfterPublish
                    ? r.updated_at
                    : (r.published_at ?? r.updated_at))
                }
              >
                {formatDate(
                  r.scheduled_at ??
                    (r.updatedAfterPublish
                      ? r.updated_at
                      : (r.published_at ?? r.updated_at)),
                )}
              </time>
              {typeof r.reader_count === 'number' && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {r.reader_count} {t('reads', 'dibaca')}
                </span>
              )}
            </div>
          ),
          sortLabel: t('Sort', 'Urutkan'),
          ascendingLabel: t('Ascending', 'Menaik'),
          descendingLabel: t('Descending', 'Menurun'),
        }}
        emptyTitle={t('No announcements', 'Belum ada pengumuman')}
        emptyDescription={t(
          'Authorized announcements will appear here.',
          'Pengumuman yang diizinkan akan muncul di sini.',
        )}
      />
    </div>
  )
}
