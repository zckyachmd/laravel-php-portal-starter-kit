import { useId, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

type CollapsibleCardProps = {
  title: ReactNode
  description?: ReactNode
  leading?: ReactNode
  trailing?: ReactNode
  children: ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  triggerLabel?: string
  className?: string
  headerClassName?: string
  triggerClassName?: string
  contentClassName?: string
  /** Use inside an already-bordered stack or card. */
  unframed?: boolean
  compact?: boolean
}

export function CollapsibleCard({
  title,
  description,
  leading,
  trailing,
  children,
  open,
  defaultOpen,
  onOpenChange,
  triggerLabel,
  className,
  headerClassName,
  triggerClassName,
  contentClassName,
  unframed = false,
  compact = false,
}: CollapsibleCardProps) {
  const descriptionId = useId()
  return (
    <Collapsible
      data-slot="collapsible-card"
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      className={cn(
        'group/collapsible-card min-w-0',
        !unframed && 'overflow-hidden rounded-lg border',
        className,
      )}
    >
      <div className={cn('flex min-w-0 items-stretch gap-1', headerClassName)}>
        {leading}
        <CollapsibleTrigger
          type="button"
          aria-label={triggerLabel}
          aria-describedby={description ? descriptionId : undefined}
          className={cn(
            'flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md bg-transparent px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
            compact && 'sm:min-h-9 sm:py-1',
            triggerClassName,
          )}
        >
          <span className="min-w-0 flex-1">
            <span className="block break-words font-semibold">{title}</span>
            {description && (
              <span
                id={descriptionId}
                className="block text-xs text-muted-foreground"
              >
                {description}
              </span>
            )}
          </span>
          {trailing}
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 transition-transform group-data-[state=open]/collapsible-card:rotate-90 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className={contentClassName}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
