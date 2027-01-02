import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { PageHeaderLoading } from './page-header'

export function DashboardMetricSkeleton({
  count,
  columns = 3,
  label,
}: {
  count: number
  columns?: 2 | 3
  label: string
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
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

export function DashboardOverviewLoading({
  count,
  label,
}: {
  count: number
  label: string
}) {
  if (!count)
    return <span role="status" aria-label={label} className="sr-only" />
  return (
    <section className="min-w-0 space-y-2.5">
      <Skeleton aria-hidden className="h-5 w-36 sm:h-6" />
      <DashboardMetricSkeleton count={count} label={label} />
    </section>
  )
}

export function DashboardEntryLoading({
  count = 0,
  label,
}: {
  count?: number
  label: string
}) {
  return (
    <div
      className="w-full min-w-0 space-y-4"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <PageHeaderLoading actions divider={false} actionLayout="inline" />
      {count > 0 && <DashboardOverviewLoading count={count} label={label} />}
    </div>
  )
}
