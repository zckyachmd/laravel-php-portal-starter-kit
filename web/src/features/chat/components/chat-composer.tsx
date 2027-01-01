import { useId, useRef, useState, type FormEvent } from 'react'
import {
  Bold,
  Code,
  CodeXml,
  Quote,
  Strikethrough,
  Ellipsis,
  Italic,
  LoaderCircle,
  Plus,
  Smile,
  Send,
  Type,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { chatTextIssue, chatTextSize, replaceChatSelection } from '../chat-text'
import { chatEnterAction } from '../chat-composer-key-state'
import type { ChatTranslate } from '../chat-presentation'

const emojis = [
  ['🙂', 'Smile', 'Senyum'],
  ['😀', 'Grin', 'Ceria'],
  ['👍', 'Thumbs up', 'Jempol'],
  ['👏', 'Clap', 'Tepuk tangan'],
  ['🎉', 'Celebrate', 'Perayaan'],
  ['✅', 'Check mark', 'Centang'],
  ['❤️', 'Heart', 'Hati'],
  ['🤔', 'Thinking', 'Berpikir'],
  ['👀', 'Eyes', 'Mata'],
  ['🙏', 'Thanks', 'Terima kasih'],
  ['😂', 'Laugh', 'Tertawa'],
  ['🚀', 'Rocket', 'Roket'],
] as const

export type ChatComposerProps = {
  value: string
  limit: number
  markdown: boolean
  compact?: boolean
  busy?: boolean
  editing?: boolean
  retry?: boolean
  onChange: (value: string) => void
  onSubmit: () => void
  onBlur?: () => void
  onCancelEdit?: () => void
  t: ChatTranslate
}

export function ChatComposer({
  value,
  limit,
  markdown,
  compact = false,
  busy,
  editing,
  retry,
  onChange,
  onSubmit,
  onBlur,
  onCancelEdit,
  t,
}: ChatComposerProps) {
  const limitId = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const selection = useRef({ start: value.length, end: value.length })
  const restore = useRef<{ start: number; end: number } | null>(null)
  const [picker, setPicker] = useState<'format' | 'emoji' | null>(null)
  const size = chatTextSize(value)
  const issue = chatTextIssue(value, limit)
  const canSubmit = !busy && (retry || issue === null)
  const locked = !!editing && (busy || retry)
  const tooLong = issue === 'length'
  const invalid = tooLong || issue === 'unsupported'
  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (canSubmit) {
      setPicker(null)
      onSubmit()
    }
  }
  function insert(prefix: string, suffix = '', placeholder = '') {
    if (locked) return
    const next = replaceChatSelection(
      value,
      selection.current.start,
      selection.current.end,
      prefix,
      suffix,
      placeholder,
    )
    onChange(next.text)
    restore.current = { start: next.selectionStart, end: next.selectionEnd }
    setPicker(null)
  }
  function restoreSelection() {
    const next = restore.current
    if (!next) return
    restore.current = null
    requestAnimationFrame(() => {
      if (!textarea.current || locked) return
      textarea.current.focus()
      textarea.current.setSelectionRange(next.start, next.end)
      selection.current = next
    })
  }

  function restoreAfterPicker(event: Event) {
    if (!restore.current) return
    event.preventDefault()
    restoreSelection()
  }
  function insertEmoji(emoji: string) {
    if (locked) return
    const text =
      value.slice(0, selection.current.start) +
      emoji +
      value.slice(selection.current.end)
    onChange(text)
    const pos = selection.current.start + emoji.length
    restore.current = { start: pos, end: pos }
    setPicker(null)
  }
  const formats = [
    ['**', '**', t('Bold', 'Tebal')],
    ['*', '*', t('Italic', 'Miring')],
    ['~~', '~~', t('Strikethrough', 'Coret')],
    ['`', '`', t('Inline code', 'Kode inline')],
    ['\n```\n', '\n```\n', t('Code block', 'Blok kode')],
    ['\n> ', '', t('Quote', 'Kutipan')],
  ] as const
  const formatIcons = [Bold, Italic, Strikethrough, Code, CodeXml, Quote]
  const emojiGrid = (
    <div className="grid grid-cols-4 gap-0.5">
      {emojis.map(([emoji, en, id]) => (
        <Button
          key={emoji}
          type="button"
          variant="ghost"
          className="h-11 min-w-0 w-full text-xl"
          aria-label={t(en, id)}
          onClick={() => insertEmoji(emoji)}
        >
          {emoji}
        </Button>
      ))}
    </div>
  )
  return (
    <form
      onSubmit={submit}
      className={cn(
        'shrink-0 min-w-0 space-y-1.5 border-t bg-card p-2',
        !compact && 'sm:p-3',
      )}
    >
      {editing && (
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-md border bg-accent px-3 py-1">
          <p className="min-w-0 text-xs font-medium">
            {t('Editing message', 'Mengedit pesan')}
          </p>
          {onCancelEdit && (
            <Button
              type="button"
              variant="text"
              size="sm"
              className="min-h-11 md:min-h-8"
              disabled={locked}
              onClick={onCancelEdit}
            >
              {t('Cancel', 'Batal')}
            </Button>
          )}
        </div>
      )}
      <div
        data-chat-composer-layout={compact ? 'compact' : 'full'}
        className={cn(
          'flex min-w-0 flex-wrap items-end gap-2',
          compact
            ? ''
            : 'rounded-xl border border-input bg-card p-2 focus-within:border-ring',
        )}
      >
        <Textarea
          ref={textarea}
          value={value}
          rows={1}
          enterKeyHint="send"
          aria-label={t(
            editing ? 'Edit message' : 'Message',
            editing ? 'Edit pesan' : 'Pesan',
          )}
          aria-invalid={invalid}
          aria-describedby={invalid ? limitId : undefined}
          placeholder={t('Write a message…', 'Tulis pesan…')}
          className={cn(
            'max-h-32 min-h-11 min-w-28 flex-1 basis-28 resize-none px-2 py-2.5 shadow-none',
            compact
              ? 'border border-input bg-card'
              : 'w-full basis-full border-0 bg-transparent focus-visible:ring-0 dark:bg-transparent',
          )}
          readOnly={locked}
          onBlur={onBlur}
          onChange={(event) => {
            onChange(event.target.value)
            selection.current = {
              start: event.target.selectionStart,
              end: event.target.selectionEnd,
            }
          }}
          onSelect={(event) => {
            selection.current = {
              start: event.currentTarget.selectionStart,
              end: event.currentTarget.selectionEnd,
            }
          }}
          onKeyDown={(event) => {
            if (event.defaultPrevented) return
            const action = chatEnterAction(
              {
                key: event.key,
                shiftKey: event.shiftKey,
                altKey: event.altKey,
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                repeat: event.repeat,
                isComposing: event.nativeEvent.isComposing,
                keyCode: event.nativeEvent.keyCode,
              },
              canSubmit,
              !!retry,
            )
            if (action !== 'native') event.preventDefault()
            if (action === 'send') submit()
          }}
        />
        <div
          className={cn(
            'flex shrink-0 items-center gap-1',
            !compact && 'w-full justify-between',
          )}
        >
          <div className="flex items-center gap-0.5">
            {!compact && markdown && (
              <div className="hidden items-center gap-0.5 @min-[700px]/chat:flex">
                {[
                  [Bold, formats[0]],
                  [Italic, formats[1]],
                  [Code, formats[3]],
                ].map(([Icon, format]) => {
                  const ActionIcon = Icon as typeof Bold
                  const [before, after, label] =
                    format as (typeof formats)[number]
                  return (
                    <Button
                      key={before}
                      variant="text"
                      size="icon-sm"
                      className="size-9 shrink-0"
                      type="button"
                      aria-label={label}
                      disabled={locked}
                      onClick={() => {
                        insert(before, after, t('text', 'teks'))
                        restoreSelection()
                      }}
                    >
                      <ActionIcon aria-hidden />
                    </Button>
                  )
                })}
              </div>
            )}
            {(markdown || compact) && (
              <Popover
                open={picker === 'format'}
                onOpenChange={(open) => setPicker(open ? 'format' : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="text"
                    size="icon"
                    type="button"
                    className="size-11 shrink-0 aria-expanded:bg-muted"
                    disabled={locked}
                    aria-label={
                      compact
                        ? t('Message options', 'Opsi pesan')
                        : t('Text formatting', 'Format teks')
                    }
                  >
                    {compact ? (
                      <Plus aria-hidden />
                    ) : (
                      <>
                        <Type
                          aria-hidden
                          className="@min-[700px]/chat:hidden"
                        />
                        <Ellipsis
                          aria-hidden
                          className="hidden @min-[700px]/chat:block"
                        />
                      </>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  side="top"
                  sideOffset={8}
                  collisionPadding={12}
                  aria-label={
                    compact
                      ? t('Message options', 'Opsi pesan')
                      : t('Text formatting', 'Format teks')
                  }
                  className={cn(
                    'max-h-[var(--radix-popover-content-available-height)] gap-1 overflow-y-auto overscroll-contain p-1.5 motion-reduce:animate-none',
                    compact
                      ? 'w-[min(17rem,calc(100vw-1.5rem))]'
                      : 'w-[min(13rem,calc(100vw-1.5rem))]',
                  )}
                  onCloseAutoFocus={restoreAfterPicker}
                >
                  {markdown && (
                    <div className="space-y-1">
                      {compact && (
                        <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">
                          {t('Formatting', 'Format teks')}
                        </p>
                      )}
                      <div
                        className={cn('grid gap-0.5', compact && 'grid-cols-2')}
                      >
                        {formats.map(([before, after, label], index) => {
                          const Icon = formatIcons[index]
                          return (
                            <Button
                              key={before}
                              variant="ghost"
                              type="button"
                              className="h-11 min-w-0 justify-start gap-2 px-2 text-xs whitespace-normal sm:h-9"
                              onClick={() =>
                                insert(before, after, t('text', 'teks'))
                              }
                            >
                              <Icon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
                              <span className="min-w-0 text-left">{label}</span>
                            </Button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {compact && (
                    <div
                      className={cn(
                        'space-y-1',
                        markdown && 'mt-1 border-t pt-1',
                      )}
                    >
                      <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">
                        {t('Emoji', 'Emoji')}
                      </p>
                      {emojiGrid}
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            )}
            {!compact && (
              <Popover
                open={picker === 'emoji'}
                onOpenChange={(open) => setPicker(open ? 'emoji' : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="text"
                    size="icon"
                    type="button"
                    className="size-11 shrink-0 aria-expanded:bg-muted"
                    disabled={locked}
                    aria-label={t('Add emoji', 'Tambah emoji')}
                  >
                    <Smile aria-hidden />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  side="top"
                  sideOffset={8}
                  collisionPadding={12}
                  aria-label={t('Emoji', 'Emoji')}
                  className="w-[min(13rem,calc(100vw-1.5rem))] max-h-[var(--radix-popover-content-available-height)] gap-1 overflow-y-auto overscroll-contain p-1.5 motion-reduce:animate-none"
                  onCloseAutoFocus={restoreAfterPicker}
                >
                  {emojiGrid}
                </PopoverContent>
              </Popover>
            )}
          </div>
          <div className="flex shrink-0 items-center">
            <Button
              type="submit"
              size="sm"
              className={cn(
                'min-h-11 min-w-11 gap-1.5 px-3',
                compact && !retry && !editing && 'size-11 px-0',
              )}
              aria-busy={busy}
              aria-label={
                busy
                  ? t('Sending message', 'Mengirim pesan')
                  : retry
                    ? t('Retry', 'Coba lagi')
                    : editing
                      ? t('Save edit', 'Simpan edit')
                      : t('Send', 'Kirim')
              }
              disabled={!canSubmit}
            >
              {busy ? (
                <LoaderCircle
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : null}
              {compact && !retry && !editing ? (
                !busy && <Send className="size-4" aria-hidden="true" />
              ) : (
                <span>
                  {retry
                    ? t('Retry', 'Coba lagi')
                    : editing
                      ? t('Save edit', 'Simpan edit')
                      : t('Send', 'Kirim')}
                </span>
              )}
            </Button>
          </div>
        </div>
      </div>
      <p
        className={
          size.characters >= limit * 0.8 || invalid
            ? 'text-right text-xs text-muted-foreground tabular-nums'
            : 'sr-only'
        }
      >
        {size.characters}/{limit}
      </p>
      {retry && (
        <p role="status" className="text-xs text-muted-foreground">
          {t(
            'Delivery not confirmed. Retry the previous message; your next draft is kept.',
            'Pengiriman belum dikonfirmasi. Coba lagi pesan sebelumnya; draf berikutnya tetap tersimpan.',
          )}
        </p>
      )}
      {invalid && (
        <p id={limitId} role="status" className="text-xs text-destructive">
          {tooLong
            ? t(
                'Message exceeds the allowed length.',
                'Pesan melebihi batas panjang.',
              )
            : t(
                'Use text or supported formatting. HTML and embedded media are not allowed.',
                'Gunakan teks atau format yang didukung. HTML dan media tidak diizinkan.',
              )}
        </p>
      )}
    </form>
  )
}
