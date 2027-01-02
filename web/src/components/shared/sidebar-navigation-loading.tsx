import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Anonymous structural rows: no route names, role hints or interaction. */
export function SidebarNavigationLoading({
  compact = false,
  label,
}: {
  compact?: boolean
  label?: string
}) {
  return (
    <div
      role={label ? 'status' : undefined}
      aria-label={label}
      data-sidebar-navigation-pending
      className={cn('flex flex-col', compact ? 'gap-[3px]' : 'gap-[17px]')}
    >
      {[0, 1].map((group) => (
        <div key={group} aria-hidden="true" className="portal-nav-group">
          {!compact && (
            <div className="px-2.5 py-1.5">
              <Skeleton className="h-3 w-16" />
            </div>
          )}
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className={cn(
                'flex min-h-10 items-center gap-2.5 px-2.5 max-[1023px]:min-h-11',
                compact && 'justify-center px-0',
              )}
            >
              <Skeleton className="size-[17px] shrink-0 rounded-sm" />
              {!compact && (
                <Skeleton
                  className={cn('h-3 max-w-full', row === 1 ? 'w-24' : 'w-20')}
                />
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
