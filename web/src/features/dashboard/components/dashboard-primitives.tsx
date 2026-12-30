import type { ReactNode } from 'react'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'

export function DashboardSectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold sm:text-base">{children}</h2>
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
      {Array.from({ length: count }, (_, i) => (
        <Card
          key={i}
          aria-hidden
          className={cn(
            'min-w-0 gap-0 py-0',
            count % 2 === 1 && i === count - 1 && 'col-span-2 lg:col-span-1',
          )}
        >
          <CardContent className="grid min-h-28 gap-2 p-3">
            <Skeleton className="h-3 w-24 max-w-full" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-20 max-w-full" />
          </CardContent>
        </Card>
      ))}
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
