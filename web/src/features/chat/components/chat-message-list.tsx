import { useEffect, useLayoutEffect, useRef } from 'react'
import { visibleReadMessage } from '../chat-visible-read'
import { quickChatRestoreTop } from '../mini-chat-state'
import {
  continuesChatMessage,
  withChatDayLabels,
} from '../chat-message-group-state'
import { MoreHorizontal, Pencil, Trash2, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import {
  Message,
  MessageContent,
  MessageHeader,
  MessageFooter,
} from '@/components/ui/message'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { ChatMessageText } from './chat-message-text'
import { chatInitials } from '../chat-presentation'
import type {
  ChatMessage,
  ChatThread,
  ChatTranslate,
} from '../chat-presentation'

export function ChatMessageList({
  thread,
  markdown,
  links,
  onEdit,
  onDelete,
  onRetry,
  onLoadOlder,
  onVisibleRead,
  initialScrollOffset,
  compact = false,
  selfInitials,
  t,
}: {
  thread: ChatThread
  markdown: boolean
  links: boolean
  onEdit?: (id: string) => void
  onDelete?: (id: string) => void
  onRetry?: (id: string) => void
  onLoadOlder?: () => void
  onVisibleRead?: (message: { id: string; sequence: number }) => void
  initialScrollOffset?: number
  compact?: boolean
  selfInitials?: string
  t: ChatTranslate
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const nearEnd = useRef(true)
  const previous = useRef<{
    first?: string
    height: number
    top: number
  } | null>(null)
  const messages = compact
    ? thread.messages
    : withChatDayLabels(thread.messages, t)
  const first = messages[0]?.id
  const last = thread.messages.at(-1)?.id
  const typing = thread.typing?.count
    ? thread.kind === 'direct'
      ? `${thread.title} ${t('is typing…', 'sedang mengetik…')}`
      : thread.typing.count === 1 &&
          thread.typing.names.length === 1 &&
          thread.typing.names[0]?.trim()
        ? `${thread.typing.names[0]} ${t('is typing…', 'sedang mengetik…')}`
        : `${thread.typing.count} ${t('people typing…', 'orang sedang mengetik…')}`
    : null
  useEffect(() => {
    const node = scroll.current
    if (!node) return
    const observer = new ResizeObserver(() => {
      if (nearEnd.current && node.clientHeight > 0)
        node.scrollTop = node.scrollHeight
    })
    observer.observe(node)
    if (content.current) observer.observe(content.current)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const node = scroll.current
    if (!node) return
    if (!previous.current && initialScrollOffset !== undefined) {
      nearEnd.current = initialScrollOffset < 64
      node.scrollTop = quickChatRestoreTop(
        node.scrollHeight,
        node.clientHeight,
        initialScrollOffset,
      )
    } else if (!previous.current || nearEnd.current) {
      node.scrollTop = node.scrollHeight
    } else if (previous.current.first && first !== previous.current.first) {
      // Preserve the visible position when older messages are prepended.
      node.scrollTop =
        previous.current.top + node.scrollHeight - previous.current.height
    }
    previous.current = { first, top: node.scrollTop, height: node.scrollHeight }
  }, [first, thread.messages.length, initialScrollOffset])
  const visibleRead = useRef(onVisibleRead)
  useLayoutEffect(() => {
    visibleRead.current = onVisibleRead
  }, [onVisibleRead])
  useEffect(() => {
    const node = scroll.current
    if (!node) return
    let frame = 0
    const report = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (
          document.visibilityState !== 'visible' ||
          !document.hasFocus() ||
          !node.isConnected ||
          node.clientHeight <= 0
        )
          return
        const bounds = node.getBoundingClientRect()
        const top = Math.max(0, bounds.top),
          bottom = Math.min(window.innerHeight, bounds.bottom)
        if (
          bottom <= top ||
          bounds.right <= 0 ||
          bounds.left >= window.innerWidth
        )
          return
        const candidates = Array.from(
          node.querySelectorAll<HTMLElement>('[data-chat-read-sequence]'),
          (row) => {
            const rect = row.getBoundingClientRect()
            return {
              id: row.dataset.chatReadId ?? '',
              sequence: Number(row.dataset.chatReadSequence),
              top: rect.top,
              bottom: rect.bottom,
              height: rect.height,
            }
          },
        )
        const highest = visibleReadMessage(true, { top, bottom }, candidates)
        if (highest) visibleRead.current?.(highest)
      })
    }
    const observer = new ResizeObserver(report)
    observer.observe(node)
    if (content.current) observer.observe(content.current)
    node.addEventListener('scroll', report, { passive: true })
    window.addEventListener('focus', report)
    document.addEventListener('visibilitychange', report)
    report()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      node.removeEventListener('scroll', report)
      window.removeEventListener('focus', report)
      document.removeEventListener('visibilitychange', report)
    }
  }, [thread.conversationId, thread.messages.length, first, last])
  return (
    <div
      ref={scroll}
      data-chat-message-history
      onScroll={(event) => {
        const node = event.currentTarget
        nearEnd.current =
          node.scrollHeight - node.scrollTop - node.clientHeight < 64
        previous.current = {
          first,
          top: node.scrollTop,
          height: node.scrollHeight,
        }
      }}
      role="region"
      aria-label={t('Message history', 'Riwayat pesan')}
      tabIndex={0}
      className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
    >
      <div ref={content} className="flex min-h-full min-w-0 flex-col">
        {thread.hasOlder && onLoadOlder && (
          <div className="flex justify-center pb-4">
            <Button
              type="button"
              size="sm"
              variant="text"
              className="min-h-11"
              disabled={thread.loadingOlder}
              onClick={onLoadOlder}
            >
              {thread.loadingOlder
                ? t('Loading…', 'Memuat…')
                : t('Load older messages', 'Muat pesan sebelumnya')}
            </Button>
          </div>
        )}
        <ol className={cn('mt-auto min-w-0', !messages.length && 'hidden')}>
          {messages.map((message, index) => (
            <li
              key={message.id}
              data-chat-read-sequence={
                message.state === 'sent' && !message.own
                  ? message.sequence
                  : undefined
              }
              data-chat-read-id={
                message.state === 'sent' && !message.own && message.sequence
                  ? message.id
                  : undefined
              }
              className={cn(
                'min-w-0',
                continuesChatMessage(
                  messages[index - 1],
                  message,
                  thread.unreadBeforeId,
                )
                  ? 'mt-1'
                  : 'mt-3 first:mt-0',
              )}
            >
              {message.dayLabel && (
                <div className="my-3 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  <span>{message.dayLabel}</span>
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              {thread.unreadBeforeId === message.id && (
                <div className="my-3 flex items-center gap-2 text-xs font-medium text-sidebar-primary">
                  <span className="h-px flex-1 bg-sidebar-primary/40" />
                  {t('Unread messages', 'Pesan belum dibaca')}
                  <span className="h-px flex-1 bg-sidebar-primary/40" />
                </div>
              )}
              <ChatMessageRow
                message={message}
                groupStart={
                  !continuesChatMessage(
                    messages[index - 1],
                    message,
                    thread.unreadBeforeId,
                  )
                }
                groupEnd={
                  !messages[index + 1] ||
                  !continuesChatMessage(
                    message,
                    messages[index + 1],
                    thread.unreadBeforeId,
                  )
                }
                markdown={markdown}
                links={links}
                compact={compact}
                multiParticipant={thread.kind !== 'direct'}
                selfInitials={selfInitials}
                onEdit={onEdit}
                onDelete={onDelete}
                onRetry={onRetry}
                t={t}
              />
            </li>
          ))}
        </ol>
        {!messages.length && (
          <p className="grid flex-1 min-h-36 place-content-center text-center text-sm text-muted-foreground">
            {t('No messages yet.', 'Belum ada pesan.')}
          </p>
        )}
        {typing && (
          <div
            role="status"
            className="mt-3 flex min-w-0 items-center gap-2 px-1 text-xs text-muted-foreground"
          >
            <span
              aria-hidden="true"
              className="flex shrink-0 items-center gap-1 motion-safe:animate-pulse motion-reduce:animate-none"
            >
              <span className="size-1.5 rounded-full bg-current" />
              <span className="size-1.5 rounded-full bg-current" />
              <span className="size-1.5 rounded-full bg-current" />
            </span>
            <span className="min-w-0 truncate">{typing}</span>
          </div>
        )}
      </div>
    </div>
  )
}

function ChatMessageRow({
  message,
  groupStart,
  groupEnd,
  compact,
  multiParticipant,
  selfInitials,
  markdown,
  links,
  onEdit,
  onDelete,
  onRetry,
  t,
}: {
  message: ChatMessage
  groupStart: boolean
  groupEnd: boolean
  compact: boolean
  multiParticipant: boolean
  selfInitials?: string
  markdown: boolean
  links: boolean
  onEdit?: (id: string) => void
  onDelete?: (id: string) => void
  onRetry?: (id: string) => void
  t: ChatTranslate
}) {
  const deleted = message.state === 'deleted'
  const sent = message.state === 'sent'
  const canEdit = sent && message.own && message.canEdit && !!onEdit
  const canDelete = sent && message.own && message.canDelete && !!onDelete
  return (
    <Message align={message.own ? 'end' : 'start'}>
      {!compact && (
        <span
          aria-hidden="true"
          className={cn(
            'mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-[var(--portal-highlight-surface)] text-[10px] font-semibold text-[var(--portal-highlight-fg)]',
            !groupStart && 'invisible',
          )}
        >
          {message.own
            ? selfInitials || chatInitials(message.author)
            : chatInitials(message.author)}
        </span>
      )}
      <MessageContent className="gap-1">
        {groupStart && (!compact || (multiParticipant && !message.own)) && (
          <MessageHeader className="max-w-full truncate px-0 text-xs">
            {message.author}
          </MessageHeader>
        )}
        <span className="sr-only">
          {message.author} · {message.timeLabel}
        </span>
        <div
          className={cn(
            'flex w-fit min-w-0 max-w-[96%] items-center gap-1 sm:max-w-[82%]',
            message.own ? 'self-end justify-end' : 'self-start',
          )}
        >
          {(canEdit || canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="text"
                  size="icon-sm"
                  className="size-11 shrink-0 transition-opacity motion-reduce:transition-none md:size-8 md:opacity-0 md:group-hover/message:opacity-100 md:group-focus-within/message:opacity-100 focus-visible:opacity-100"
                  aria-label={t('Message actions', 'Aksi pesan')}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                collisionPadding={12}
                className="w-max min-w-[min(13rem,calc(100vw-1.5rem))] max-w-[min(18rem,calc(100vw-1.5rem),var(--radix-dropdown-menu-content-available-width))]"
              >
                {canEdit && (
                  <DropdownMenuItem
                    className="min-h-11 gap-2 px-2.5 py-2 leading-snug sm:min-h-9"
                    onSelect={() => onEdit?.(message.id)}
                  >
                    <Pencil aria-hidden="true" />
                    {t('Edit message', 'Edit pesan')}
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem
                    variant="destructive"
                    className="min-h-11 gap-2 px-2.5 py-2 leading-snug sm:min-h-9"
                    onSelect={() => onDelete?.(message.id)}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('Delete for everyone', 'Hapus untuk semua')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Bubble
            align={message.own ? 'end' : 'start'}
            variant={
              deleted
                ? 'outline'
                : message.state === 'failed'
                  ? 'destructive'
                  : message.own
                    ? 'secondary'
                    : 'outline'
            }
            className={cn(
              'min-w-0 max-w-full',
              !deleted &&
                message.state !== 'failed' &&
                (message.own
                  ? '*:data-[slot=bubble-content]:bg-accent *:data-[slot=bubble-content]:text-accent-foreground'
                  : '*:data-[slot=bubble-content]:bg-card'),
            )}
          >
            <BubbleContent
              className={cn(
                compact ? 'px-2.5 py-2 text-xs leading-relaxed' : 'px-3 py-2',
                message.own ? 'rounded-br-sm' : 'rounded-bl-sm',
                deleted && 'text-muted-foreground italic',
                message.state === 'sending' && 'opacity-80',
              )}
            >
              {deleted ? (
                t('Message deleted', 'Pesan dihapus')
              ) : (
                <ChatMessageText
                  text={message.body}
                  markdown={markdown}
                  links={links}
                />
              )}
            </BubbleContent>
          </Bubble>
        </div>
        {(groupEnd ||
          (!deleted && message.edited) ||
          message.state === 'sending') && (
          <MessageFooter className="flex-wrap gap-1 px-0 text-[11px]">
            {groupEnd && <span>{message.timeLabel}</span>}
            {!deleted && message.edited && <span>{t('Edited', 'Diedit')}</span>}
            {message.state === 'sending' && (
              <span role="status" className="text-muted-foreground">
                {t('Sending…', 'Mengirim…')}
              </span>
            )}
          </MessageFooter>
        )}

        {message.state === 'failed' && message.own && (
          <MessageFooter className="flex-wrap gap-1.5 px-0 text-destructive">
            <span>
              {t(
                'Not sent. Draft preserved.',
                'Belum terkirim. Draf tetap tersedia.',
              )}
            </span>
            {onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 md:min-h-8"
                onClick={() => onRetry(message.id)}
              >
                <RefreshCw aria-hidden="true" />
                {t('Retry', 'Coba lagi')}
              </Button>
            )}
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  )
}
