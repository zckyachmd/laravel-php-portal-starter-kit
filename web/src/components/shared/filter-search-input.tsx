import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
export type SearchField<Key extends string> = {
  key: Key
  label: string
  value?: string
  choices?: readonly { key: string; label: string }[]
  input?: {
    label: string
    placeholder: string
    maxLength: number
    validate: (value: string) => boolean
  }
  disabled?: boolean
  note?: string
}

function labelValue<Key extends string>(item: SearchField<Key>, value: string) {
  return item.choices?.find((choice) => choice.key === value)?.label ?? value
}

export function AppliedSearchFilters<Key extends string>({
  fields,
  onConditionChange,
  t,
}: {
  fields: readonly SearchField<Key>[]
  onConditionChange: (key: Key, value: string | undefined) => void
  t: (en: string, id: string) => string
}) {
  const active = fields.filter((field) => !!field.value)
  if (!active.length) return null
  return (
    <div
      role="group"
      aria-label={t('Applied search filters', 'Filter pencarian aktif')}
      className="flex min-w-0 basis-full flex-wrap items-center gap-1.5"
      data-filter-search-applied
    >
      {active.map((item) => {
        const value = item.value!
        const label = labelValue(item, value)
        return (
          <div
            key={item.key}
            data-filter-condition={item.key}
            className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-border bg-muted/40 pl-2 text-xs"
          >
            <span
              className="min-w-0 truncate"
              title={item.label + ': ' + label}
            >
              <span className="text-muted-foreground">{item.label}: </span>
              <span className="font-medium">{label}</span>
            </span>
            <Button
              type="button"
              variant="text"
              size="icon"
              className="size-11 shrink-0 rounded-md md:size-7"
              aria-label={
                t('Remove filter', 'Hapus filter') +
                ': ' +
                item.label +
                ' ' +
                label
              }
              onClick={() => onConditionChange(item.key, undefined)}
            >
              <X aria-hidden className="size-3.5" />
            </Button>
          </div>
        )
      })}
    </div>
  )
}

export function FilterSearchInput<Key extends string>({
  fields,
  search,
  placeholder,
  canClear,
  onClear,
  onTextChange,
  onConditionChange,
  onClearConditions,
  t,
}: {
  fields: readonly SearchField<Key>[]
  search: string
  placeholder: string
  canClear: boolean
  onClear: () => void
  onTextChange: (search: string) => void
  onConditionChange: (key: Key, value: string | undefined) => void
  onClearConditions: () => void
  t: (en: string, id: string) => string
}) {
  const hintId = useId()
  const popupId = useId()
  const input = useRef<HTMLInputElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [fieldKey, setField] = useState<Key | null>(null)
  const [valueSearch, setValueSearch] = useState('')
  const [draftValue, setDraftValue] = useState('')
  const focusMenu = useRef(false)
  const restoreInput = useRef(false)
  const active = fields.filter((field) => !!field.value)
  const field = fields.find((item) => item.key === fieldKey)
  const selectedChoices = (field?.choices ?? []).filter((choice) =>
    (choice.label + ' ' + choice.key)
      .toLocaleLowerCase()
      .includes(valueSearch.trim().toLocaleLowerCase()),
  )

  function resetPicker() {
    setField(null)
    setValueSearch('')
    setDraftValue('')
  }

  function changeOpen(next: boolean) {
    resetPicker()
    setOpen(next)
  }

  function firstMenuItem() {
    panel.current
      ?.querySelector<HTMLElement>('[data-filter-search-item]:not(:disabled)')
      ?.focus({ preventScroll: true })
  }

  function focusMenuAfterRender() {
    requestAnimationFrame(firstMenuItem)
  }

  function openFromInput() {
    focusMenu.current = true
    restoreInput.current = true
    if (open) {
      firstMenuItem()
      return
    }
    changeOpen(true)
  }

  function menuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLButtonElement &&
      event.target.matches('[data-filter-search-item]:not(:disabled)')
    ) {
      event.preventDefault()
      event.target.click()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (
      event.target instanceof HTMLInputElement &&
      !['ArrowDown', 'ArrowUp'].includes(event.key)
    )
      return
    const items = Array.from(
      panel.current?.querySelectorAll<HTMLButtonElement>(
        '[data-filter-search-item]:not(:disabled)',
      ) ?? [],
    )
    if (!items.length) return
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (index + 1) % items.length
            : index < 0
              ? items.length - 1
              : (index - 1 + items.length) % items.length
    event.preventDefault()
    items[next]?.focus()
  }

  function selectField(
    next: SearchField<Key>,
    event: MouseEvent<HTMLButtonElement>,
  ) {
    if (next.disabled) return
    setField(next.key)
    setValueSearch('')
    setDraftValue(next.input ? (next.value ?? '') : '')
    if (event.detail === 0) {
      requestAnimationFrame(() => {
        if (next.input)
          panel.current
            ?.querySelector<HTMLInputElement>('[data-filter-text-value]')
            ?.focus()
        else firstMenuItem()
      })
    }
  }

  function commit(key: Key, value: string | undefined, keyboard = false) {
    const selected = fields.find((item) => item.key === key)
    if (!selected || (value !== undefined && selected.disabled)) return
    onConditionChange(key, value)
    restoreInput.current = keyboard
    changeOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverAnchor asChild>
        <div
          ref={anchor}
          data-filter-search
          className="flex h-(--portal-control-height-sm) min-w-0 items-center gap-1 rounded-lg bg-card px-1 ring-1 ring-inset ring-input has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
        >
          <Search
            aria-hidden
            className="ml-2 size-4 shrink-0 text-muted-foreground"
          />
          <div className="flex h-full min-w-0 flex-1 items-center gap-1">
            <Input
              ref={input}
              data-portal-shortcut-search
              controlSize="sm"
              aria-label={placeholder}
              aria-describedby={hintId}
              placeholder={placeholder}
              value={search}

              className="h-full min-w-0 flex-1 border-0 bg-transparent px-0 focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
              onChange={(event) => {
                if (open) changeOpen(false)
                onTextChange(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  openFromInput()
                } else if (event.key === 'Escape' && open) {
                  event.preventDefault()
                  changeOpen(false)
                }
              }}
            />
            <span id={hintId} className="sr-only">
              {t(
                'Type to search. Press Down arrow to search by field.',
                'Ketik untuk mencari. Tekan panah Bawah untuk mencari berdasarkan field.',
              )}
            </span>
          </div>
          <div className="flex h-full shrink-0 items-center">
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="text"
                size="icon"
                className="size-(--portal-control-height-sm) shrink-0 rounded-md"
                aria-label={t('Search fields', 'Field pencarian')}
                title={t('Search fields', 'Field pencarian')}
                aria-controls={open ? popupId : undefined}
                onPointerDown={() => {
                  focusMenu.current = false
                  restoreInput.current = false
                }}
                onKeyDown={() => {
                  focusMenu.current = true
                  restoreInput.current = false
                }}
              >
                <ChevronDown aria-hidden className="size-4" />
              </Button>
            </PopoverTrigger>
            {canClear && (
              <Button
                type="button"
                variant="text"
                size="icon"
                className="size-(--portal-control-height-sm) shrink-0 rounded-md"
                aria-label={t('Clear all filters', 'Hapus semua filter')}
                title={t('Clear all filters', 'Hapus semua filter')}
                onClick={() => {
                  changeOpen(false)
                  onClear()
                  input.current?.focus({ preventScroll: true })
                }}
              >
                <X aria-hidden className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </PopoverAnchor>
      <PopoverContent
        ref={panel}
        id={popupId}
        align="start"
        side="bottom"
        collisionPadding={12}
        className="w-[min(19rem,calc(100vw-1.5rem))] min-w-0 max-h-[min(26rem,var(--radix-popover-content-available-height))] gap-1 overflow-hidden p-1.5"
        aria-label={t('Search fields', 'Field pencarian')}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (focusMenu.current) firstMenuItem()
        }}
        onCloseAutoFocus={(event) => {
          if (restoreInput.current) {
            event.preventDefault()
            restoreInput.current = false
            input.current?.focus({ preventScroll: true })
          } else if (anchor.current?.contains(document.activeElement)) {
            event.preventDefault()
          }
        }}
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            anchor.current?.contains(event.target)
          )
            event.preventDefault()
        }}
        onKeyDown={menuKeyDown}
      >
        {!field ? (
          <>
            <p className="px-2 py-1 text-xs font-medium text-muted-foreground">
              {t('Search by', 'Cari berdasarkan')}
            </p>
            <div
              className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain"
              data-filter-search-fields
            >
              {fields.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  data-filter-search-item
                  data-filter-search-field={item.key}
                  disabled={item.disabled}
                  className="flex min-h-11 md:min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55"
                  onClick={(event) => selectField(item, event)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{item.label}</span>
                    {item.disabled && item.note && (
                      <span className="block text-xs text-muted-foreground">
                        {item.note}
                      </span>
                    )}
                  </span>
                  {item.value && (
                    <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                      {labelValue(item, item.value)}
                    </span>
                  )}
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </button>
              ))}
            </div>
            {active.length > 0 && (
              <Button
                type="button"
                variant="text"
                className="min-h-11 md:min-h-8 justify-start border-t"
                onClick={() => {
                  onClearConditions()
                  changeOpen(false)
                }}
              >
                {t('Clear fields', 'Hapus field')}
              </Button>
            )}
          </>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-1">
              <Button
                type="button"
                variant="text"
                size="icon"
                className="size-11 md:size-8 shrink-0"
                aria-label={t(
                  'Back to search fields',
                  'Kembali ke field pencarian',
                )}
                onClick={(event) => {
                  resetPicker()
                  if (event.detail === 0) focusMenuAfterRender()
                }}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <p className="min-w-0 flex-1 font-semibold">{field.label}</p>
            </div>
            {field.note && (
              <p className="px-2 text-xs leading-relaxed text-muted-foreground">
                {field.note}
              </p>
            )}
            {field.input ? (
              <div className="space-y-2 px-1 pb-1">
                <Input
                  data-filter-text-value
                  aria-label={field.input.label}
                  placeholder={field.input.placeholder}
                  value={draftValue}
                  maxLength={field.input.maxLength}
                  aria-invalid={
                    !!draftValue && !field.input.validate(draftValue.trim())
                  }
                  onChange={(event) => setDraftValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      if (field.input?.validate(draftValue.trim()))
                        commit(field.key, draftValue.trim(), true)
                    }
                  }}
                />
                <Button
                  type="button"
                  className="min-h-11 md:min-h-9 w-full"
                  disabled={!field.input?.validate(draftValue.trim())}
                  onClick={(event) =>
                    commit(field.key, draftValue.trim(), event.detail === 0)
                  }
                >
                  {t('Apply', 'Terapkan')}
                </Button>
              </div>
            ) : (
              <>
                {(field.choices?.length ?? 0) > 8 && (
                  <Input
                    aria-label={t(
                      'Find a condition value',
                      'Cari nilai kondisi',
                    )}
                    placeholder={t('Find…', 'Cari…')}
                    value={valueSearch}
                    onChange={(event) => setValueSearch(event.target.value)}
                    className="min-h-11 md:min-h-9"
                  />
                )}
                <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
                  {selectedChoices.map((choice) => (
                    <button
                      key={choice.key}
                      type="button"
                      data-filter-search-item
                      data-filter-search-value={choice.key}
                      aria-pressed={field.value === choice.key}
                      disabled={field.disabled}
                      className="flex min-h-11 md:min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
                      onClick={(event) =>
                        commit(field.key, choice.key, event.detail === 0)
                      }
                    >
                      <span className="min-w-0 flex-1 break-words">
                        {choice.label}
                      </span>
                      {field.value === choice.key && (
                        <Check
                          aria-hidden
                          className="size-4 shrink-0 text-primary"
                        />
                      )}
                    </button>
                  ))}
                  {selectedChoices.length === 0 && (
                    <p
                      role="status"
                      className="p-3 text-xs text-muted-foreground"
                    >
                      {t('No matching values.', 'Tidak ada nilai sesuai.')}
                    </p>
                  )}
                </div>
              </>
            )}
            {field.value && (
              <Button
                type="button"
                variant="text"
                className="min-h-11 md:min-h-8 justify-start"
                onClick={(event) =>
                  commit(field.key, undefined, event.detail === 0)
                }
              >
                {t('Remove filter', 'Hapus filter')}
              </Button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
