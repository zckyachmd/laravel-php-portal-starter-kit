import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export type DataCellSkeletonShape =
  | 'text'
  | 'title'
  | 'context'
  | 'person'
  | 'mark'
  | 'badge'
  | 'count'
  | 'date'
  | 'action'

/** A decorative footprint for the actual column, never an actionable element. */
export function DataCellSkeleton({
  shape = 'text',
  mobile = false,
}: {
  shape?: DataCellSkeletonShape
  mobile?: boolean
}) {
  if (
    shape === 'person' ||
    shape === 'mark' ||
    shape === 'title' ||
    shape === 'context'
  )
    return (
      <div
        data-skeleton-kind={shape}
        className="flex min-w-0 items-center gap-2"
      >
        {(shape === 'person' || shape === 'mark') && (
          <Skeleton
            className={cn(
              'size-9 shrink-0',
              shape === 'person' ? 'rounded-full' : 'rounded-lg',
            )}
          />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton
            className={cn('h-4 max-w-full', mobile ? 'w-36' : 'w-28')}
          />
          <Skeleton className="h-3 w-24 max-w-full" />
          {shape === 'context' && <Skeleton className="h-3 w-32 max-w-full" />}
        </div>
      </div>
    )
  return (
    <Skeleton
      data-skeleton-kind={shape}
      className={cn(
        'max-w-full',
        shape === 'badge'
          ? 'h-5 w-20 rounded-full'
          : shape === 'count'
            ? 'h-4 w-8'
            : shape === 'date'
              ? 'h-3.5 w-32'
              : shape === 'action'
                ? 'size-9 shrink-0'
                : 'h-4 w-20',
      )}
    />
  )
}
