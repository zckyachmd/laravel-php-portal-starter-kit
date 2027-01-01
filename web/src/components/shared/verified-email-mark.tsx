import { BadgeCheck } from 'lucide-react'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export function VerifiedEmailMark({
  label,
  focusable = true,
  profile = false,
}: {
  label: string
  focusable?: boolean
  profile?: boolean
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            aria-label={label}
            tabIndex={focusable ? 0 : undefined}
            className="inline-flex shrink-0 items-center justify-center rounded-sm text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <BadgeCheck
              aria-hidden="true"
              className={cn('size-3.5 shrink-0', profile && 'size-4')}
            />
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="center" sideOffset={6}>
          {label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
