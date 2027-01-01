import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useAuthLanguage } from '@/features/auth'
import type { MailState } from './mail-delivery-client'
import { mailStateLabel } from './mail-delivery-format'

export function MailStatus({ state }: { state: MailState }) {
  const { t } = useAuthLanguage()
  return (
    <Badge
      variant="outline"
      className={cn(
        'whitespace-nowrap font-normal',
        state === 'accepted' &&
          'border-emerald-600/30 text-emerald-700 dark:text-emerald-300',
        state === 'failed' && 'border-destructive/35 text-destructive',
        state === 'uncertain' &&
          'border-amber-500/35 text-amber-700 dark:text-amber-300',
        (state === 'queued' || state === 'skipped') && 'text-muted-foreground',
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {mailStateLabel(state, t)}
    </Badge>
  )
}
