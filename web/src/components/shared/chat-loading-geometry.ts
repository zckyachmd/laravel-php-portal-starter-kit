import { cn } from '@/lib/utils'

export type ChatPaneGeometry = {
  compact?: boolean
  compactFull?: boolean
  quickRoom?: boolean
}

/** Use one frame geometry for both pending and admitted chat. */
export function chatPaneClass({
  compact,
  compactFull,
  quickRoom,
}: ChatPaneGeometry) {
  return cn(
    'grid min-w-0 grid-cols-1 gap-0 overflow-hidden py-0',
    !compact && '@min-[700px]/chat:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]',
    compact
      ? cn(
          'min-h-0 rounded-none border-0 shadow-none',
          compactFull
            ? quickRoom
              ? 'h-full'
              : 'h-[calc(100dvh-8rem)]'
            : quickRoom
              ? 'h-[min(54dvh,28rem)]'
              : 'max-h-[min(54dvh,28rem)] grid-rows-[minmax(0,1fr)]',
        )
      : 'h-[min(72dvh,52rem)] min-h-[min(22rem,72dvh)]',
  )
}
