import { cn } from '@/lib/utils'
import { presenceStatusLabel } from '@/features/realtime/presence-state'
import type { ChatPresence } from '../chat-presence-state'
import type { ChatTranslate } from '../chat-presentation'

export function ChatPresenceDot({
  state,
  className,
}: {
  state: ChatPresence
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full',
        state === 'online'
          ? 'bg-emerald-500'
          : state === 'idle'
            ? 'bg-amber-500'
            : 'bg-slate-400',
        className,
      )}
    />
  )
}
export function ChatPresenceLabel({
  state,
  t,
}: {
  state: ChatPresence
  t: ChatTranslate
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <ChatPresenceDot state={state} />
      <span className="truncate">{presenceStatusLabel({ state }, t)}</span>
    </span>
  )
}
