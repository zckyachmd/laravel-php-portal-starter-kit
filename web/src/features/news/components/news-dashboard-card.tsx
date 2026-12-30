import { ChevronRight, Megaphone, Pin } from 'lucide-react'
import { Card, CardSectionHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import {
  dashboardNewsItems,
  type NewsContext,
  type NewsReaderItem,
  type NewsView,
} from '../news-state'
export function NewsDashboardCard({
  view,
  context,
  now,
  formatDate,
  onOpen,
  onViewAll,
}: {
  view: NewsView<readonly NewsReaderItem[]>
  context: NewsContext
  now: number
  formatDate: (value: string) => string
  onOpen: (id: string) => void
  onViewAll: () => void
}) {
  const { t } = useAuthLanguage()
  const items = dashboardNewsItems(view, context, now)
  if (!items.length) return null
  return (
    <Card className="min-w-0 gap-0 py-0" data-news-dashboard-card>
      <CardSectionHeader className="flex min-w-0 items-center justify-between gap-2 bg-card py-1.5 sm:py-1.5">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Megaphone aria-hidden className="size-4 shrink-0" />
          {t('Announcements', 'Pengumuman')}
        </h2>
        <Button
          variant="text"
          size="sm"
          className="min-h-11 shrink-0 gap-1 px-1 text-xs"
          onClick={onViewAll}
        >
          {t('View all', 'Lihat semua')}
          <ChevronRight aria-hidden className="size-3.5" />
        </Button>
      </CardSectionHeader>
      <div className="divide-y">
        {items.map((item) => {
          const content = (
            <>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="break-words text-sm font-medium">{item.title}</p>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {item.pinned && (
                    <span className="flex items-center gap-1 text-foreground">
                      <Pin aria-hidden className="size-3" />
                      {t('Pinned', 'Disematkan')}
                    </span>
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
            (item.pinned
              ? 'border-l-2 border-primary bg-primary/5'
              : 'border-l-2 border-transparent')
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
