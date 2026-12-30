import type { ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Megaphone, Pin } from 'lucide-react'
import { PageHeader } from '@/components/shared/page-header'
import { AccessToolbar } from '@/features/access-management/components/access-presentation'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import {
  visibleNewsItems,
  authorizedNewsDetail,
  type NewsContext,
  type NewsReaderItem,
  type NewsReaderDetail,
  type NewsView,
} from '../news-state'
import { NewsMarkdown } from './news-markdown'
export type NewsFeedFilters = {
  search: string
  audience: 'all' | 'global' | 'team'
  unread: boolean
}
export function NewsFeed({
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
  managementAction,
}: {
  view: NewsView<readonly NewsReaderItem[]>
  detail: NewsView<NewsReaderDetail> | null
  selectedId: string | null
  context: NewsContext
  now: number
  filters: NewsFeedFilters
  onFilters: (next: NewsFeedFilters) => void
  onOpen: (id: string) => void
  onBack: () => void
  formatDate: (value: string) => string
  canMarkVisibleRead?: boolean
  onMarkVisibleRead?: (ids: string[]) => void
  onRetry?: () => void
  managementAction?: ReactNode
}) {
  const { t } = useAuthLanguage()
  const title = t('News & Announcements', 'Berita & Pengumuman')
  const scopeLabel = (item: NewsReaderItem) =>
    item.scope.kind === 'global' ? t('Global', 'Global') : item.scope.label
  const items =
    view.kind === 'ready' ? visibleNewsItems(view.data, context, now) : []
  // A direct link may target an authorized item outside the bounded list. Only the exact fresh detail response is accepted.
  const direct =
    detail?.kind === 'ready' &&
    detail.data.id === selectedId &&
    detail.data.canDetail
      ? visibleNewsItems([detail.data], context, now)[0]
      : undefined
  const selected =
    items.find((i) => i.id === selectedId && i.canDetail) ?? direct
  const authorizedDetail = authorizedNewsDetail(selected, detail, context, now)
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
              'Published updates authorized for your current workspace.',
              'Pembaruan terbit untuk ruang kerja saat ini.',
            )
          : t(
              'Published global announcements you are authorized to read.',
              'Pengumuman global terbit yang boleh Anda baca.',
            )
      }
      actions={
        <>
          {managementAction}
          {available &&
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
      <div className="space-y-4">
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
  if (view.kind === 'loading')
    return (
      <div className="space-y-4" aria-busy="true">
        {header}
        <Skeleton className="h-10 w-full" />
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    )
  if (view.kind === 'error')
    return (
      <div className="space-y-4">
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
        onSearch={(search) => onFilters({ ...filters, search })}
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
                label: t('All announcements', 'Semua pengumuman'),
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
  const feedHeader = (
    <>
      <CardSectionHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{t('Published feed', 'Pengumuman terbit')}</CardTitle>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {items.length} {t('shown', 'ditampilkan')}
          </span>
        )}
      </CardSectionHeader>
      {feedToolbar}
    </>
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
  return (
    <div className="min-w-0 space-y-4">
      {header}
      {items.length === 0 && !selectedId ? (
        <Card className="min-w-0 gap-0 py-0">
          {feedHeader}
          {emptyFeed}
        </Card>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <Card
            className={
              'min-w-0 gap-0 py-0 ' + (selectedId ? 'hidden lg:flex' : '')
            }
          >
            {feedHeader}
            {items.length === 0 && emptyFeed}
            <div className="divide-y">
              {items.map((item) => {
                const body = (
                  <>
                    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {context.kind === 'team' && (
                        <Badge variant="outline">{scopeLabel(item)}</Badge>
                      )}
                      {item.pinned && (
                        <Badge variant="outline" className="gap-1">
                          <Pin aria-hidden className="size-3" />
                          {t('Pinned', 'Disematkan')}
                        </Badge>
                      )}
                      {item.unread && (
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-primary">
                          <span
                            aria-hidden
                            className="size-1.5 shrink-0 rounded-full bg-primary"
                          />
                          {t('Unread', 'Belum dibaca')}
                        </span>
                      )}
                      <time className="ml-auto" dateTime={item.published_at}>
                        {formatDate(item.published_at)}
                      </time>
                    </div>
                    <p className="break-words text-sm font-semibold">
                      {item.title}
                    </p>
                    <p className="line-clamp-2 break-words text-xs text-muted-foreground">
                      {item.excerpt}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="break-words">
                        {item.actorLabel ?? t('Unavailable', 'Tidak tersedia')}
                      </span>
                      {item.canDetail && (
                        <span className="flex items-center gap-1 font-medium text-primary">
                          {t('Read more', 'Baca selengkapnya')}
                          <ChevronRight aria-hidden className="size-3.5" />
                        </span>
                      )}
                    </div>
                  </>
                )
                const cls =
                  'block min-h-14 w-full min-w-0 space-y-2 border-l-2 px-3 py-3 text-start sm:px-4 ' +
                  (selected?.id === item.id
                    ? 'border-primary bg-primary/5'
                    : 'border-transparent')
                return item.canDetail ? (
                  <button
                    key={item.id}
                    className={
                      cls +
                      ' hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-ring'
                    }
                    onClick={() => onOpen(item.id)}
                  >
                    {body}
                  </button>
                ) : (
                  <div key={item.id} className={cls}>
                    {body}
                  </div>
                )
              })}
            </div>
          </Card>
          <Card
            className={
              'min-w-0 gap-0 py-0 ' + (!selectedId ? 'hidden lg:flex' : '')
            }
          >
            <CardSectionHeader className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                variant="text"
                size="sm"
                className="lg:hidden"
                onClick={onBack}
              >
                <ArrowLeft aria-hidden className="size-4" />
                {t('Back to feed', 'Kembali ke feed')}
              </Button>
              {authorizedDetail && context.kind === 'team' && (
                <Badge variant="outline">{scopeLabel(authorizedDetail)}</Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {t('Read-only announcement', 'Pengumuman baca-saja')}
              </span>
            </CardSectionHeader>
            <CardContent className="min-w-0 space-y-4 p-4">
              {authorizedDetail ? (
                <>
                  <h2 className="break-words text-xl font-semibold">
                    {authorizedDetail.title}
                  </h2>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      {t('Posted by', 'Diterbitkan oleh')}:{' '}
                      {authorizedDetail.actorLabel ??
                        t('Unavailable', 'Tidak tersedia')}
                    </span>
                    <time dateTime={authorizedDetail.published_at}>
                      {formatDate(authorizedDetail.published_at)}
                    </time>
                    {authorizedDetail.updated_at !==
                      authorizedDetail.published_at && (
                      <Badge variant="outline">
                        {t('Updated', 'Diperbarui')}
                      </Badge>
                    )}
                    {authorizedDetail.expires_at && (
                      <span>
                        {t('Expires', 'Kedaluwarsa')}:{' '}
                        {formatDate(authorizedDetail.expires_at)}
                      </span>
                    )}
                  </div>
                  <NewsMarkdown value={authorizedDetail.body_markdown} />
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
                </>
              ) : selectedId && detail?.kind === 'loading' ? (
                <>
                  <Skeleton className="h-6 w-4/5" />
                  <Skeleton className="h-32 w-full" />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {selectedId
                    ? t(
                        'Announcement unavailable.',
                        'Pengumuman tidak tersedia.',
                      )
                    : t(
                        'Select an announcement to read.',
                        'Pilih pengumuman untuk dibaca.',
                      )}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
