import { useRef, useState, type ComponentProps } from 'react'
import {
  ArrowLeft,
  Bell,
  BellOff,
  Hash,
  Lock,
  MessageSquare,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ChatConversationList } from './chat-conversation-list'
import { ChatComposer, type ChatComposerProps } from './chat-composer'
import { ChatMessageList } from './chat-message-list'
import type { ChatAccess, ChatTranslate } from '../chat-presentation'

export type ChatWorkspaceProps = {
  access: ChatAccess
  composer?: Omit<ChatComposerProps, 't' | 'markdown'> & {
    authorityKey: string
    conversationId: string
  }
  markdown: boolean
  links: boolean
  onSelect: (id: string) => void
  selectedId?: string | null
  onBack?: () => void
  directoryControls?: ComponentProps<typeof ChatConversationList>['controls']
  onStart?: () => void
  onEdit?: (id: string) => void
  /** Caller owns confirmation and fresh authorization. */
  onDelete?: (id: string) => void
  onRetry?: (id: string) => void
  onRetryConnection?: () => void
  threadError?: boolean
  onRetryThread?: () => void
  onLoadOlder?: () => void
  onToggleMute?: (id: string, muted: boolean) => void
  t: ChatTranslate
}

/** Presentational only: no routing, fetching, storage, or delivery. */
export function ChatWorkspace(props: ChatWorkspaceProps) {
  const { access, t } = props
  if (access.state === 'loading') {
    return (
      <Card
        role="status"
        aria-busy="true"
        aria-label={t('Loading chat', 'Memuat chat')}
        className="min-h-96 gap-0 py-0"
      >
        <div
          aria-hidden="true"
          className="grid min-w-0 gap-4 p-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]"
        >
          <div className="space-y-3 md:border-r md:pr-4">
            <Skeleton className="h-11 w-full" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-2">
                <Skeleton className="size-9 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
              </div>
            ))}
          </div>
          <div className="hidden min-w-0 space-y-4 md:block">
            <Skeleton className="h-6 w-1/3" />
            {[0, 1, 2].map((i) => (
              <Skeleton
                key={i}
                className={cn('h-12 w-3/5', i === 1 && 'ml-auto')}
              />
            ))}
          </div>
        </div>
      </Card>
    )
  }
  if (access.state === 'error')
    return (
      <Card
        className="min-h-80 place-content-center items-center gap-2 p-6 text-center"
        role="alert"
      >
        <MessageSquare
          className="size-7 text-muted-foreground"
          aria-hidden="true"
        />
        <h2 className="text-base font-semibold">
          {t('Could not load chat', 'Gagal memuat chat')}
        </h2>
        <p className="max-w-64 text-sm text-muted-foreground">
          {t('Please try again.', 'Silakan coba lagi.')}
        </p>
        {props.onRetryConnection && (
          <Button variant="outline" onClick={props.onRetryConnection}>
            {t('Retry', 'Coba lagi')}
          </Button>
        )}
      </Card>
    )
  if (access.state === 'unavailable') {
    return (
      <Card className="min-h-80 place-content-center items-center gap-2 p-6 text-center">
        <Lock className="size-7 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-base font-semibold">
          {t('Chat unavailable', 'Chat tidak tersedia')}
        </h2>
        <p className="max-w-64 text-sm text-muted-foreground">
          {t(
            'You no longer have access to this workspace or chat is unavailable.',
            'Anda tidak memiliki akses ke ruang kerja ini atau chat tidak tersedia.',
          )}
        </p>
      </Card>
    )
  }
  return <AdmittedChat key={access.authorityKey} {...props} access={access} />
}

function AdmittedChat(
  props: ChatWorkspaceProps & {
    access: Extract<ChatAccess, { state: 'ready' }>
  },
) {
  const { access, t, composer, markdown, links } = props
  const [pane, setPane] = useState<'list' | 'thread'>('list')
  const [localRequested, setRequested] = useState<string | null>(null)
  const requested =
    props.selectedId === undefined ? localRequested : props.selectedId
  const listHeading = useRef<HTMLHeadingElement>(null)
  const threadHeading = useRef<HTMLHeadingElement>(null)
  const conversations =
    access.workspace === 'team'
      ? access.conversations
      : access.conversations.filter((row) => row.kind === 'direct')
  // Do not project a stale thread not present in the authorized conversation list.
  const thread =
    access.thread &&
    (!requested || access.thread.conversationId === requested) &&
    conversations.some(
      (row) =>
        row.id === access.thread?.conversationId &&
        row.kind === access.thread?.kind,
    )
      ? access.thread
      : undefined
  const pendingThread =
    !!requested && !thread && conversations.some((row) => row.id === requested)
  const showingThread =
    (props.selectedId !== undefined ? !!requested : pane === 'thread') &&
    (!!thread || pendingThread)
  function select(id: string, keyboard: boolean) {
    setRequested(id)
    props.onSelect(id)
    setPane('thread')
    if (keyboard) requestAnimationFrame(() => threadHeading.current?.focus())
  }
  return (
    <div className="@container/chat min-w-0">
      <Card className="grid h-[min(72dvh,52rem)] min-h-[min(22rem,72dvh)] min-w-0 grid-cols-1 gap-0 overflow-hidden py-0 @min-[700px]/chat:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div
          className={cn(
            'min-h-0 min-w-0 @min-[700px]/chat:block @min-[700px]/chat:border-r',
            showingThread && 'hidden',
          )}
        >
          <ChatConversationList
            conversations={conversations}
            scopeLabel={
              access.workspace === 'team' ? access.scopeLabel : undefined
            }
            selectedId={requested ?? thread?.conversationId}
            onSelect={select}
            onStart={access.canStart ? props.onStart : undefined}
            controls={props.directoryControls}
            headingRef={listHeading}
            t={t}
          />
        </div>
        <section
          className={cn(
            'min-h-0 min-w-0 flex-col bg-background',
            showingThread ? 'flex' : 'hidden @min-[700px]/chat:flex',
          )}
          aria-label={t('Conversation', 'Percakapan')}
        >
          {thread ? (
            <>
              <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="text"
                    size="icon"
                    className="size-11 shrink-0 @min-[700px]/chat:hidden"
                    aria-label={t(
                      'Back to conversations',
                      'Kembali ke percakapan',
                    )}
                    onClick={(event) => {
                      setPane('list')
                      props.onBack?.()
                      if (event.detail === 0)
                        requestAnimationFrame(() =>
                          listHeading.current?.focus(),
                        )
                    }}
                  >
                    <ArrowLeft aria-hidden="true" />
                  </Button>
                  {thread.kind === 'channel' && (
                    <Hash
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <h2
                      ref={threadHeading}
                      tabIndex={-1}
                      className="min-w-0 truncate text-sm font-semibold outline-none"
                    >
                      {thread.title}
                    </h2>
                    <p className="truncate text-xs text-muted-foreground">
                      {thread.description}
                    </p>
                  </div>
                </div>
                {typeof thread.muted === 'boolean' && props.onToggleMute && (
                  <Button
                    type="button"
                    variant="text"
                    size="icon"
                    className="size-11 shrink-0 md:size-9"
                    aria-pressed={thread.muted}
                    aria-label={
                      thread.muted
                        ? t(
                            'Unmute conversation',
                            'Aktifkan notifikasi percakapan',
                          )
                        : t('Mute conversation', 'Bisukan percakapan')
                    }
                    onClick={() =>
                      props.onToggleMute?.(thread.conversationId, !thread.muted)
                    }
                  >
                    {thread.muted ? (
                      <BellOff aria-hidden="true" />
                    ) : (
                      <Bell aria-hidden="true" />
                    )}
                  </Button>
                )}
              </header>
              <ChatMessageList
                key={thread.conversationId}
                thread={thread}
                markdown={markdown}
                links={links}
                onEdit={props.onEdit}
                onDelete={props.onDelete}
                onRetry={props.onRetry}
                onLoadOlder={props.onLoadOlder}
                t={t}
              />
              {thread.canSend &&
              composer?.conversationId === thread.conversationId &&
              composer.authorityKey === access.authorityKey ? (
                <ChatComposer
                  key={thread.conversationId}
                  {...composer}
                  markdown={markdown}
                  t={t}
                />
              ) : (
                <p className="shrink-0 border-t bg-card p-3 text-center text-xs text-muted-foreground">
                  {t(
                    'You cannot send messages in this conversation.',
                    'Anda tidak dapat mengirim pesan dalam percakapan ini.',
                  )}
                </p>
              )}
            </>
          ) : pendingThread ? (
            <div
              className="flex min-h-0 flex-1 flex-col gap-4 p-3"
              role={props.threadError ? 'alert' : 'status'}
              aria-busy={!props.threadError}
              aria-label={
                props.threadError
                  ? t('Could not load conversation', 'Gagal memuat percakapan')
                  : t('Loading conversation', 'Memuat percakapan')
              }
            >
              <Button
                type="button"
                variant="text"
                size="sm"
                className="min-h-11 self-start @min-[700px]/chat:hidden"
                onClick={() => {
                  setPane('list')
                  props.onBack?.()
                }}
              >
                <ArrowLeft aria-hidden="true" />
                {t('Back', 'Kembali')}
              </Button>
              {props.threadError ? (
                <div className="grid flex-1 place-content-center justify-items-center gap-3 text-center">
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'Could not load this conversation.',
                      'Gagal memuat percakapan ini.',
                    )}
                  </p>
                  {props.onRetryThread && (
                    <Button variant="outline" onClick={props.onRetryThread}>
                      {t('Retry', 'Coba lagi')}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <Skeleton className="h-6 w-1/3" />
                  <Skeleton className="h-12 w-3/5" />
                  <Skeleton className="ml-auto h-12 w-3/5" />
                </>
              )}
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 place-content-center justify-items-center gap-2 p-4 text-center text-muted-foreground">
              <MessageSquare aria-hidden="true" className="size-7" />
              <h2 className="font-semibold text-foreground">
                {t('Select a conversation', 'Pilih percakapan')}
              </h2>
            </div>
          )}
        </section>
      </Card>
    </div>
  )
}
