import { TeamIcon } from '@/components/shared/team-icon'
import { presenceStatusLabel } from '@/features/realtime/presence-state'
import { Skeleton } from '@/components/ui/skeleton'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { ListFilter, Crown } from 'lucide-react'
import { VerifiedEmailMark } from '@/components/shared/verified-email-mark'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import {
  Drawer,
  DrawerTrigger,
  DrawerTitle,
  DrawerDescription,
  DrawerBody,
  DrawerClose,
  DrawerFooter,
} from '@/components/ui/drawer'
import { ExpandableDrawerContent } from '@/components/shared/expandable-drawer'
import { useExpandableDrawer } from '@/components/shared/use-expandable-drawer'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { useIsMobile } from '@/hooks/use-mobile'
import { Search, X } from 'lucide-react'
import { useAuthLanguage } from '@/features/auth'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { AuthError } from '@/features/auth'
import { cn } from '@/lib/utils'
import { SettingsError } from '@/features/settings/components/settings-error'

export function AccessPageHeader({
  title,
  titleIcon,
  description,
  stats,
  actions,
  back,
  summary = false,
  compactActions = false,
}: {
  title: string
  titleIcon?: ReactNode
  description?: string
  stats?: ReactNode
  actions?: ReactNode
  back?: ReactNode
  summary?: boolean
  compactActions?: boolean
}) {
  return (
    <header className="min-w-0 space-y-3 border-b pb-4">
      {back}
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-start justify-between gap-x-5 gap-y-3',
          summary && 'flex-col items-stretch sm:flex-row sm:items-center',
        )}
      >
        <div
          className={cn(
            'min-w-0 flex-1 basis-56',
            summary && 'basis-auto sm:basis-56',
            compactActions && 'basis-auto',
          )}
        >
          <h1
            className={cn(
              'break-words text-2xl font-semibold tracking-tight sm:text-3xl',
              titleIcon && 'flex min-w-0 items-center gap-3',
            )}
          >
            {titleIcon ? (
              <>
                {titleIcon}
                <span className="min-w-0 break-words">{title}</span>
              </>
            ) : (
              title
            )}
          </h1>
          {description && !compactActions && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {description}
            </p>
          )}
          {stats && !summary && (
            <p
              className="mt-2 flex min-h-5 min-w-0 flex-wrap items-center text-xs text-muted-foreground sm:text-sm"
              aria-live="polite"
            >
              {stats}
            </p>
          )}
        </div>
        {actions && (
          <div
            className={cn(
              'flex max-w-full min-w-0 flex-wrap items-center gap-2',
              summary &&
                'w-full sm:w-auto sm:shrink-0 [&>button]:max-sm:w-full',
            )}
          >
            {actions}
          </div>
        )}
      </div>
      {compactActions && description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
      {summary && stats && <div aria-live="polite">{stats}</div>}
    </header>
  )
}
export function AccessStats({
  items,
  pending = false,
  layout = 'inline',
}: {
  items: readonly {
    count: number | null
    label: string
    singularLabel?: string
    tone?: 'active'
  }[]
  pending?: boolean
  layout?: 'inline' | 'summary'
}) {
  const { t } = useAuthLanguage()
  return (
    <span
      className={cn(
        'inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1',
        layout === 'summary' &&
          'grid w-full grid-cols-3 gap-0 divide-x rounded-xl border bg-card py-3',
      )}
      aria-busy={pending}
    >
      {items.map((item) => (
        <span
          key={item.label}
          className={cn(
            'inline-flex min-w-0 items-center gap-1 whitespace-nowrap',
            layout === 'summary' &&
              'flex-col items-start gap-1 whitespace-normal px-2.5 sm:px-5',
          )}
        >
          <span
            className={cn(
              'inline-flex min-w-4 justify-end font-semibold tabular-nums text-foreground',
              layout === 'summary' && 'min-h-6 text-xl leading-6 sm:text-2xl',
            )}
          >
            {item.count !== null ? (
              item.count
            ) : pending ? (
              <>
                <span
                  aria-hidden="true"
                  data-slot="skeleton"
                  className={cn(
                    'inline-block self-center rounded bg-muted-foreground/18 motion-reduce:animate-none',
                    layout === 'summary' ? 'h-5 w-8' : 'h-3 w-4',
                  )}
                />
                <span className="sr-only">{t('Loading', 'Memuat')}</span>
              </>
            ) : (
              '—'
            )}
          </span>
          <span
            className={cn(
              layout === 'summary' &&
                'flex min-w-0 items-center gap-1.5 break-words text-xs text-muted-foreground',
            )}
          >
            {layout === 'summary' &&
              item.tone === 'active' &&
              item.count !== null && (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-success"
                  aria-hidden
                />
              )}
            {item.count === 1 ? (item.singularLabel ?? item.label) : item.label}
          </span>
        </span>
      ))}
    </span>
  )
}
export function AccountState({ active }: { active: boolean }) {
  const { t } = useAuthLanguage()
  return (
    <Badge
      variant="outline"
      className={cn(
        'max-w-full gap-1 font-normal',
        active
          ? 'border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
          : 'text-muted-foreground',
      )}
    >
      {active ? t('Active', 'Aktif') : t('Inactive', 'Nonaktif')}
    </Badge>
  )
}
export function AccessIdentity({
  name,
  secondary,
  verified,
  presence,
  compact = false,
  wrap = false,
  tertiary,
  administratorLabel,
}: {
  name: string
  secondary?: string | null
  verified?: boolean
  presence?: {
    state: 'online' | 'idle' | 'offline' | 'unknown'
    description?: string
  }
  compact?: boolean
  wrap?: boolean
  tertiary?: string
  administratorLabel?: string
}) {
  const { t } = useAuthLanguage()
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  const statusLabel = presenceStatusLabel(presence, t)
  const avatar = (
    <span className="relative grid size-11 shrink-0 place-items-center rounded-full">
      <Avatar className="size-9">
        <AvatarFallback>{initials || '?'}</AvatarFallback>
      </Avatar>
      {presence && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                role="img"
                aria-label={statusLabel}
                tabIndex={compact ? undefined : 0}
                data-row-action-ignore
                className={cn(
                  'absolute right-0.5 bottom-0.5 size-3 rounded-full border-2 border-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  presence.state === 'online'
                    ? 'bg-emerald-500'
                    : presence.state === 'idle'
                      ? 'bg-amber-500'
                      : presence.state === 'offline'
                        ? 'bg-slate-400'
                        : 'bg-background ring-1 ring-muted-foreground/60',
                )}
              />
            </TooltipTrigger>
            <TooltipContent>{statusLabel}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      {administratorLabel && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                role="img"
                aria-label={administratorLabel}
                tabIndex={compact ? undefined : 0}
                data-row-action-ignore
                className="absolute top-0 left-0 grid size-4 place-items-center rounded-full border border-background bg-card text-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Crown aria-hidden className="size-3 -rotate-12" />
              </span>
            </TooltipTrigger>
            <TooltipContent>{administratorLabel}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  )
  const verifiedLabel = t('Email verified', 'Email terverifikasi')
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {avatar}
      <div className="min-w-0 text-left">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              'min-w-0 truncate text-sm font-medium text-foreground',
              wrap && 'whitespace-normal break-words',
              wrap && !compact && 'text-base font-semibold',
            )}
            title={name}
          >
            {name}
          </span>
          {verified && (
            <VerifiedEmailMark label={verifiedLabel} focusable={!compact} />
          )}
        </div>
        {secondary && (
          <p
            className={cn(
              'truncate text-xs text-muted-foreground',
              wrap && 'whitespace-normal break-all',
            )}
            title={secondary}
          >
            {secondary}
          </p>
        )}
        {tertiary && (
          <p className="break-all text-xs text-muted-foreground">{tertiary}</p>
        )}
      </div>
    </div>
  )
}
export function TeamIdentity({
  name,
  icon,
  secondary,
}: {
  name: string
  icon?: string | null
  secondary?: string | null
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <TeamIcon name={name} icon={icon} />
      <div className="min-w-0 text-left">
        <p
          className="truncate text-sm font-medium text-foreground"
          title={name}
        >
          {name}
        </p>
        {secondary && (
          <p
            className="truncate text-xs text-muted-foreground"
            title={secondary}
          >
            {secondary}
          </p>
        )}
      </div>
    </div>
  )
}
export type AccessFilter = {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}
export function AccessToolbar({
  search,
  onSearch,
  placeholder,
  filters,
  canClear,
  onClear,
  actions,
  facets,
  order,
  groupMobileFilters = false,
  searchControl,
  appliedFilters,
}: {
  search: string
  onSearch: (value: string) => void
  placeholder: string
  filters?: readonly AccessFilter[]
  canClear?: boolean
  onClear?: () => void
  actions?: ReactNode
  facets?: ReactNode
  order?: ReactNode
  groupMobileFilters?: boolean
  searchControl?: ReactNode
  appliedFilters?: ReactNode
}) {
  const { t } = useAuthLanguage()
  const searchRef = useRef<HTMLInputElement>(null)
  const mobile = useIsMobile()
  const drawer = useExpandableDrawer()
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      aria-label={t('Table toolbar', 'Bilah alat tabel')}
    >
      <div className="relative min-w-0 basis-full sm:min-w-52 sm:max-w-[22rem] sm:flex-[0_1_22rem]">
        {searchControl ?? (
          <>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={searchRef}
              aria-label={placeholder}
              placeholder={placeholder}
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              controlSize="sm"
              className={cn(
                'min-h-(--portal-control-height-sm) rounded-lg pl-9',
                onClear && 'pr-12',
              )}
            />
            {canClear && onClear && (
              <Button
                type="button"
                variant="text"
                size="icon"
                className="absolute right-0 top-0 size-(--portal-control-height-sm)"
                aria-label={t('Clear', 'Hapus filter')}
                onClick={() => {
                  onClear()
                  searchRef.current?.focus({ preventScroll: true })
                }}
              >
                <X aria-hidden />
              </Button>
            )}
          </>
        )}
      </div>
      {groupMobileFilters && mobile ? (
        <Drawer
          onOpenChange={(next) => {
            if (next) drawer.reset()
          }}
          {...drawer.rootProps}
        >
          <DrawerTrigger asChild>
            <Button
              variant="outline"
              className="min-h-11 min-w-0 flex-[1_1_8rem]"
              aria-label={t('Filters', 'Filter')}
            >
              <ListFilter aria-hidden />
              {t('Filters', 'Filter')}
            </Button>
          </DrawerTrigger>
          <ExpandableDrawerContent
            size="md"
            state={drawer}
            expandLabel={t('Expand filters', 'Perluas filter')}
            collapseLabel={t('Collapse filters', 'Ciutkan filter')}
          >
            <div className="flex shrink-0 items-start justify-between gap-2 px-4 pb-2">
              <div>
                <DrawerTitle>{t('Filters', 'Filter')}</DrawerTitle>
                <DrawerDescription>
                  {t(
                    'Refine the current directory.',
                    'Persempit direktori saat ini.',
                  )}
                </DrawerDescription>
              </div>
              <DrawerClose asChild>
                <Button
                  variant="ghost"
                  className="size-11"
                  aria-label={t('Close', 'Tutup')}
                >
                  <X aria-hidden />
                </Button>
              </DrawerClose>
            </div>
            <DrawerBody className="space-y-3">
              {filters?.map((f) => (
                <div key={f.label} className="space-y-1.5">
                  <p className="text-sm font-medium">{f.label}</p>
                  <AccessFilterControl f={f} full nested />
                </div>
              ))}
            </DrawerBody>
            <DrawerFooter className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="min-h-11"
                disabled={!canClear || !onClear}
                onClick={onClear}
              >
                {t('Clear', 'Hapus filter')}
              </Button>
              <DrawerClose asChild>
                <Button className="min-h-11">{t('Done', 'Selesai')}</Button>
              </DrawerClose>
            </DrawerFooter>
          </ExpandableDrawerContent>
        </Drawer>
      ) : (
        filters?.map((f) => <AccessFilterControl key={f.label} f={f} />)
      )}
      {facets}
      {order && (
        <div className="min-w-0 flex-[1_1_8rem] md:hidden">{order}</div>
      )}
      {actions && (
        <div className="flex min-w-0 max-w-full basis-full flex-wrap items-center gap-2 sm:ml-auto sm:basis-auto sm:flex-nowrap sm:shrink-0">
          {actions}
        </div>
      )}
      {appliedFilters}
    </div>
  )
}
export function AccessFilterControl({
  f,
  full = false,
  nested = false,
}: {
  f: AccessFilter
  full?: boolean
  nested?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <SearchableOptionSelect
      label={f.label}
      value={
        f.options.some((option) => option.value === f.value)
          ? 'v:' + f.value
          : ''
      }
      options={f.options.map((option) => ({
        value: 'v:' + option.value,
        label: option.label,
      }))}
      onChange={(value) => {
        const option = f.options.find((option) => 'v:' + option.value === value)
        if (option) f.onChange(option.value)
      }}
      disabled={f.options.length === 0}
      compact
      hideLabel
      allowClear={false}
      responsiveSheet={!nested}
      className={cn(
        'min-w-0 max-w-full flex-[1_1_8rem] max-[359px]:basis-full sm:flex-initial',
        full && 'w-full flex-none',
      )}
      messages={{
        select: f.label,
        search: t('Search options…', 'Cari pilihan…'),
        clear: t('Clear', 'Hapus'),
        clearSearch: t('Clear search', 'Hapus pencarian'),
        current: t('Current selection', 'Pilihan saat ini'),
        empty: t('No matching options.', 'Tidak ada pilihan sesuai.'),
        count: (count) =>
          t(count + (count === 1 ? ' option' : ' options'), count + ' pilihan'),
        close: t('Close', 'Tutup'),
        expand: t('Expand options', 'Perluas pilihan'),
        collapse: t('Collapse options', 'Ciutkan pilihan'),
      }}
    />
  )
}

export function AccessLoadState({
  loading,
  error,
  onRetry,
  children,
  fallback,
}: {
  loading: boolean
  error: unknown
  onRetry: () => void
  children: ReactNode
  fallback?: ReactNode
}) {
  const { t } = useAuthLanguage()
  if (accessDenied(error)) return <SettingsError code={403} />
  if (error)
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <AuthError error={error} />
        <Button variant="outline" className="min-h-11" onClick={onRetry}>
          {t('Try again', 'Coba lagi')}
        </Button>
      </section>
    )
  if (loading)
    return (
      fallback ?? (
        <DirectoryLoadingSkeleton
          label={t('Loading records', 'Memuat data')}
          identity
        />
      )
    )
  return children
}
export type AccessChoice = { id: string; label: string }
export function AccessSelect({
  id,
  label,
  value,
  choices,
  onChange,
  disabled,
  pending = false,
  placeholder,
}: {
  id: string
  label: string
  value: string
  choices: readonly AccessChoice[]
  onChange: (value: string) => void
  disabled?: boolean
  pending?: boolean
  placeholder?: string
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        disabled={pending || disabled || choices.length === 0}
        value={
          choices.some((choice) => choice.id === value) && value !== ''
            ? 'v:' + value
            : ''
        }
        onValueChange={(selected) => {
          if (selected === 'clear') onChange('')
          else {
            const choice = choices.find(
              (choice) => 'v:' + choice.id === selected,
            )
            if (choice) onChange(choice.id)
          }
        }}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          size="lg"
          aria-busy={pending || undefined}
          aria-describedby={
            !pending && !disabled && choices.length === 0
              ? id + '-empty'
              : undefined
          }
        >
          {pending ? (
            <>
              <span className="sr-only">
                {t('Loading options', 'Memuat pilihan')}
              </span>
              <Skeleton className="h-4 w-32 max-w-[80%]" aria-hidden="true" />
            </>
          ) : (
            <SelectValue placeholder={placeholder ?? t('Select…', 'Pilih…')} />
          )}
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="clear">
            {placeholder ?? t('Select…', 'Pilih…')}
          </SelectItem>
          {choices
            .filter((choice) => choice.id !== '')
            .map((c) => (
              <SelectItem key={c.id} value={'v:' + c.id}>
                {c.label}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      {!pending && !disabled && choices.length === 0 && (
        <p id={id + '-empty'} className="text-sm text-muted-foreground">
          {t(
            'No eligible options available.',
            'Tidak ada pilihan yang memenuhi syarat.',
          )}
        </p>
      )}
    </div>
  )
}
