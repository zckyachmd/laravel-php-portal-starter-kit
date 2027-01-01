import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { chatPaneClass, type ChatPaneGeometry } from './chat-loading-geometry'

export function ChatWorkspaceLoadingAnatomy({
  compact,
  compactFull,
  quickRoom,
  loadingThread = false,
  label,
}: ChatPaneGeometry & {
  loadingThread?: boolean
  label: string
}) {
  const showThread = quickRoom || loadingThread
  return (
    <div
      data-chat-workspace
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn(
        '@container/chat min-w-0',
        quickRoom && compactFull && 'h-full',
      )}
    >
      <Card
        aria-hidden="true"
        data-chat-pane
        className={chatPaneClass({ compact, compactFull, quickRoom })}
      >
        <div
          className={cn(
            'min-h-0 min-w-0',
            !compact && '@min-[700px]/chat:block @min-[700px]/chat:border-r',
            showThread && 'hidden',
          )}
        >
          <div className="space-y-2 border-b p-3">
            {!compact && <Skeleton className="h-5 w-24 max-w-full" />}
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="space-y-3 p-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex min-h-14 min-w-0 items-center gap-2">
                <Skeleton className="size-9 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div
          className={cn(
            'min-h-0 min-w-0 flex-col bg-background',
            showThread
              ? 'flex'
              : cn('hidden', !compact && '@min-[700px]/chat:flex'),
          )}
        >
          {showThread ? (
            <>
              {!quickRoom && (
                <div className="flex min-h-14 shrink-0 items-center gap-2 border-b px-3">
                  <Skeleton className="size-9 shrink-0 rounded-full" />
                  <Skeleton className="h-5 w-1/3 max-w-full" />
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-4 overflow-hidden p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton
                    key={i}
                    className={cn('h-12 w-3/5', i === 1 && 'ml-auto')}
                  />
                ))}
              </div>
              <div className="shrink-0 border-t p-3">
                <Skeleton className="h-11 w-full" />
              </div>
            </>
          ) : (
            <div className="grid flex-1 content-center justify-items-center gap-3 p-6">
              <Skeleton className="size-11 rounded-xl" />
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
