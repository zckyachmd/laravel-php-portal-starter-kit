import type { ComponentProps } from 'react'
import { cn } from 'cn'

function Timeline({ className, ...props }: ComponentProps<'ol'>) {
  return (
    <ol data-slot="timeline" className={cn('min-w-0', className)} {...props} />
  )
}

function TimelineItem({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      data-slot="timeline-item"
      className={cn(
        'relative grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] gap-3 pb-4 last:pb-0',
        className,
      )}
      {...props}
    />
  )
}

function TimelineIndicator({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="timeline-indicator"
      className={cn(
        'relative z-10 grid size-7 place-items-center rounded-full border bg-card text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

function TimelineConnector() {
  return (
    <span
      aria-hidden
      data-slot="timeline-connector"
      className="absolute left-3.5 top-7 bottom-0 w-px bg-border"
    />
  )
}

function TimelineContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="timeline-content"
      className={cn('min-w-0 space-y-1 pt-0.5', className)}
      {...props}
    />
  )
}

export {
  Timeline,
  TimelineItem,
  TimelineIndicator,
  TimelineConnector,
  TimelineContent,
}
