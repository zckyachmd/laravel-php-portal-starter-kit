import type { ReactNode } from 'react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Card, CardContent, CardSectionHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'

export function DashboardSectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold sm:text-base">{children}</h2>
}
export function DashboardCardHeader({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <CardSectionHeader className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-card-section px-3 py-2.5 sm:px-4">
      <div className="flex min-w-0 flex-1 basis-36 items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sidebar-primary">
          <Icon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h2 className="break-words text-sm leading-snug font-semibold sm:text-base">
            {title}
          </h2>
          <p className="break-words text-xs leading-snug text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
      {action && <div className="ml-auto shrink-0">{action}</div>}
    </CardSectionHeader>
  )
}
export function DashboardCardHeaderSkeleton() {
  return (
    <CardSectionHeader
      aria-hidden
      className="flex min-h-16 items-start gap-2.5 bg-card-section px-3 py-2.5 sm:px-4"
    >
      <Skeleton className="size-8 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-32 max-w-full" />
        <Skeleton className="h-3 w-40 max-w-full" />
      </div>
    </CardSectionHeader>
  )
}
export function DashboardMetric({
  label,
  value,
  detail,
  icon: Icon,
  online = false,
  wideMobile = false,
  linked = false,
}: {
  label: string
  value: number | null
  detail: ReactNode
  icon: LucideIcon
  online?: boolean
  wideMobile?: boolean
  linked?: boolean
}) {
  const { language } = useAuthLanguage()
  return (
    <Card className="h-full min-w-0 gap-0 py-0">
      <CardContent
        className={cn(
          'grid h-full min-h-28 content-between gap-2 p-3 sm:p-4',
          wideMobile &&
            'max-sm:min-h-20 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center',
        )}
      >
        <div
          className={cn(
            'flex min-w-0 items-start justify-between gap-2 text-xs text-muted-foreground',
            wideMobile &&
              'max-sm:col-start-1 max-sm:row-start-1 max-sm:justify-start',
          )}
        >
          <span className="min-w-0 break-words">{label}</span>
          <Icon
            aria-hidden
            className={cn(
              'size-4 shrink-0',
              online && value !== null
                ? 'text-[var(--portal-status-success)]'
                : 'text-sidebar-primary',
            )}
          />
        </div>
        <div
          className={cn(
            'text-2xl leading-none font-semibold tracking-tight tabular-nums sm:text-[28px]',
            online && value !== null && 'text-[var(--portal-status-success)]',
            wideMobile &&
              'max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1',
          )}
        >
          {value === null
            ? '—'
            : new Intl.NumberFormat(
                language === 'id' ? 'id-ID' : 'en-GB',
              ).format(value)}
        </div>
        <div
          className={cn(
            'flex min-w-0 items-center gap-1.5 text-xs leading-snug text-muted-foreground',
            wideMobile && 'max-sm:col-start-1 max-sm:row-start-2',
          )}
        >
          <span className="min-w-0 flex-1">{detail}</span>
          {linked && (
            <ChevronRight aria-hidden className="ml-auto size-3.5 shrink-0" />
          )}
        </div>
      </CardContent>
    </Card>
  )
}
export function OnlineDetail({
  value,
  scoped = false,
}: {
  value: number | null
  scoped?: boolean
}) {
  const { t } = useAuthLanguage()
  return value === null ? (
    t('Presence unavailable', 'Kehadiran tidak tersedia')
  ) : (
    <>
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full bg-[var(--portal-status-success)]"
      />
      <span>
        {scoped
          ? t('Portal · excludes idle', 'Portal · tanpa idle')
          : t('Focused now · excludes idle', 'Aktif sekarang · tanpa idle')}
      </span>
    </>
  )
}
export function DashboardMetricSkeleton({
  count,
  columns = 3,
}: {
  count: number
  columns?: 2 | 3
}) {
  const { t } = useAuthLanguage()
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t('Loading dashboard counts', 'Memuat ringkasan dasbor')}
      className={cn(
        'grid grid-cols-2 gap-3',
        columns === 3 && 'lg:grid-cols-3',
      )}
    >
      {Array.from({ length: count }, (_, i) => {
        const wide = count % 2 === 1 && i === count - 1
        const wideMobile = wide && count > 1
        return (
          <Card
            key={i}
            aria-hidden
            className={cn(
              'h-full min-w-0 gap-0 py-0',
              wide && 'col-span-2 lg:col-span-1',
            )}
          >
            <CardContent
              className={cn(
                'grid h-full min-h-28 content-between gap-2 p-3 sm:p-4',
                wideMobile &&
                  'max-sm:min-h-20 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center',
              )}
            >
              <div
                className={cn(
                  'flex min-w-0 items-start justify-between gap-2',
                  wideMobile &&
                    'max-sm:col-start-1 max-sm:row-start-1 max-sm:justify-start',
                )}
              >
                <Skeleton className="h-3 w-24 max-w-full" />
                <Skeleton className="size-4 shrink-0 rounded-sm" />
              </div>
              <Skeleton
                className={cn(
                  'h-6 w-12 sm:h-7',
                  wideMobile &&
                    'max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1',
                )}
              />
              <Skeleton
                className={cn(
                  'h-3 w-20 max-w-full',
                  wideMobile && 'max-sm:col-start-1 max-sm:row-start-2',
                )}
              />
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
export function DashboardRetry({
  onRetry,
  message,
}: {
  onRetry: () => void
  message?: string
}) {
  const { t } = useAuthLanguage()
  return (
    <div
      role="status"
      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3"
    >
      <p className="min-w-0 text-sm text-muted-foreground">
        {message ??
          t(
            'This section could not be loaded.',
            'Bagian ini belum dapat dimuat.',
          )}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t('Retry', 'Coba lagi')}
      </Button>
    </div>
  )
}
