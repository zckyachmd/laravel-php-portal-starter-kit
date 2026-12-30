import { useEffect, useLayoutEffect, useRef } from 'react'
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
  t,
}: {
  thread: ChatThread
  markdown: boolean
  links: boolean
  onEdit?: (id: string) => void
  onDelete?: (id: string) => void
  onRetry?: (id: string) => void
  onLoadOlder?: () => void
  t: ChatTranslate
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const nearEnd = useRef(true)
  const previous = useRef<{
    first?: string
    height: number
    top: number
  } | null>(null)
  const first = thread.messages[0]?.id
  useEffect(() => {
    const node = scroll.current
    if (!node) return
    const observer = new ResizeObserver(() => {
      if (nearEnd.current && node.clientHeight > 0)
        node.scrollTop = node.scrollHeight
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const node = scroll.current
    if (!node) return
    if (!previous.current || nearEnd.current) {
      node.scrollTop = node.scrollHeight
    } else if (previous.current.first && first !== previous.current.first) {
      // Preserve the visible position when older messages are prepended.
      node.scrollTop =
        previous.current.top + node.scrollHeight - previous.current.height
    }
    previous.current = { first, top: node.scrollTop, height: node.scrollHeight }
  }, [first, thread.messages.length])
  return (
    <div
      ref={scroll}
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
      <ol className="space-y-3 min-w-0">
        {thread.messages.map((message) => (
          <li key={message.id} className="min-w-0">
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
              markdown={markdown}
              links={links}
              onEdit={onEdit}
              onDelete={onDelete}
              onRetry={onRetry}
              t={t}
            />
          </li>
        ))}
      </ol>
      {!thread.messages.length && (
        <p className="grid min-h-36 place-content-center text-center text-sm text-muted-foreground">
          {t('No messages yet.', 'Belum ada pesan.')}
        </p>
      )}
    </div>
  )
}

function ChatMessageRow({
  message,
  markdown,
  links,
  onEdit,
  onDelete,
  onRetry,
  t,
}: {
  message: ChatMessage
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
      <MessageContent className="gap-1">
        <MessageHeader className="flex-wrap gap-x-1.5 gap-y-0 px-0">
          <span className="font-semibold text-foreground wrap-anywhere">
            {message.author}
          </span>
          <span>{message.timeLabel}</span>
          {!deleted && message.edited && <span>· {t('Edited', 'Diedit')}</span>}
          {message.state === 'sending' && (
            <span>· {t('Sending…', 'Mengirim…')}</span>
          )}
          {(canEdit || canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="text"
                  size="icon-sm"
                  className="size-11 md:size-7"
                  aria-label={t('Message actions', 'Aksi pesan')}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canEdit && (
                  <DropdownMenuItem onSelect={() => onEdit?.(message.id)}>
                    <Pencil aria-hidden="true" />
                    {t('Edit message', 'Edit pesan')}
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onDelete?.(message.id)}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('Delete for everyone', 'Hapus untuk semua')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </MessageHeader>
        <Bubble
          align={message.own ? 'end' : 'start'}
          variant={
            deleted
              ? 'outline'
              : message.state === 'failed'
                ? 'destructive'
                : message.own
                  ? 'tinted'
                  : 'muted'
          }
          className="max-w-[92%] sm:max-w-[80%]"
        >
          <BubbleContent
            className={cn(
              'px-3 py-2',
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
