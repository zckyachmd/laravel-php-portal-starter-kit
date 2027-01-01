import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

type PageHeaderProps = {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  back?: ReactNode
  leading?: ReactNode
  meta?: ReactNode
  summary?: ReactNode
  divider?: boolean
  actionLayout?: 'full' | 'compact' | 'inline'
  focusableTitle?: boolean
}

export function PageHeader({
  title,
  description,
  actions,
  back,
  leading,
  meta,
  summary,
  divider = true,
  actionLayout = 'full',
  focusableTitle = false,
}: PageHeaderProps) {
  return (
    <header
      data-page-header
      className={cn('min-w-0 space-y-3', divider && 'border-b pb-4')}
    >
      {back && (
        <div data-page-header-back className="min-w-0">
          {back}
        </div>
      )}
      <div
        className={cn(
          'flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5',
          actionLayout === 'inline' &&
            'flex-row items-start justify-between gap-2 sm:gap-5',
        )}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {leading && <div className="shrink-0">{leading}</div>}
          <div className="min-w-0 flex-1">
            <h1
              data-page-header-title
              tabIndex={focusableTitle ? -1 : undefined}
              className="break-words text-2xl leading-8 font-semibold tracking-tight sm:text-3xl sm:leading-9"
            >
              {title}
            </h1>
            {description && (
              <p
                data-page-header-description
                className="mt-1.5 break-words text-sm leading-5 text-muted-foreground"
              >
                {description}
              </p>
            )}
            {meta && (
              <div
                aria-live="polite"
                className="mt-2 flex min-h-5 min-w-0 flex-wrap items-center text-xs text-muted-foreground sm:text-sm"
              >
                {meta}
              </div>
            )}
          </div>
        </div>
        {actions && (
          <div
            data-page-header-actions
            className={cn(
              'flex min-h-11 min-w-0 max-w-full flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end [&>button]:min-h-11',
              actionLayout === 'full'
                ? 'w-full sm:w-auto [&>button:only-child:not([aria-label])]:max-sm:w-full'
                : 'justify-end',
              actionLayout === 'inline' && 'shrink-0 max-w-[46%]',
            )}
          >
            {actions}
          </div>
        )}
      </div>
      {summary && (
        <div data-page-header-summary aria-live="polite">
          {summary}
        </div>
      )}
    </header>
  )
}

export function PageHeaderLoading({
  actions = false,
  back = false,
  summary = false,
  meta = false,
  leading = false,
  divider = true,
  actionLayout = 'full',
}: {
  actions?: boolean
  back?: boolean
  summary?: boolean
  meta?: boolean
  leading?: boolean
  divider?: boolean
  actionLayout?: 'full' | 'compact' | 'inline'
}) {
  return (
    <div aria-hidden="true">
      <PageHeader
        divider={divider}
        leading={
          leading && <Skeleton className="size-14 sm:size-16 rounded-xl" />
        }
        title={
          <span
            data-slot="skeleton"
            className="block h-8 w-40 max-w-full animate-pulse rounded-md bg-muted-foreground/18 motion-reduce:animate-none sm:h-9"
          />
        }
        description={
          <span
            data-slot="skeleton"
            className="block h-5 w-64 max-w-full animate-pulse rounded-md bg-muted-foreground/18 motion-reduce:animate-none"
          />
        }
        back={back && <Skeleton className="h-11 w-28" />}
        actions={
          actions &&
          (actionLayout === 'inline' ? (
            <div className="flex min-w-0 flex-col items-end gap-1">
              <Skeleton className="h-6 w-16 sm:w-20" />
              <Skeleton className="h-3 w-24 max-w-full" />
            </div>
          ) : (
            <Skeleton
              className={cn(
                'h-11 w-36',
                actionLayout === 'full' && 'max-sm:w-full',
              )}
            />
          ))
        }
        actionLayout={actionLayout}
        meta={meta && <Skeleton className="h-5 w-40 max-w-full" />}
        summary={summary && <Skeleton className="h-20 w-full rounded-xl" />}
      />
    </div>
  )
}
