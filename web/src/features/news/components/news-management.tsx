import { Archive, Eye, Pencil, Plus, Send } from 'lucide-react'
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
import type { NewsManagementRow, NewsStatus, NewsView } from '../news-state'
export type NewsManagementFilters = {
  search: string
  status: 'all' | NewsStatus
  audience: 'all' | 'global' | 'teams'
}
export function NewsStatusBadge({ status }: { status: NewsStatus }) {
  const { t } = useAuthLanguage()
  const labels = {
    draft: t('Draft', 'Draft'),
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
            : status === 'draft'
              ? 'bg-amber-500'
              : 'bg-muted-foreground')
        }
      />
      {labels[status]}
    </Badge>
  )
}
export function NewsManagementPanel({
  view,
  filters,
  onFilters,
  teamsEnabled,
  canCreate,
  onCreate,
  onDetail,
  onEdit,
  onPublish,
  onArchive,
  onDelivery,
  formatDate,
  pagination,
  onRetry,
}: {
  view: NewsView<readonly NewsManagementRow[]>
  filters: NewsManagementFilters
  onFilters: (value: NewsManagementFilters) => void
  teamsEnabled: boolean
  canCreate: boolean
  onCreate: () => void
  onDetail: (row: NewsManagementRow) => void
  onEdit: (row: NewsManagementRow) => void
  onPublish: (row: NewsManagementRow) => void
  onArchive: (row: NewsManagementRow) => void
  onDelivery: (row: NewsManagementRow) => void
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
  const header = (
    <PageHeader
      title={t('News & Announcements', 'Berita & Pengumuman')}
      description={t(
        'Manage authorized announcements. Actions depend on the exact privilege and scope.',
        'Kelola pengumuman yang diizinkan. Aksi mengikuti izin dan cakupan yang tepat.',
      )}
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
  const identity = (r: NewsManagementRow) => (
    <div className="min-w-0 space-y-1">
      <p className="break-words font-medium">{r.title}</p>
      <p className="text-xs text-muted-foreground">
        {r.updatedAfterPublish
          ? t('Updated after publication', 'Diubah setelah terbit')
          : 'Rev. ' + r.revision}
      </p>
    </div>
  )
  const columns: DataColumn<NewsManagementRow>[] = [
    {
      id: 'title',
      label: t('Announcement', 'Pengumuman'),
      required: true,
      skeleton: 'title',
      cell: identity,
    },
    ...(teamsEnabled
      ? [
          {
            id: 'audience',
            label: t('Audience', 'Audiens'),
            cell: (r: NewsManagementRow) => (
              <span className="break-words text-xs">{r.audienceLabel}</span>
            ),
          },
        ]
      : []),
    {
      id: 'status',
      label: t('Status', 'Status'),
      cell: (r) => <NewsStatusBadge status={r.status} />,
    },
    {
      id: 'updated',
      label: t('Updated / Published', 'Diperbarui / Terbit'),
      cell: (r) => (
        <time
          dateTime={
            r.updatedAfterPublish
              ? r.updated_at
              : (r.published_at ?? r.updated_at)
          }
        >
          {formatDate(
            r.updatedAfterPublish
              ? r.updated_at
              : (r.published_at ?? r.updated_at),
          )}
        </time>
      ),
    },
  ]
  const actions: DataRowAction<NewsManagementRow>[] = [
    {
      label: t('Details', 'Detail'),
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
    <div className="min-w-0 space-y-4">
      {header}
      <AccessToolbar
        search={filters.search}
        onSearch={(search) => onFilters({ ...filters, search })}
        placeholder={t('Search announcements…', 'Cari pengumuman…')}
        filters={[
          {
            label: t('Status', 'Status'),
            value: filters.status,
            options: [
              { value: 'all', label: t('All statuses', 'Semua status') },
              { value: 'draft', label: 'Draft' },
              { value: 'published', label: t('Published', 'Terbit') },
              { value: 'expired', label: t('Expired', 'Kedaluwarsa') },
              { value: 'archived', label: t('Archived', 'Diarsipkan') },
            ],
            onChange: (value) =>
              onFilters({
                ...filters,
                status: ['draft', 'published', 'expired', 'archived'].includes(
                  value,
                )
                  ? (value as NewsStatus)
                  : 'all',
              }),
          },
          ...(teamsEnabled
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
          available
            ? view.data.filter((r) => teamsEnabled || r.scope_kind === 'global')
            : []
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
              <NewsStatusBadge status={r.status} />
              {teamsEnabled && (
                <span className="text-xs text-muted-foreground">
                  {r.audienceLabel}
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
