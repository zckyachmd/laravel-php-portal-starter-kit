import { ChatPresenceDot } from './chat-presence'
import { presenceStatusLabel } from '@/features/realtime/presence-state'
import { useId, useState, type RefObject, type ReactNode } from 'react'
import { Hash, MessageSquare, Plus, Search, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { ChatConversation, ChatTranslate } from '../chat-presentation'

export function ChatConversationList({
  conversations,
  hideHeading = false,
  recent = false,
  actions,
  selectedId,
  onSelect,
  onStart,
  headingRef,
  controls,
  t,
}: {
  conversations: readonly ChatConversation[]
  hideHeading?: boolean
  recent?: boolean
  actions?: ReactNode
  selectedId?: string
  onSelect: (id: string, keyboard: boolean) => void
  onStart?: () => void
  headingRef?: RefObject<HTMLHeadingElement | null>
  controls?: {
    search: string
    onSearch: (value: string) => void
    page: number
    hasMore: boolean
    busy?: boolean
    onPage: (page: number) => void
  }
  t: ChatTranslate
}) {
  const [search, setSearch] = useState('')
  const inputId = useId()
  const query = (controls?.search ?? search).trim().toLocaleLowerCase()
  // Deliberately search authorized conversation labels only, not message bodies.
  const visible = controls
    ? conversations
    : conversations.filter((row) =>
        row.title.toLocaleLowerCase().includes(query),
      )
  const groups: {
    kind: ChatConversation['kind'] | 'recent'
    rows: readonly ChatConversation[]
  }[] = recent
    ? [{ kind: 'recent', rows: visible }]
    : (['channel', 'direct', 'private_group'] as const).map((kind) => ({
        kind,
        rows: visible.filter((row) => row.kind === kind),
      }))
  return (
    <section
      className="flex h-full min-h-0 min-w-0 flex-col bg-card"
      aria-label={t('Conversations', 'Percakapan')}
    >
      <header className="shrink-0 space-y-2 border-b p-3">
        {!hideHeading && (
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="min-w-0 text-base font-semibold outline-none"
            >
              {t('Conversations', 'Percakapan')}
            </h2>
            {onStart && (
              <Button
                variant="outline"
                size="sm"
                type="button"
                className="min-h-11 md:min-h-9"
                onClick={onStart}
              >
                <Plus aria-hidden="true" />
                {t('New chat', 'Chat baru')}
              </Button>
            )}
          </div>
        )}
        <div className="flex min-w-0 items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={inputId} className="sr-only">
              {t('Search conversations', 'Cari percakapan')}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={inputId}
              type="search"
              value={controls?.search ?? search}
              disabled={controls?.busy}
              onChange={(event) =>
                controls
                  ? controls.onSearch(event.target.value)
                  : setSearch(event.target.value)
              }
              className="min-h-11 pl-9"
              placeholder={t('Search conversations…', 'Cari percakapan…')}
            />
          </div>
          {hideHeading && onStart && (
            <Button
              variant="default"
              type="button"
              size="sm"
              className="size-11 shrink-0 px-0"
              title={t('New chat', 'Chat baru')}
              aria-label={t('New chat', 'Chat baru')}
              onClick={onStart}
            >
              <Plus aria-hidden="true" />
            </Button>
          )}
          {actions}
        </div>
        {controls && (controls.page > 1 || controls.hasMore) && (
          <div className="flex justify-between gap-2">
            <Button
              size="sm"
              variant="text"
              disabled={controls.page <= 1 || controls.busy}
              onClick={() => controls.onPage(controls.page - 1)}
            >
              {t('Previous', 'Sebelumnya')}
            </Button>
            <Button
              size="sm"
              variant="text"
              disabled={!controls.hasMore || controls.busy}
              onClick={() => controls.onPage(controls.page + 1)}
            >
              {t('Next', 'Berikutnya')}
            </Button>
          </div>
        )}
      </header>
      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain',
          recent ? 'p-2' : 'space-y-4 p-2 sm:p-3',
        )}
      >
        {groups.map(({ kind, rows }) => {
          if (!rows.length) return null
          return (
            <div key={kind} className="min-w-0">
              {kind !== 'recent' && (
                <h3 className="flex min-w-0 items-center justify-between gap-2 px-2 pb-2 text-xs font-medium text-muted-foreground wrap-anywhere">
                  {kind === 'channel'
                    ? t('Channels', 'Channel')
                    : kind === 'private_group'
                      ? t('Private groups', 'Grup privat')
                      : t('Direct messages', 'Pesan langsung')}
                  {(!controls ||
                    (!controls.hasMore && controls.page === 1)) && (
                    <span
                      className="text-[10px] tabular-nums"
                      aria-label={`${rows.length} ${t('conversations shown', 'percakapan ditampilkan')}`}
                    >
                      {rows.length}
                    </span>
                  )}
                </h3>
              )}
              <ul className="space-y-1">
                {rows.map((row) => (
                  <li key={row.id} className="min-w-0">
                    <button
                      type="button"
                      aria-current={selectedId === row.id ? 'true' : undefined}
                      onClick={(event) => onSelect(row.id, event.detail === 0)}
                      className={cn(
                        'flex min-h-14 w-full min-w-0 items-center gap-2 rounded-lg border border-transparent p-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                        selectedId === row.id &&
                          'border-border bg-accent text-accent-foreground',
                      )}
                    >
                      <span
                        className={cn(
                          'relative grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground',
                          row.kind !== 'direct' &&
                            'rounded-md border bg-background',
                        )}
                      >
                        {row.kind === 'channel' ? (
                          <Hash aria-hidden="true" className="size-4" />
                        ) : row.kind === 'private_group' ? (
                          <Users aria-hidden="true" className="size-4" />
                        ) : (
                          <span aria-hidden="true">
                            {row.initials?.slice(0, 3) || '—'}
                          </span>
                        )}
                        {row.kind === 'direct' && row.presence && (
                          <ChatPresenceDot
                            state={row.presence}
                            className="absolute right-0 bottom-0 size-3 border-2 border-card"
                          />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="flex min-w-0 items-center justify-between gap-1.5">
                          <span
                            className={cn(
                              'min-w-0 truncate text-sm',
                              row.unread > 0 ? 'font-semibold' : 'font-medium',
                            )}
                          >
                            {row.title}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {row.timeLabel}
                          </span>
                        </span>
                        <span className="flex min-w-0 items-center justify-between gap-2">
                          <span
                            className={cn(
                              'min-w-0 truncate text-xs',
                              row.unread > 0
                                ? 'font-medium text-foreground'
                                : 'text-muted-foreground',
                            )}
                          >
                            {row.preview ||
                              (row.presence
                                ? presenceStatusLabel(
                                    { state: row.presence },
                                    t,
                                  )
                                : row.kind === 'direct'
                                  ? t('Direct message', 'Pesan langsung')
                                  : row.kind === 'channel'
                                    ? t('Team channel', 'Channel tim')
                                    : t('Private group', 'Grup privat'))}
                          </span>
                          {row.unread > 0 && (
                            <span
                              aria-label={
                                t('Unread messages', 'Pesan belum dibaca') +
                                ': ' +
                                row.unread
                              }
                              className="grid min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1 text-[10px] leading-5 font-semibold text-primary-foreground"
                            >
                              {row.unread > 99 ? '99+' : row.unread}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        {!visible.length && (
          <div className="grid min-h-36 place-content-center justify-items-center gap-2 px-4 text-center text-muted-foreground">
            <MessageSquare className="size-6" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              {query
                ? t('No matching conversations', 'Percakapan tidak ditemukan')
                : t('No conversations yet', 'Belum ada percakapan')}
            </p>
            <p className="text-xs">
              {query
                ? t('Try another name.', 'Coba nama lain.')
                : t(
                    'New conversations will appear here.',
                    'Percakapan baru akan muncul di sini.',
                  )}
            </p>
            {query && (
              <Button
                type="button"
                size="sm"
                variant="text"
                className="min-h-11"
                onClick={() =>
                  controls ? controls.onSearch('') : setSearch('')
                }
              >
                {t('Clear search', 'Hapus pencarian')}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
