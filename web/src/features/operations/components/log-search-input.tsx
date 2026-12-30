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
import { useAuthLanguage } from '@/features/auth'
import type { LogFilters, Option, Projection } from '../api/operations-client'
import {
  clearLogConditions,
  logActorKinds,
  logTargetTypes,
  logChangedKeys,
  logConditionPatch,
  validEventReference,
  type LogConditionKey,
} from '../log-advanced-fields'

type Choice = { key: string; label: string }
type Field = {
  key: LogConditionKey
  label: string
  description: string
  choices?: readonly Choice[]
  disabled?: boolean
  note?: string
}

export function LogSearchInput({
  kind,
  filters,
  actions,
  allowChanged,
  shortRange,
  placeholder,
  canClear,
  onClear,
  onApply,
}: {
  kind: Projection
  filters: LogFilters
  actions: Option[]
  allowChanged: boolean
  shortRange: boolean
  placeholder: string
  canClear: boolean
  onClear: () => void
  onApply: (filters: Partial<LogFilters>) => void
}) {
  const { t } = useAuthLanguage()
  const hintId = useId()
  const popupId = useId()
  const input = useRef<HTMLInputElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [fieldKey, setField] = useState<LogConditionKey | null>(null)
  const [valueSearch, setValueSearch] = useState('')
  const [reference, setReference] = useState('')
  const openFrom = useRef<'input' | 'menu'>('menu')
  const restoreInput = useRef(false)
  const choices = (keys: readonly string[]) =>
    keys.map((key) => ({ key, label: key.replaceAll('_', ' ') }))
  const fields: Field[] = [
    {
      key: 'actor_kind',
      label: t('Actor kind', 'Jenis pelaku'),
      description: t('Account or system', 'Akun atau sistem'),
      choices: logActorKinds.map((key) => ({
        key,
        label: key === 'account' ? t('Account', 'Akun') : t('System', 'Sistem'),
      })),
    },
    {
      key: 'target_type',
      label: t('Target type', 'Jenis target'),
      description: t(
        'Account, role, team and more',
        'Akun, peran, tim, dan lainnya',
      ),
      choices: choices(logTargetTypes),
    },
    {
      key: 'action',
      label: t('Event type', 'Jenis peristiwa'),
      description: t('Exact registered action', 'Tindakan terdaftar eksak'),
      choices: actions,
    },
    {
      key: 'event_ref',
      label: t('Event reference', 'Referensi peristiwa'),
      description: t('Exact source:identifier', 'source:identifier eksak'),
    },
    ...(kind === 'audit'
      ? [
          {
            key: 'changed_key' as const,
            label: t('Changed field', 'Field berubah'),
            description: t('Registered audit keys', 'Key audit terdaftar'),
            choices: logChangedKeys.map((key) => ({ key, label: key })),
            disabled: !allowChanged || !shortRange,
            note: !allowChanged
              ? t(
                  'Requires detail permission for this scope.',
                  'Memerlukan izin detail untuk cakupan ini.',
                )
              : !shortRange
                ? t(
                    'Choose a date range of at most 31 days.',
                    'Pilih rentang tanggal maksimal 31 hari.',
                  )
                : t(
                    'Only registered keys; no values searched. CSV export is unavailable while applied.',
                    'Hanya key terdaftar; nilai tidak dicari. Ekspor CSV tidak tersedia saat kondisi ini diterapkan.',
                  ),
          },
        ]
      : []),
  ]
  const active = fields.filter((field) => !!filters[field.key])
  const field = fields.find((item) => item.key === fieldKey)
  const selectedChoices = (field?.choices ?? []).filter((choice) =>
    (choice.label + ' ' + choice.key)
      .toLocaleLowerCase()
      .includes(valueSearch.trim().toLocaleLowerCase()),
  )

  function resetPicker() {
    setField(null)
    setValueSearch('')
    setReference('')
  }

  function changeOpen(next: boolean) {
    resetPicker()
    setOpen(next)
  }

  function firstMenuItem() {
    panel.current
      ?.querySelector<HTMLElement>('[data-log-search-item]:not(:disabled)')
      ?.focus({ preventScroll: true })
  }

  function focusMenuAfterRender() {
    requestAnimationFrame(firstMenuItem)
  }

  function openFromInput(keyboard: boolean) {
    openFrom.current = keyboard ? 'menu' : 'input'
    restoreInput.current = keyboard
    if (open) {
      if (keyboard) firstMenuItem()
      return
    }
    changeOpen(true)
  }

  function menuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLButtonElement &&
      event.target.matches('[data-log-search-item]:not(:disabled)')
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
        '[data-log-search-item]:not(:disabled)',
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

  function selectField(next: Field, event: MouseEvent<HTMLButtonElement>) {
    if (next.disabled) return
    setField(next.key)
    setValueSearch('')
    setReference(next.key === 'event_ref' ? (filters.event_ref ?? '') : '')
    if (event.detail === 0) {
      requestAnimationFrame(() => {
        if (next.key === 'event_ref')
          panel.current
            ?.querySelector<HTMLInputElement>('[data-log-reference-value]')
            ?.focus()
        else firstMenuItem()
      })
    }
  }

  function commit(
    key: LogConditionKey,
    value: string | undefined,
    keyboard = false,
  ) {
    const patch = logConditionPatch(
      key,
      value,
      actions.map((action) => action.key),
      kind === 'audit' && allowChanged && shortRange,
    )
    if (!patch) return
    onApply(patch)
    resetPicker()
    if (keyboard) focusMenuAfterRender()
  }

  function labelValue(item: Field, value: string) {
    return item.choices?.find((choice) => choice.key === value)?.label ?? value
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverAnchor asChild>
        <div
          ref={anchor}
          data-log-search
          className="flex min-h-(--portal-control-height-sm) min-w-0 items-start gap-1 rounded-lg bg-card px-1 ring-1 ring-inset ring-input focus-within:ring-ring"
        >
          <Search
            aria-hidden
            className="mt-2.5 ml-1.5 size-4 shrink-0 text-muted-foreground max-md:mt-3.5"
          />
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {active.map((item) => {
              const value = filters[item.key]!
              const label = labelValue(item, value)
              return (
                <div
                  key={item.key}
                  data-log-condition={item.key}
                  className="flex min-w-0 max-w-full items-center gap-1 rounded-md border bg-muted/45 pl-2 text-xs"
                >
                  <span
                    className="min-w-0 truncate"
                    title={item.label + ': ' + label}
                  >
                    <span className="text-muted-foreground">
                      {item.label}:{' '}
                    </span>
                    <span className="font-medium">{label}</span>
                  </span>
                  <Button
                    type="button"
                    variant="text"
                    size="icon"
                    className="size-11 shrink-0 rounded-md sm:size-7"
                    aria-label={
                      t('Remove condition', 'Hapus kondisi') +
                      ': ' +
                      item.label +
                      ' ' +
                      label
                    }
                    onClick={() =>
                      onApply(
                        logConditionPatch(item.key, undefined, [], false) ?? {},
                      )
                    }
                  >
                    <X aria-hidden className="size-3.5" />
                  </Button>
                </div>
              )
            })}
            <Input
              ref={input}
              controlSize="sm"
              aria-label={placeholder}
              aria-describedby={hintId}
              placeholder={placeholder}
              value={filters.search}
              maxLength={200}
              className="min-h-(--portal-control-height-sm) min-w-[5.5rem] flex-[1_1_7rem] border-0 bg-transparent px-0 focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
              onClick={() => {
                if (!filters.search && !open) openFromInput(false)
              }}
              onChange={(event) => {
                if (open) changeOpen(false)
                onApply({
                  search: [...event.target.value].slice(0, 100).join(''),
                })
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  openFromInput(true)
                } else if (event.key === 'Escape' && open) {
                  event.preventDefault()
                  changeOpen(false)
                }
              }}
            />
            <span id={hintId} className="sr-only">
              {t(
                'Type ordinary text, or press Down arrow to choose exact search conditions.',
                'Ketik teks biasa, atau tekan panah Bawah untuk memilih kondisi pencarian eksak.',
              )}
            </span>
          </div>
          <div className="flex shrink-0 items-start">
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
                  openFrom.current = 'menu'
                  restoreInput.current = false
                }}
                onKeyDown={() => {
                  openFrom.current = 'menu'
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
        className="w-[min(24rem,calc(100vw-1.5rem))] min-w-0 max-h-[min(26rem,var(--radix-popover-content-available-height))] gap-2 overflow-hidden p-2"
        aria-label={t('Search conditions', 'Kondisi pencarian')}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (openFrom.current === 'menu') firstMenuItem()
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
            <div className="px-2 pt-1">
              <p className="text-sm font-semibold">
                {t('Add a search condition', 'Tambah kondisi pencarian')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'All chosen conditions and text must match.',
                  'Semua kondisi dan teks terpilih harus cocok.',
                )}
              </p>
            </div>
            <div
              className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain"
              data-log-search-fields
            >
              {fields.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  data-log-search-item
                  data-log-search-field={item.key}
                  disabled={item.disabled}
                  className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55"
                  onClick={(event) => selectField(item, event)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{item.label}</span>
                    <span className="block text-xs leading-snug text-muted-foreground">
                      {item.disabled
                        ? item.note
                        : filters[item.key]
                          ? labelValue(item, filters[item.key]!)
                          : item.description}
                    </span>
                  </span>
                  {filters[item.key] && (
                    <Check
                      aria-hidden
                      className="size-4 shrink-0 text-primary"
                    />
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
                className="min-h-11 justify-start border-t"
                onClick={() => onApply(clearLogConditions())}
              >
                {t('Clear search conditions', 'Hapus kondisi pencarian')}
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
                className="size-11 shrink-0"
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
            {field.key === 'event_ref' ? (
              <div className="space-y-2 px-1 pb-1">
                <Input
                  data-log-reference-value
                  aria-label={t(
                    'Exact event reference',
                    'Referensi peristiwa eksak',
                  )}
                  placeholder="source:identifier"
                  value={reference}
                  maxLength={80}
                  aria-invalid={
                    !!reference && !validEventReference(reference.trim())
                  }
                  onChange={(event) => setReference(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      if (validEventReference(reference.trim()))
                        commit('event_ref', reference.trim(), true)
                    }
                  }}
                />
                <Button
                  type="button"
                  className="min-h-11 w-full"
                  disabled={!validEventReference(reference.trim())}
                  onClick={(event) =>
                    commit('event_ref', reference.trim(), event.detail === 0)
                  }
                >
                  {t('Add condition', 'Tambah kondisi')}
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
                    placeholder={t('Find a value…', 'Cari nilai…')}
                    value={valueSearch}
                    onChange={(event) => setValueSearch(event.target.value)}
                    className="min-h-11"
                  />
                )}
                <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
                  {selectedChoices.map((choice) => (
                    <button
                      key={choice.key}
                      type="button"
                      data-log-search-item
                      data-log-search-value={choice.key}
                      aria-pressed={filters[field.key] === choice.key}
                      disabled={field.disabled}
                      className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted"
                      onClick={(event) =>
                        commit(field.key, choice.key, event.detail === 0)
                      }
                    >
                      <span className="min-w-0 flex-1 break-words">
                        {choice.label}
                      </span>
                      {filters[field.key] === choice.key && (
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
            {filters[field.key] && (
              <Button
                type="button"
                variant="text"
                className="min-h-11 justify-start"
                onClick={(event) =>
                  commit(field.key, undefined, event.detail === 0)
                }
              >
                {t('Remove this condition', 'Hapus kondisi ini')}
              </Button>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
