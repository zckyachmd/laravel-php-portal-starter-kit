import { ChevronRight, Megaphone } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { AnnouncementPinBadge } from './announcement-pin-badge'
import { Button } from '@/components/ui/button'
import {
  DashboardCardHeader,
  DashboardCardHeaderSkeleton,
} from '@/features/dashboard/components/dashboard-primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import {
  dashboardAnnouncementItems,
  type AnnouncementContext,
  type AnnouncementReaderItem,
  type AnnouncementView,
} from '../announcement-state'
export function AnnouncementDashboardCard({
  view,
  context,
  now,
  formatDate,
  onOpen,
  onViewAll,
}: {
  view: AnnouncementView<readonly AnnouncementReaderItem[]>
  context: AnnouncementContext
  now: number
  formatDate: (value: string) => string
  onOpen: (id: string) => void
  onViewAll: () => void
}) {
  const { t } = useAuthLanguage()
  const items = dashboardAnnouncementItems(view, context, now)
  if (view.kind === 'loading')
    return (
      <Card
        className="min-w-0 gap-0 py-0"
        data-news-dashboard-card
        role="status"
        aria-busy="true"
        aria-label={t('Loading announcements', 'Memuat pengumuman')}
      >
        <DashboardCardHeaderSkeleton />
        <div aria-hidden="true" className="divide-y divide-border">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex min-h-14 min-w-0 items-center gap-2 px-4 py-2.5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="size-4 shrink-0" />
            </div>
          ))}
        </div>
      </Card>
    )
  if (view.kind !== 'ready' || items.length === 0) return null
  return (
    <Card className="min-w-0 gap-0 py-0" data-news-dashboard-card>
      <DashboardCardHeader
        icon={Megaphone}
        title={t('Announcements', 'Pengumuman')}
        description={
          context.kind === 'team'
            ? t(
                'Global and current team updates',
                'Pembaruan global dan tim saat ini',
              )
            : t(
                'Published global announcements',
                'Pengumuman global yang diterbitkan',
              )
        }
        action={
          <Button
            variant="text"
            size="sm"
            className="min-h-11 shrink-0 gap-1 px-1 text-xs"
            onClick={onViewAll}
          >
            {t('View all', 'Lihat semua')}
            <ChevronRight aria-hidden className="size-3.5" />
          </Button>
        }
      />
      <div className="divide-y divide-border">
        {items.map((item) => {
          const content = (
            <>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="break-words text-sm font-medium">{item.title}</p>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {item.pinned && (
                    <AnnouncementPinBadge label={t('Pinned', 'Disematkan')} />
                  )}
                  {context.kind === 'team' && (
                    <Badge variant="outline" className="max-w-full truncate">
                      {item.scope.kind === 'global'
                        ? t('Global', 'Global')
                        : item.scope.label}
                    </Badge>
                  )}
                  <time dateTime={item.published_at}>
                    {formatDate(item.published_at)}
                  </time>
                </div>
              </div>
              {item.canDetail && (
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              )}
            </>
          )
          const cls =
            'flex min-h-14 w-full min-w-0 items-center gap-2 px-4 py-2.5 text-start ' +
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
        })}
      </div>
    </Card>
  )
}
