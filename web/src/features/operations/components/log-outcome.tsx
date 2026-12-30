import { Badge } from '@/components/ui/badge'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'
import type { LogRow } from '../api/operations-client'
import { outcomeLabel } from '../operations-format'
import { outcomeTone } from './log-outcome-tone'

export function LogOutcome({ outcome }: { outcome: LogRow['outcome'] }) {
  const { t } = useAuthLanguage()
  if (!outcome) return <span className="text-muted-foreground">—</span>
  const tone = outcomeTone(outcome)
  return (
    <Badge
      variant="outline"
      className={cn('shrink-0 gap-1 whitespace-normal', tone.badge)}
    >
      <span
        aria-hidden
        className={cn('size-1.5 shrink-0 rounded-full', tone.dot)}
      />
      {outcomeLabel(outcome, t)}
    </Badge>
  )
}
