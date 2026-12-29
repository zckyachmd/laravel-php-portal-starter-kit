import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { Check, ChevronsUpDown, Plus, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import {
  filterSelectOptions,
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
      <span className="block truncate font-medium">{option.label}</span>
      {(option.description || option.category) && (
        <span className="block truncate text-xs text-muted-foreground">
          {[option.description, option.category].filter(Boolean).join(' · ')}
        </span>
      )}
    </span>
  )
}

/** Shared searchable single selection. The category is presentation-only. */
function subscribeSmallPicker(callback: () => void) {
  const query = window.matchMedia('(max-width: 639px)')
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
    () => window.matchMedia('(max-width: 639px)').matches,
    () => false,
  )
  const mobile = responsiveSheet && small
  const drawer = useExpandableDrawer()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>()
  const trigger = useRef<HTMLButtonElement>(null)
  const pointerOpen = useRef(false)
  const search = useRef<HTMLInputElement>(null)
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
    setQuery(next)
    remoteSearch?.onQueryChange(next)
  }

  function changeOpen(next: boolean) {
    if (next && mobile && compact) drawer.reset()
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
      onKeyDown={() => {
        pointerOpen.current = false
      }}
      id={id}
      aria-label={
        label + (selected ? ': ' + selected.label : ': ' + messages.select)
      }
      disabled={disabled}
      variant="ghost"
      size={compact ? 'sm' : 'default'}
      className={cn(
        'min-w-0 flex-1 justify-between rounded-lg px-3 hover:bg-transparent',
        compact && 'gap-2 px-2.5 max-sm:min-h-11',
      )}
    >
      <span className={cn('truncate', !selected && 'text-muted-foreground')}>
        {selected?.label ?? messages.select}
      </span>
      <ChevronsUpDown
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
          variant="ghost"
          size="icon-sm"
          className="portal-input-affordance mr-1"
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
      <Command label={messages.search} shouldFilter={false} className="gap-2">
        <div className="portal-search-select-input flex min-w-0 items-center gap-2 rounded-md border border-input px-2.5">
          <CommandInput
            ref={search}
            value={query}
            onValueChange={updateQuery}
            placeholder={messages.search}
            aria-label={messages.search}
            className="min-h-(--portal-control-height-sm) py-0"
          />
          {!!query && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={messages.clearSearch + ' ' + label}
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
        <CommandList className={mobile ? 'max-h-[48dvh]' : 'max-h-56'}>
          {visible.map((option) => (
            <CommandItem
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              className={cn(
                'portal-option-row gap-2 px-2.5',
                option.value === value && 'bg-accent text-accent-foreground',
              )}
              onSelect={() => {
                onChange(option.value)
                changeOpen(false)
              }}
            >
              <OptionText option={option} />
              {option.value === value && (
                <>
                  <Check aria-hidden className="size-4 shrink-0 text-primary" />
                  <span className="sr-only">{messages.current}</span>
                </>
              )}
            </CommandItem>
          ))}
          {!visible.length && (
            <p
              role="status"
              className="text-center p-4 text-sm text-muted-foreground"
            >
              {remoteSearch?.pending
                ? remoteSearch.loadingLabel
                : messages.empty}
            </p>
          )}
        </CommandList>
      </Command>
      <span
        className="mt-2 border-t pt-2 text-xs text-muted-foreground"
        aria-live="polite"
      >
        {remoteSearch?.pending
          ? remoteSearch.loadingLabel
          : messages.count(visible.length)}
      </span>
    </>
  )
  return (
    <div className={cn('min-w-0', !hideLabel && 'space-y-2', className)}>
      <Label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </Label>
      {mobile && compact ? (
        <Drawer
          open={open && !disabled}
          onOpenChange={changeOpen}
          {...drawer.rootProps}
        >
          <div className="flex min-w-0 items-center rounded-lg border border-input bg-card">
            <DrawerTrigger asChild>{triggerButton}</DrawerTrigger>
            {clearButton}
          </div>
          <ExpandableDrawerContent
            size="md"
            state={drawer}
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
            <DrawerBody className="space-y-2 pt-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {picker}
            </DrawerBody>
          </ExpandableDrawerContent>
        </Drawer>
      ) : mobile ? (
        <Sheet open={open && !disabled} onOpenChange={changeOpen}>
          <div className="flex min-w-0 items-center rounded-lg border border-input bg-card">
            <SheetTrigger asChild>{triggerButton}</SheetTrigger>
            {clearButton}
          </div>
          <SheetContent
            side="bottom"
            className="rounded-t-2xl gap-3 max-h-[82dvh] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <SheetHeader className="p-0">
              <SheetTitle>{label}</SheetTitle>
              <SheetDescription className="sr-only">
                {messages.select}
              </SheetDescription>
            </SheetHeader>
            {picker}
          </SheetContent>
        </Sheet>
      ) : (
        <Popover open={open && !disabled} onOpenChange={changeOpen}>
          <PopoverAnchor asChild>
            <div className="flex min-w-0 items-center rounded-lg border border-input bg-card">
              <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
              {clearButton}
            </div>
          </PopoverAnchor>
          <PopoverContent
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className={cn(
              'portal-select-options portal-option-search-popover max-w-[calc(100vw-24px)] min-w-0 gap-2 p-3',
              compact
                ? 'w-[max(14rem,var(--radix-popover-trigger-width))]'
                : 'w-[var(--radix-popover-trigger-width)]',
            )}
            onOpenAutoFocus={(event) => {
              if (
                (remoteSearch && pointerOpen.current) ||
                window.matchMedia('(pointer: coarse)').matches
              )
                event.preventDefault()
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
}: {
  label: string
  selected: readonly string[]
  options: readonly SelectOption[]
  onChange: (value: string[]) => void
  filterCategories?: boolean
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>()
  const search = useRef<HTMLInputElement>(null)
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
                    className="grid min-h-7 min-w-7 shrink-0 place-items-center rounded-sm max-md:min-h-9 max-md:min-w-9 focus-visible:ring-2 focus-visible:ring-ring"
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
                variant="ghost"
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
                  <ChevronsUpDown className="ml-auto" />
                )}
              </Button>
            </PopoverTrigger>
          </div>
        </PopoverAnchor>
        <PopoverContent
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="portal-select-options portal-option-search-popover w-[var(--radix-popover-trigger-width)] min-w-0 max-w-[calc(100vw-24px)] gap-0 p-2"
          onOpenAutoFocus={(event) => {
            if (window.matchMedia('(pointer: coarse)').matches)
              event.preventDefault()
          }}
        >
          <div className="relative">
            <Search className="absolute top-1/2 -translate-y-1/2 left-3 size-4 text-muted-foreground" />
            <Input
              ref={search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={'Search ' + label}
              placeholder="Search options…"
              controlSize="sm"
              className={cn('pl-9', query && 'pr-10')}
            />
            {!!query && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute right-0 top-1/2 -translate-y-1/2"
                aria-label={'Clear search ' + label}
                onClick={() => {
                  setQuery('')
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
          <div className="mt-1 max-h-56 overflow-y-auto">
            {visible.map((option) => (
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
            ))}
            {!visible.length && (
              <p className="p-3 text-sm text-muted-foreground">
                No matching options.
              </p>
            )}
          </div>
          <span
            className="border-t pt-2 mt-1 text-xs text-muted-foreground"
            aria-live="polite"
          >
            {visible.length} {visible.length === 1 ? 'option' : 'options'} ·{' '}
            {selected.length} selected
          </span>
        </PopoverContent>
      </Popover>
    </div>
  )
}
