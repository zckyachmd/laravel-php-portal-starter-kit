import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  filterSelectOptions,
  needsOptionSearch,
  optionDrawerCompactFraction,
  optionCategories,
  type SelectOption,
} from './option-value'
import { cn } from '@/lib/utils'
import {
  Drawer,
  DrawerTrigger,
  DrawerTitle,
  DrawerDescription,
  DrawerClose,
  DrawerBody,
} from '@/components/ui/drawer'
import { ExpandableDrawerContent } from './expandable-drawer'
import { useExpandableDrawer } from './use-expandable-drawer'
export type { SelectOption } from './option-value'

function CategoryFilter({
  label,
  categories,
  category,
  onChange,
}: {
  label: string
  categories: readonly string[]
  category: string | undefined
  onChange: (category: string | undefined) => void
}) {
  if (!categories.length) return null
  const index = category === undefined ? -1 : categories.indexOf(category)
  return (
    <div className="flex min-w-0 items-center gap-2 py-1">
      <span className="text-xs font-medium text-muted-foreground">
        Category
      </span>
      <Select
        value={String(index)}
        onValueChange={(value) => onChange(categories[Number(value)])}
      >
        <SelectTrigger
          size="sm"
          aria-label={'Filter ' + label + ' by category'}
          className="min-w-0 flex-1"
          onKeyDown={(event) => event.stopPropagation()}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent onKeyDown={(event) => event.stopPropagation()}>
          <SelectItem value="-1">All categories</SelectItem>
          {categories.map((name, index) => (
            <SelectItem key={name} value={String(index)}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
function OptionText({ option }: { option: SelectOption }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block break-words">{option.label}</span>
      {(option.description || option.category) && (
        <span className="block break-words text-xs text-muted-foreground">
          {[option.description, option.category].filter(Boolean).join(' · ')}
        </span>
      )}
    </span>
  )
}

/** Shared searchable single selection. The category is presentation-only. */
function subscribeSmallPicker(callback: () => void) {
  const query = window.matchMedia(
    '(max-width: 639px), (pointer: coarse) and (max-width: 1024px)',
  )
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

export function SearchableOptionSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  filterCategories = false,
  allowClear = true,
  responsiveSheet = false,
  compact = false,
  searchable,
  hideLabel = false,
  className,
  remoteSearch,
  messages = {
    select: 'Select an option',
    search: 'Search options…',
    clear: 'Clear',
    clearSearch: 'Clear search',
    current: 'Current selection',
    empty: 'No matching options.',
    count: (count) => count + (count === 1 ? ' option' : ' options'),
    close: 'Close',
    expand: 'Expand options',
    collapse: 'Collapse options',
  },
}: {
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
  filterCategories?: boolean
  allowClear?: boolean
  responsiveSheet?: boolean
  compact?: boolean
  searchable?: boolean
  hideLabel?: boolean
  className?: string
  remoteSearch?: {
    onQueryChange: (query: string) => void
    pending: boolean
    selectedOption?: SelectOption
    loadingLabel: string
  }
  messages?: {
    select: string
    search: string
    clear: string
    clearSearch: string
    current: string
    empty: string
    count: (count: number) => string
    close?: string
    expand?: string
    collapse?: string
  }
}) {
  const small = useSyncExternalStore(
    subscribeSmallPicker,
    () =>
      window.matchMedia(
        '(max-width: 639px), (pointer: coarse) and (max-width: 1024px)',
      ).matches,
    () => false,
  )
  const defaultSearchMode = needsOptionSearch(
    options,
    searchable,
    !!remoteSearch,
    filterCategories,
  )
  const [open, setOpen] = useState(false)
  const [modeAtOpen, setModeAtOpen] = useState(defaultSearchMode)
  const canSearch = open ? modeAtOpen : defaultSearchMode
  const mobile = canSearch && responsiveSheet && small
  const [compactFraction, setCompactFraction] = useState(0.46)
  const drawer = useExpandableDrawer(compactFraction)
  const id = useId()
  const [query, setQuery] = useState('')
  const queryRef = useRef('')
  const [category, setCategory] = useState<string>()
  const trigger = useRef<HTMLButtonElement>(null)
  const pointerOpen = useRef(false)
  const search = useRef<HTMLInputElement>(null)
  if (disabled && open) setOpen(false)

  const selected =
    options.find((option) => option.value === value) ??
    (remoteSearch?.selectedOption?.value === value
      ? remoteSearch.selectedOption
      : undefined)
  const categories = filterCategories ? optionCategories(options) : []
  const effectiveCategory =
    category && categories.includes(category) ? category : undefined
  const visible = remoteSearch
    ? remoteSearch.pending
      ? []
      : options
    : filterSelectOptions(options, query, effectiveCategory)
  function updateQuery(next: string) {
    if (queryRef.current === next) return
    queryRef.current = next
    setQuery(next)
    remoteSearch?.onQueryChange(next)
  }

  function changeOpen(next: boolean) {
    if (next) {
      setModeAtOpen(defaultSearchMode)
      updateQuery('')
      setCategory(undefined)
      if (mobile) {
        setCompactFraction(
          optionDrawerCompactFraction(options.length, window.innerHeight),
        )
        drawer.reset()
      }
    }
    setOpen(next)
    if (!next) {
      updateQuery('')
      setCategory(undefined)
    }
  }
  const triggerButton = (
    <Button
      type="button"
      ref={trigger}
      onPointerDown={() => {
        pointerOpen.current = true
      }}
      onKeyDown={(event) => {
        pointerOpen.current = false
        if (
          !open &&
          ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)
        ) {
          event.preventDefault()
          changeOpen(true)
        } else if (open && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
          event.preventDefault()
          search.current?.focus()
        }
      }}
      data-portal-select-trigger=""
      id={id}
      aria-label={
        label + (selected ? ': ' + selected.label : ': ' + messages.select)
      }
      disabled={disabled}
      variant="text"
      size={compact ? 'sm' : 'default'}
      className={cn(
        'portal-select-trigger portal-select-integrated-trigger min-w-0 flex-1 justify-between font-normal px-3 text-foreground',
        compact && 'gap-2 px-2.5',
      )}
    >
      <span className={cn('truncate', !selected && 'text-muted-foreground')}>
        {selected?.label ?? messages.select}
      </span>
      <ChevronDown
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Button>
  )
  const clearButton = (
    <>
      {allowClear && !!value && !disabled && (
        <Button
          type="button"
          variant="text"
          size="icon-sm"
          className="portal-select-clear portal-input-affordance"
          aria-label={messages.clear + ' ' + label}
          onClick={() => {
            onChange('')
            trigger.current?.focus()
          }}
        >
          <X />
        </Button>
      )}
    </>
  )
  const picker = (
    <>
      <Command
        label={messages.search}
        shouldFilter={false}
        className="portal-option-command"
      >
        <div className="portal-option-search-box flex min-w-0 items-center">
          <CommandInput
            ref={search}
            value={query}
            onValueChange={updateQuery}
            placeholder={messages.search}
            aria-label={messages.search}
            className="py-0"
          />
          {!!query && (
            <Button
              type="button"
              size="icon-sm"
              variant="text"
              aria-label={messages.clearSearch + ' ' + label}
              className="portal-option-search-clear"
              onClick={() => {
                updateQuery('')
                search.current?.focus()
              }}
            >
              <X />
            </Button>
          )}
        </div>
        <CategoryFilter
          label={label}
          categories={categories}
          category={effectiveCategory}
          onChange={setCategory}
        />
        <CommandList className="portal-option-list">
          {visible.map((option) => (
            <CommandItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              data-current={option.value === value ? 'true' : undefined}
              className={cn('portal-option-row gap-2 px-2.5')}
              onSelect={() => {
                onChange(option.value)
                changeOpen(false)
              }}
            >
              <OptionText option={option} />
              {option.value === value && (
                <>
                  <Check
                    aria-hidden
                    className="size-4 shrink-0 text-accent-foreground"
                  />
                  <span className="sr-only">{messages.current}</span>
                </>
              )}
            </CommandItem>
          ))}
          {remoteSearch?.pending ? (
            <div
              role="status"
              aria-busy="true"
              aria-label={remoteSearch.loadingLabel}
              className="space-y-1 px-2 py-1"
            >
              <div aria-hidden="true">
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="portal-option-row flex min-h-10 items-center gap-2 px-2.5"
                  >
                    <Skeleton className="h-4 w-3/4 max-w-full" />
                  </div>
                ))}
              </div>
            </div>
          ) : !visible.length ? (
            <p role="status" className="portal-option-empty">
              {messages.empty}
            </p>
          ) : null}
        </CommandList>
      </Command>
      {visible.length > 0 && (
        <span className="sr-only" aria-live="polite">
          {messages.count(visible.length)}
        </span>
      )}
    </>
  )
  if (!canSearch) {
    return (
      <div
        className={cn('relative min-w-0', !hideLabel && 'space-y-2', className)}
      >
        <Label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
          {label}
        </Label>
        <Select
          disabled={disabled || options.length === 0}
          open={open && !disabled && options.length > 0}
          onOpenChange={changeOpen}
          value={selected ? 'option:' + selected.value : ''}
          onValueChange={(encoded) => {
            const option = options.find(
              (item) => 'option:' + item.value === encoded,
            )
            if (option && !option.disabled) onChange(option.value)
          }}
        >
          <div
            className="portal-select-field"
            data-size={compact ? 'sm' : 'default'}
          >
            <SelectTrigger
              ref={trigger}
              id={id}
              size={compact ? 'sm' : 'default'}
              aria-label={label + ': ' + (selected?.label ?? messages.select)}
              className="portal-select-integrated-trigger w-full"
            >
              <SelectValue placeholder={messages.select} />
            </SelectTrigger>
            {clearButton}
          </div>
          <SelectContent>
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={'option:' + option.value}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    )
  }
  return (
    <div
      className={cn('relative min-w-0', !hideLabel && 'space-y-2', className)}
    >
      <Label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </Label>
      {mobile ? (
        <Drawer
          open={open && !disabled}
          onOpenChange={changeOpen}
          {...drawer.rootProps}
        >
          <div
            className="portal-select-field"
            data-size={compact ? 'sm' : 'default'}
          >
            <DrawerTrigger asChild>{triggerButton}</DrawerTrigger>
            {clearButton}
          </div>
          <ExpandableDrawerContent
            size="md"
            className="portal-option-picker-drawer"
            state={drawer}
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              if (!pointerOpen.current)
                requestAnimationFrame(() =>
                  search.current?.focus({ preventScroll: true }),
                )
            }}
            expandLabel={messages.expand ?? 'Expand options'}
            collapseLabel={messages.collapse ?? 'Collapse options'}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3">
              <div>
                <DrawerTitle>{label}</DrawerTitle>
                <DrawerDescription className="sr-only">
                  {messages.select}
                </DrawerDescription>
              </div>
              <DrawerClose asChild>
                <Button
                  variant="ghost"
                  className="size-11"
                  aria-label={messages.close ?? 'Close'}
                >
                  <X aria-hidden />
                </Button>
              </DrawerClose>
            </div>
            <DrawerBody className="flex min-h-0 flex-col overflow-hidden pt-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {picker}
            </DrawerBody>
          </ExpandableDrawerContent>
        </Drawer>
      ) : (
        <Popover open={open && !disabled} onOpenChange={changeOpen}>
          <PopoverAnchor asChild>
            <div
              className="portal-select-field"
              data-size={compact ? 'sm' : 'default'}
            >
              <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
              {clearButton}
            </div>
          </PopoverAnchor>
          <PopoverContent
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="portal-option-menu"
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              if (!pointerOpen.current)
                requestAnimationFrame(() =>
                  search.current?.focus({ preventScroll: true }),
                )
            }}
          >
            {picker}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

export function OptionSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Select an option" />
        </SelectTrigger>
        <SelectContent
          position="popper"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="portal-select-options min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-24px)]"
        >
          {options.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
export function BadgeMultiSelect({
  label,
  selected,
  options,
  onChange,
  filterCategories = false,
  remoteSearch,
}: {
  label: string
  selected: readonly string[]
  options: readonly SelectOption[]
  onChange: (value: string[]) => void
  filterCategories?: boolean
  remoteSearch?: {
    onSearch: (value: string) => void
    page: number
    hasMore: boolean
    busy: boolean
    onPageChange: (page: number) => void
    pendingLabel: string
    previousLabel: string
    nextLabel: string
  }
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>()
  const search = useRef<HTMLInputElement>(null)
  const pointerOpen = useRef(false)
  const categories = filterCategories ? optionCategories(options) : []
  const effectiveCategory =
    category && categories.includes(category) ? category : undefined
  const visible = filterSelectOptions(options, query, effectiveCategory)
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Popover
        open={open}
        onOpenChange={(value) => {
          setOpen(value)
          if (!value) {
            setQuery('')
            remoteSearch?.onSearch('')
            setCategory(undefined)
          }
        }}
      >
        <PopoverAnchor asChild>
          <div className="flex min-h-(--portal-control-height) min-w-0 flex-wrap items-center gap-1 rounded-lg border border-input bg-card p-1 focus-within:ring-2 focus-within:ring-ring">
            {selected.map((value) => {
              const option = options.find((item) => item.value === value)
              return option ? (
                <Badge
                  variant="secondary"
                  key={value}
                  className="h-auto min-h-7 max-w-full gap-1 rounded-md bg-accent text-accent-foreground py-0.5 pl-2 pr-0.5"
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  <button
                    type="button"
                    className="grid min-h-7 min-w-7 shrink-0 place-items-center rounded-sm max-md:min-h-11 max-md:min-w-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={'Remove ' + option.label}
                    onClick={() =>
                      onChange(selected.filter((item) => item !== value))
                    }
                  >
                    <X size={13} />
                  </button>
                </Badge>
              ) : null
            })}
            <PopoverTrigger asChild>
              <Button
                id={id}
                type="button"
                onPointerDown={() => {
                  pointerOpen.current = true
                }}
                onKeyDown={() => {
                  pointerOpen.current = false
                }}
                variant="text"
                className="portal-input-affordance flex-1 min-w-[4.5rem] justify-start gap-1.5 px-2 text-muted-foreground"
                size="sm"
                aria-label={'Choose ' + label}
              >
                <span className="truncate">
                  {selected.length ? 'Add…' : 'Select options…'}
                </span>
                {selected.length ? (
                  <Plus />
                ) : (
                  <ChevronDown className="ml-auto" />
                )}
              </Button>
            </PopoverTrigger>
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="portal-option-menu"
          onOpenAutoFocus={(event) => {
            if (
              pointerOpen.current ||
              window.matchMedia('(pointer: coarse)').matches
            )
              event.preventDefault()
          }}
        >
          <div className="portal-option-search-box flex min-w-0 items-center">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              ref={search}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                remoteSearch?.onSearch(event.target.value)
              }}
              aria-label={'Search ' + label}
              placeholder="Search options…"
              controlSize="sm"
              className="h-auto min-h-0 flex-1 border-0 bg-transparent px-0 py-0 focus-visible:ring-0 dark:bg-transparent"
            />
            {!!query && (
              <Button
                type="button"
                variant="text"
                size="icon-sm"
                className="portal-option-search-clear"
                aria-label={'Clear search ' + label}
                onClick={() => {
                  setQuery('')
                  remoteSearch?.onSearch('')
                  search.current?.focus()
                }}
              >
                <X />
              </Button>
            )}
          </div>
          <CategoryFilter
            label={label}
            categories={categories}
            category={effectiveCategory}
            onChange={setCategory}
          />
          <div className="portal-option-list" aria-busy={remoteSearch?.busy}>
            {remoteSearch?.busy ? (
              <div className="p-2 text-xs text-muted-foreground" role="status">
                {remoteSearch.pendingLabel}
              </div>
            ) : (
              visible.map((option) => (
                <label
                  key={option.value}
                  className="portal-option-row flex items-center gap-2 rounded-md px-2 text-sm hover:bg-muted"
                >
                  <Checkbox
                    disabled={option.disabled}
                    checked={selected.includes(option.value)}
                    onCheckedChange={(checked) =>
                      onChange(
                        checked
                          ? [...selected, option.value]
                          : selected.filter((value) => value !== option.value),
                      )
                    }
                  />
                  <OptionText option={option} />
                </label>
              ))
            )}
            {!remoteSearch?.busy && !visible.length && (
              <p className="portal-option-empty">No matching options.</p>
            )}
          </div>
          {remoteSearch && (remoteSearch.page > 1 || remoteSearch.hasMore) && (
            <div className="flex items-center justify-between gap-2 border-t px-2 py-1">
              <Button
                type="button"
                variant="text"
                disabled={remoteSearch.busy || remoteSearch.page <= 1}
                onClick={() => remoteSearch.onPageChange(remoteSearch.page - 1)}
              >
                {remoteSearch.previousLabel}
              </Button>
              <span className="text-xs text-muted-foreground">
                {remoteSearch.page}
              </span>
              <Button
                type="button"
                variant="text"
                disabled={
                  remoteSearch.busy ||
                  !remoteSearch.hasMore ||
                  remoteSearch.page >= 1000
                }
                onClick={() => remoteSearch.onPageChange(remoteSearch.page + 1)}
              >
                {remoteSearch.nextLabel}
              </Button>
            </div>
          )}
          <span className="sr-only" aria-live="polite">
            {visible.length} {visible.length === 1 ? 'option' : 'options'} ·{' '}
            {selected.length} selected
          </span>
        </PopoverContent>
      </Popover>
    </div>
  )
}
