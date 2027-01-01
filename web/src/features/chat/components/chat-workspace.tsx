import { chatInitials } from '../chat-presentation'
import { ChatPresenceDot } from './chat-presence'
import { presenceStatusLabel } from '@/features/realtime/presence-state'
import { useRef, useState, type ComponentProps, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bell,
  BellOff,
  Hash,
  Lock,
  MessageSquare,
  Users,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ChatWorkspaceLoadingAnatomy } from '@/components/shared/chat-loading-anatomy'
import { chatPaneClass } from '@/components/shared/chat-loading-geometry'
import { ChatConversationList } from './chat-conversation-list'
import { ChatComposer, type ChatComposerProps } from './chat-composer'
import { ChatMessageList } from './chat-message-list'
import type { ChatAccess, ChatTranslate } from '../chat-presentation'

export type ChatWorkspaceProps = {
  access: ChatAccess
  compact?: boolean
  selfInitials?: string
  compactFull?: boolean
  quickRoom?: boolean
  roomControls?: { label: string; actions: ReactNode }
  directoryActions?: ReactNode
  threadActions?: ReactNode
  composer?: Omit<ChatComposerProps, 't' | 'markdown'> & {
    authorityKey: string
    conversationId: string
  }
  markdown: boolean
  links: boolean
  onSelect: (id: string) => void
  selectedId?: string | null
  visibleThreadKey?: string
  onBack?: () => void
  backDisabled?: boolean
  initialScrollOffset?: number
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
  onVisibleRead?: (message: { id: string; sequence: number }) => void
  onToggleMute?: (id: string, muted: boolean) => void
  t: ChatTranslate
}

/** Presentational only: no routing, fetching, storage, or delivery. */
export function ChatWorkspace(props: ChatWorkspaceProps) {
  const { access, t } = props
  const withRoomHeader = (content: ReactNode) =>
    props.roomControls ? (
      <div className="flex h-full min-h-0 flex-col">
        <QuickRoomHeader {...props} />
        {content}
      </div>
    ) : (
      content
    )
  if (access.state === 'loading') {
    return withRoomHeader(
      <ChatWorkspaceLoadingAnatomy
        compact={props.compact}
        compactFull={props.compactFull}
        quickRoom={props.quickRoom}
        loadingThread={!!props.selectedId}
        label={t('Loading chat', 'Memuat chat')}
      />,
    )
  }
  if (access.state === 'error')
    return withRoomHeader(
      <Card
        data-chat-workspace
        className={cn(
          'place-content-center items-center gap-2 p-6 text-center',
          props.compact
            ? 'min-h-60 rounded-none border-0 shadow-none'
            : 'min-h-80',
        )}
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
      </Card>,
    )
  if (access.state === 'unavailable') {
    return withRoomHeader(
      <Card
        data-chat-workspace
        className={cn(
          'place-content-center items-center gap-2 p-6 text-center',
          props.compact
            ? 'min-h-60 rounded-none border-0 shadow-none'
            : 'min-h-80',
        )}
      >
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
      </Card>,
    )
  }
  return <AdmittedChat key={access.authorityKey} {...props} access={access} />
}

function QuickRoomHeader(props: ChatWorkspaceProps) {
  if (!props.roomControls) return null
  const { t } = props
  return (
    <header className="flex min-h-12 shrink-0 items-center gap-1 border-b bg-card px-2">
      {props.compactFull && (
        <Button
          variant="text"
          type="button"
          size="icon"
          className="size-11 shrink-0"
          disabled={props.backDisabled}
          aria-label={t('Back to conversations', 'Kembali ke percakapan')}
          onClick={props.onBack}
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
      )}
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
        {props.roomControls.label}
      </h2>
      {props.roomControls.actions}
    </header>
  )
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
    <div
      data-chat-workspace
      className={cn(
        '@container/chat min-w-0',
        props.quickRoom && props.compactFull && 'h-full',
      )}
    >
      <Card data-chat-pane className={chatPaneClass(props)}>
        <div
          className={cn(
            'min-h-0 min-w-0',
            !props.compact &&
              '@min-[700px]/chat:block @min-[700px]/chat:border-r',
            (showingThread || props.quickRoom) && 'hidden',
          )}
        >
          <ChatConversationList
            conversations={conversations}
            hideHeading={!!props.roomControls || !!props.compact}
            recent={!!props.compact}
            actions={props.directoryActions}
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
            showingThread || props.quickRoom
              ? 'flex'
              : cn('hidden', !props.compact && '@min-[700px]/chat:flex'),
          )}
          data-chat-visible-thread={
            showingThread && thread ? props.visibleThreadKey : undefined
          }
          aria-label={t('Conversation', 'Percakapan')}
        >
          {!thread && <QuickRoomHeader {...props} />}
          {thread ? (
            <>
              <header
                className={cn(
                  'flex min-h-14 shrink-0 items-center justify-between gap-1 border-b bg-card px-3 py-1.5',
                  props.quickRoom && 'min-h-14 px-2 py-1',
                )}
              >
                <div
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-2',
                    props.quickRoom && 'gap-1.5',
                  )}
                >
                  {(!props.quickRoom || props.compactFull) && (
                    <Button
                      type="button"
                      variant="text"
                      size="icon"
                      className={cn(
                        'size-11 shrink-0',
                        props.quickRoom && 'md:size-8',
                        !props.compact && '@min-[700px]/chat:hidden',
                      )}
                      aria-label={t(
                        'Back to conversations',
                        'Kembali ke percakapan',
                      )}
                      disabled={props.backDisabled}
                      onClick={(event) => {
                        if (!props.quickRoom) setPane('list')
                        props.onBack?.()
                        if (!props.quickRoom && event.detail === 0)
                          requestAnimationFrame(() =>
                            listHeading.current?.focus(),
                          )
                      }}
                    >
                      <ArrowLeft aria-hidden="true" />
                    </Button>
                  )}
                  {thread.kind === 'channel' && (
                    <Hash
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  {thread.kind === 'private_group' && (
                    <Users
                      className="size-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  {thread.kind === 'direct' && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'relative grid size-10 shrink-0 place-items-center rounded-full bg-[var(--portal-highlight-surface)] text-xs font-semibold text-[var(--portal-highlight-fg)]',
                        props.quickRoom && 'size-8',
                      )}
                    >
                      {chatInitials(thread.title)}
                      {thread.presence && (
                        <ChatPresenceDot
                          state={thread.presence}
                          className="absolute right-0 bottom-0 size-3 border-2 border-card"
                        />
                      )}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center">
                      <h2
                        ref={threadHeading}
                        tabIndex={-1}
                        className="min-w-0 truncate text-sm font-semibold outline-none"
                      >
                        {thread.title}
                      </h2>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {thread.presence
                        ? presenceStatusLabel({ state: thread.presence }, t)
                        : thread.description}
                      {!props.quickRoom && !thread.presence && access.scopeLabel
                        ? ` · ${access.scopeLabel}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {typeof thread.muted === 'boolean' && props.onToggleMute && (
                    <Button
                      type="button"
                      variant="text"
                      size="icon"
                      className={cn(
                        'size-11 shrink-0 md:size-9',
                        props.quickRoom && 'md:size-8',
                      )}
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
                        props.onToggleMute?.(
                          thread.conversationId,
                          !thread.muted,
                        )
                      }
                    >
                      {thread.muted ? (
                        <BellOff aria-hidden="true" />
                      ) : (
                        <Bell aria-hidden="true" />
                      )}
                    </Button>
                  )}
                  {props.threadActions}
                  {props.roomControls?.actions}
                </div>
              </header>
              <ChatMessageList
                key={`history:${thread.conversationId}`}
                thread={thread}
                markdown={markdown}
                links={links}
                onEdit={props.onEdit}
                onDelete={props.onDelete}
                onRetry={props.onRetry}
                onLoadOlder={props.onLoadOlder}
                onVisibleRead={props.onVisibleRead}
                initialScrollOffset={props.initialScrollOffset}
                compact={!!props.quickRoom}
                selfInitials={props.selfInitials}
                t={t}
              />
              {thread.canSend &&
              composer?.conversationId === thread.conversationId &&
              composer.authorityKey === access.authorityKey ? (
                <ChatComposer
                  key={`composer:${thread.conversationId}`}
                  {...composer}
                  markdown={markdown}
                  compact={!!props.quickRoom}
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
              {!props.roomControls && (
                <Button
                  type="button"
                  variant="text"
                  size="sm"
                  className={cn(
                    'min-h-11 self-start',
                    !props.compact && '@min-[700px]/chat:hidden',
                  )}
                  disabled={props.backDisabled}
                  onClick={() => {
                    if (!props.quickRoom) setPane('list')
                    props.onBack?.()
                  }}
                >
                  <ArrowLeft aria-hidden="true" />
                  {t('Back', 'Kembali')}
                </Button>
              )}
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
