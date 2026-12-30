import { useId, useRef, useState, type FormEvent } from 'react'
import { Smile, Type } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { chatTextIssue, chatTextSize, replaceChatSelection } from '../chat-text'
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
  busy?: boolean
  editing?: boolean
  onChange: (value: string) => void
  onSubmit: () => void
  onCancelEdit?: () => void
  t: ChatTranslate
}

export function ChatComposer({
  value,
  limit,
  markdown,
  busy,
  editing,
  onChange,
  onSubmit,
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
  const canSubmit = !busy && issue === null
  const tooLong = issue === 'length'
  const invalid = tooLong || issue === 'unsupported'
  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (canSubmit) onSubmit()
  }
  function insert(prefix: string, suffix = '', placeholder = '') {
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
  function restoreAfterPicker(event: Event) {
    const next = restore.current
    if (!next) return
    event.preventDefault()
    restore.current = null
    requestAnimationFrame(() => {
      if (!textarea.current || busy) return
      textarea.current.focus()
      textarea.current.setSelectionRange(next.start, next.end)
      selection.current = next
    })
  }

  return (
    <form
      onSubmit={submit}
      className="shrink-0 min-w-0 space-y-2 border-t bg-card p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]"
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
              disabled={busy}
              onClick={onCancelEdit}
            >
              {t('Cancel', 'Batal')}
            </Button>
          )}
        </div>
      )}
      <div className="min-w-0 rounded-lg border bg-muted/25 p-2 focus-within:border-ring">
        <Textarea
          ref={textarea}
          value={value}
          rows={2}
          aria-label={t(
            editing ? 'Edit message' : 'Message',
            editing ? 'Edit pesan' : 'Pesan',
          )}
          aria-invalid={invalid}
          aria-describedby={invalid ? limitId : undefined}
          placeholder={t('Write a message…', 'Tulis pesan…')}
          className="max-h-40 min-h-16 resize-none border-0 bg-transparent px-2 py-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
          disabled={busy}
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
            if (
              (event.ctrlKey || event.metaKey) &&
              event.key === 'Enter' &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              submit()
            }
          }}
        />
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {markdown && (
              <Popover
                open={picker === 'format'}
                onOpenChange={(open) => setPicker(open ? 'format' : null)}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="text"
                    size="icon"
                    type="button"
                    className="size-11 md:size-9"
                    disabled={busy}
                    aria-label={t('Text formatting', 'Format teks')}
                  >
                    <Type aria-hidden="true" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  side="top"
                  className="w-40 p-1"
                  onCloseAutoFocus={restoreAfterPicker}
                >
                  {[
                    ['**', '**', t('Bold', 'Tebal')],
                    ['*', '*', t('Italic', 'Miring')],
                    ['~~', '~~', t('Strikethrough', 'Coret')],
                    ['`', '`', t('Inline code', 'Kode inline')],
                    ['\n```\n', '\n```\n', t('Code block', 'Blok kode')],
                    ['\n> ', '', t('Quote', 'Kutipan')],
                  ].map(([before, after, label]) => (
                    <Button
                      key={before}
                      type="button"
                      variant="text"
                      className="min-h-11 w-full justify-start"
                      onClick={() => insert(before, after, t('text', 'teks'))}
                    >
                      {label}
                    </Button>
                  ))}
                </PopoverContent>
              </Popover>
            )}
            <Popover
              open={picker === 'emoji'}
              onOpenChange={(open) => setPicker(open ? 'emoji' : null)}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="text"
                  size="icon"
                  type="button"
                  className="size-11 md:size-9"
                  disabled={busy}
                  aria-label={t('Add emoji', 'Tambah emoji')}
                >
                  <Smile aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                side="top"
                className="grid w-fit max-w-[calc(100vw-2rem)] grid-cols-4 gap-1 p-2"
                onCloseAutoFocus={restoreAfterPicker}
              >
                {emojis.map(([emoji, en, id]) => (
                  <Button
                    key={emoji}
                    type="button"
                    variant="text"
                    className="size-11 text-xl"
                    aria-label={t(en, id)}
                    onClick={() => {
                      // Emoji replaces selection rather than wrapping it.
                      const text =
                        value.slice(0, selection.current.start) +
                        emoji +
                        value.slice(selection.current.end)
                      onChange(text)
                      const pos = selection.current.start + emoji.length
                      restore.current = { start: pos, end: pos }
                      setPicker(null)
                    }}
                  >
                    {emoji}
                  </Button>
                ))}
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={
                tooLong
                  ? 'text-xs text-destructive tabular-nums'
                  : 'text-xs text-muted-foreground tabular-nums'
              }
            >
              {size.characters}/{limit}
            </span>
            <Button
              type="submit"
              size="sm"
              className="min-h-11 md:min-h-9"
              aria-busy={busy}
              disabled={!canSubmit}
            >
              {busy
                ? t('Working…', 'Memproses…')
                : editing
                  ? t('Save edit', 'Simpan edit')
                  : t('Send', 'Kirim')}
            </Button>
          </div>
        </div>
      </div>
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
