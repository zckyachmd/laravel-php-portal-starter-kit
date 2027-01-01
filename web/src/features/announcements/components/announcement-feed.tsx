import { ArrowLeft, ChevronRight, Megaphone, Pin } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { AccessToolbar } from '@/features/access-management/components/access-presentation'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { AnnouncementPinBadge } from './announcement-pin-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { AnnouncementListLoadingRows } from '@/components/shared/announcement-loading-anatomy'
import { useAuthLanguage } from '@/features/auth'
import {
  visibleAnnouncementItems,
  orderedAnnouncementItems,
  authorizedAnnouncementDetail,
  type AnnouncementContext,
  type AnnouncementReaderItem,
  type AnnouncementReaderDetail,
  type AnnouncementView,
} from '../announcement-state'
import {
  AnnouncementReaderContent,
  type AnnouncementReadReceipt,
} from './announcement-reader-content'
export type AnnouncementFeedFilters = {
  search: string
  audience: 'all' | 'global' | 'team'
  unread: boolean
}
export function AnnouncementFeed({
  view,
  detail,
  selectedId,
  context,
  now,
  filters,
  onFilters,
  onOpen,
  onBack,
  formatDate,
  canMarkVisibleRead = false,
  onMarkVisibleRead,
  onRetry,
  onReadReceipt,
}: {
  view: AnnouncementView<readonly AnnouncementReaderItem[]>
  detail: AnnouncementView<AnnouncementReaderDetail> | null
  selectedId: string | null
  context: AnnouncementContext
  now: number
  filters: AnnouncementFeedFilters
  onFilters: (next: AnnouncementFeedFilters, replace?: boolean) => void
  onOpen: (id: string) => void
  onBack: () => void
  formatDate: (value: string) => string
  canMarkVisibleRead?: boolean
  onMarkVisibleRead?: (ids: string[]) => void
  onRetry?: () => void
  onReadReceipt?: AnnouncementReadReceipt
}) {
  const { t } = useAuthLanguage()
  const title = t('Announcements', 'Pengumuman')
  const scopeLabel = (item: AnnouncementReaderItem) =>
    item.scope.kind === 'global' ? t('Global', 'Global') : item.scope.label
  const items =
    view.kind === 'ready'
      ? orderedAnnouncementItems(
          visibleAnnouncementItems(view.data, context, now),
        )
      : []
  // A direct link may target an authorized item outside the bounded list. Only the exact fresh detail response is accepted.
  const direct =
    detail?.kind === 'ready' &&
    detail.data.id === selectedId &&
    detail.data.canDetail
      ? visibleAnnouncementItems([detail.data], context, now)[0]
      : undefined
  const selected =
    items.find((i) => i.id === selectedId && i.canDetail) ?? direct
  const authorizedDetail =
    view.kind === 'ready'
      ? authorizedAnnouncementDetail(selected, detail, context, now)
      : undefined
  const available = view.kind === 'ready'
  const unread = items.filter((i) => i.unread)
  const filtered =
    !!filters.search.trim() || filters.unread || filters.audience !== 'all'
  const header = (
    <PageHeader
      title={title}
      description={
        context.kind === 'team'
          ? t(
              'Updates for Global and your current team.',
              'Pembaruan global dan tim Anda saat ini.',
            )
          : t('Global announcements.', 'Pengumuman global.')
      }
      actions={
        <>
          {available &&
          !selectedId &&
          canMarkVisibleRead &&
          onMarkVisibleRead &&
          unread.length > 0 ? (
            <Button
              variant="outline"
              onClick={() => onMarkVisibleRead(unread.map((i) => i.id))}
            >
              {t('Mark visible read', 'Tandai yang terlihat dibaca')}
            </Button>
          ) : undefined}
        </>
      }
    />
  )
  if (view.kind === 'unavailable')
    return (
      <div className="w-full min-w-0 space-y-4">
        {header}
        <Card className="min-h-40 items-center justify-center p-5 text-center">
          <Megaphone aria-hidden className="size-6 text-muted-foreground" />
          <p className="font-medium">
            {t('Announcements unavailable', 'Pengumuman tidak tersedia')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              'This content is not available in your current access.',
              'Konten tidak tersedia untuk akses saat ini.',
            )}
          </p>
        </Card>
      </div>
    )
  if (view.kind === 'error')
    return (
      <div className="w-full min-w-0 space-y-4">
        {header}
        <p role="alert" className="rounded-lg border p-4 text-sm">
          {t('Could not load announcements.', 'Gagal memuat pengumuman.')}{' '}
          {onRetry && (
            <Button variant="text" onClick={onRetry}>
              {t('Retry', 'Coba lagi')}
            </Button>
          )}
        </p>
      </div>
    )
  const feedToolbar = (
    <div className="border-b p-3 sm:p-4">
      <AccessToolbar
        search={filters.search}
        onSearch={(search) => onFilters({ ...filters, search }, true)}
        placeholder={t('Search announcements…', 'Cari pengumuman…')}
        filters={[
          ...(context.kind === 'team'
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
                    { value: 'team', label: context.teamName },
                  ],
                  onChange: (value: string) =>
                    onFilters({
                      ...filters,
                      audience:
                        value === 'global' || value === 'team' ? value : 'all',
                    }),
                },
              ]
            : []),
          {
            label: t('Read status', 'Status dibaca'),
            value: filters.unread ? 'unread' : 'all',
            options: [
              {
                value: 'all',
                label: t('All statuses', 'Semua status'),
              },
              { value: 'unread', label: t('Unread only', 'Belum dibaca') },
            ],
            onChange: (value) =>
              onFilters({ ...filters, unread: value === 'unread' }),
          },
        ]}
      />
    </div>
  )
  const emptyFeed = (
    <CardContent className="grid min-h-44 place-content-center justify-items-center gap-2 p-5 text-center sm:min-h-48">
      <span className="grid size-11 place-items-center rounded-xl border bg-muted/30">
        <Megaphone aria-hidden className="size-5 text-muted-foreground" />
      </span>
      <p className="font-medium">
        {filtered
          ? t('No matching announcements', 'Pengumuman tidak ditemukan')
          : t('No announcements', 'Belum ada pengumuman')}
      </p>
      <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
        {filtered
          ? t('Adjust or clear your filters.', 'Sesuaikan atau hapus filter.')
          : t(
              'New authorized updates will appear here.',
              'Pembaruan yang diizinkan akan muncul di sini.',
            )}
      </p>
      {filtered && (
        <Button
          variant="text"
          size="sm"
          className="min-h-11"
          onClick={() =>
            onFilters({ search: '', audience: 'all', unread: false })
          }
        >
          {t('Clear filters', 'Hapus filter')}
        </Button>
      )}
    </CardContent>
  )
  const row = (item: AnnouncementReaderItem) => {
    const content = (
      <>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 break-words text-base leading-snug font-semibold">
              {item.unread && (
                <span
                  role="img"
                  aria-label={t('Unread', 'Belum dibaca')}
                  className="mr-1.5 inline-block size-1.5 align-middle rounded-full bg-primary"
                />
              )}
              {item.title}
            </h2>
            {item.pinned && (
              <AnnouncementPinBadge label={t('Pinned', 'Disematkan')} />
            )}
            <Badge variant="outline">{scopeLabel(item)}</Badge>
          </div>
          <p className="line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">
            {item.excerpt}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="break-words">
              {t('Published by', 'Diterbitkan oleh')}{' '}
              {item.actorLabel ?? t('Unavailable', 'Tidak tersedia')}
            </span>
            <time dateTime={item.published_at}>
              {formatDate(item.published_at)}
            </time>
            {typeof item.reader_count === 'number' && (
              <span className="sm:hidden tabular-nums">
                {item.reader_count} {t('reads', 'dibaca')}
              </span>
            )}
          </div>
        </div>
        {typeof item.reader_count === 'number' && (
          <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:inline">
            {item.reader_count} {t('reads', 'dibaca')}
          </span>
        )}
        {item.canDetail && (
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
        )}
      </>
    )
    const cls =
      'flex w-full min-w-0 items-center gap-3 px-3 py-4 text-start sm:gap-5 sm:px-5 ' +
      (item.pinned ? 'bg-muted/20' : '')
    return item.canDetail ? (
      <button
        key={item.id}
        type="button"
        className={
          cls +
          ' hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring'
        }
        onClick={() => onOpen(item.id)}
      >
        {content}
      </button>
    ) : (
      <div key={item.id} className={cls}>
        {content}
      </div>
    )
  }
  const pinned = items.filter((item) => item.pinned)
  const ordinary = items.filter((item) => !item.pinned)
  const loading = view.kind === 'loading'
  const detailHeader = (
    <PageHeader
      back={
        <Button variant="text" size="sm" className="min-h-11" onClick={onBack}>
          <ArrowLeft aria-hidden className="size-4" />
          {t('Back to announcements', 'Kembali ke pengumuman')}
        </Button>
      }
      title={authorizedDetail?.title ?? title}
      meta={
        authorizedDetail ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
            <Badge variant="outline">{scopeLabel(authorizedDetail)}</Badge>
            {authorizedDetail.pinned && (
              <Badge variant="outline" className="gap-1">
                <Pin aria-hidden className="size-3" />
                {authorizedDetail.pinned_until
                  ? t('Pinned until', 'Disematkan hingga') +
                    ' ' +
                    formatDate(authorizedDetail.pinned_until)
                  : t('Pinned', 'Disematkan')}
              </Badge>
            )}
            <span>
              {t('Posted by', 'Diterbitkan oleh')}
              {': '}
              {authorizedDetail.actorLabel ??
                t('Unavailable', 'Tidak tersedia')}
            </span>
            <time dateTime={authorizedDetail.published_at}>
              {formatDate(authorizedDetail.published_at)}
            </time>
            {authorizedDetail.updated_at !== authorizedDetail.published_at && (
              <Badge variant="outline">{t('Updated', 'Diperbarui')}</Badge>
            )}
            {authorizedDetail.expires_at && (
              <span>
                {t('Expires', 'Kedaluwarsa')}
                {': '}
                {formatDate(authorizedDetail.expires_at)}
              </span>
            )}
            {typeof authorizedDetail.reader_count === 'number' && (
              <span className="tabular-nums">
                {authorizedDetail.reader_count} {t('reads', 'dibaca')}
              </span>
            )}
          </div>
        ) : loading || detail?.kind === 'loading' ? (
          <div
            aria-hidden="true"
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
          >
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-40 max-w-full" />
            <Skeleton className="h-5 w-32 max-w-full" />
          </div>
        ) : null
      }
    />
  )
  return (
    <div className="w-full min-w-0 space-y-4" data-news-reader>
      {selectedId ? detailHeader : header}
      {selectedId ? (
        <Card
          className="w-full min-w-0 gap-0 py-0"
          aria-busy={loading || detail?.kind === 'loading'}
        >
          <CardContent className="w-full min-w-0 space-y-5 p-4 sm:p-6">
            {authorizedDetail ? (
              <div className="max-w-[78ch] min-w-0 space-y-5">
                <AnnouncementReaderContent
                  key={
                    authorizedDetail.id +
                    ':' +
                    (authorizedDetail.publish_generation ?? '')
                  }
                  detail={authorizedDetail}
                  onReadReceipt={onReadReceipt}
                />
                {authorizedDetail.unread &&
                  canMarkVisibleRead &&
                  onMarkVisibleRead && (
                    <Button
                      variant="outline"
                      onClick={() => onMarkVisibleRead([authorizedDetail.id])}
                    >
                      {t('Mark as read', 'Tandai dibaca')}
                    </Button>
                  )}
              </div>
            ) : loading || detail?.kind === 'loading' ? (
              <>
                <Skeleton className="h-6 w-4/5 max-w-[78ch]" />
                <Skeleton className="h-32 w-full max-w-[78ch]" />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('Announcement unavailable.', 'Pengumuman tidak tersedia.')}
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full min-w-0 gap-0 py-0" aria-busy={loading}>
          {feedToolbar}
          {loading ? (
            <AnnouncementListLoadingRows
              label={t('Loading announcements', 'Memuat pengumuman')}
            />
          ) : !items.length ? (
            emptyFeed
          ) : (
            <>
              {pinned.length > 0 && (
                <section
                  aria-label={t(
                    'Pinned announcements',
                    'Pengumuman disematkan',
                  )}
                >
                  <div className="border-b bg-muted/20 px-4 py-2 text-xs font-medium text-muted-foreground">
                    {t('Pinned announcements', 'Pengumuman disematkan')}
                  </div>
                  <div className="divide-y divide-border">
                    {pinned.map(row)}
                  </div>
                </section>
              )}
              {ordinary.length > 0 && (
                <section
                  aria-label={t('Latest announcements', 'Pengumuman terbaru')}
                >
                  <div className="border-y bg-muted/20 px-4 py-2 text-xs font-medium text-muted-foreground">
                    {t('Latest announcements', 'Pengumuman terbaru')}
                  </div>
                  <div className="divide-y divide-border">
                    {ordinary.map(row)}
                  </div>
                </section>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  )
}
