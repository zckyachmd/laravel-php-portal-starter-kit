import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import { BadgeCheck, UsersRound } from 'lucide-react'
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
import { Search, X } from 'lucide-react'
import { useAuthLanguage } from '@/features/auth'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthError } from '@/features/auth'
import { cn } from '@/lib/utils'
import { SettingsError } from '@/features/settings/components/settings-error'

export function AccessPageHeader({
  title,
  description,
  stats,
  actions,
  back,
}: {
  title: string
  description?: string
  stats?: ReactNode
  actions?: ReactNode
  back?: ReactNode
}) {
  return (
    <header className="min-w-0 space-y-3 border-b pb-4">
      {back}
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {description}
            </p>
          )}
          {stats && (
            <p
              className="mt-2 flex min-h-5 min-w-0 flex-wrap items-center text-xs text-muted-foreground sm:text-sm"
              aria-live="polite"
            >
              {stats}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}
export function AccessStats({
  items,
  pending = false,
}: {
  items: readonly {
    count: number | null
    label: string
    singularLabel?: string
  }[]
  pending?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <span
      className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
      aria-busy={pending}
    >
      {items.map((item) => (
        <span
          key={item.label}
          className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap"
        >
          <span className="inline-flex min-w-4 justify-end font-semibold tabular-nums text-foreground">
            {item.count !== null ? (
              item.count
            ) : pending ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-4 animate-pulse rounded bg-muted"
                />
                <span className="sr-only">{t('Loading', 'Memuat')}</span>
              </>
            ) : (
              '—'
            )}
          </span>
          <span>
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
}: {
  name: string
  secondary?: string | null
  verified?: boolean
  presence?: { state: 'online' | 'offline' | 'unknown'; description?: string }
  compact?: boolean
}) {
  const { t } = useAuthLanguage()
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  const status =
    presence?.state === 'online'
      ? t('Online', 'Daring')
      : presence?.state === 'offline'
        ? t('Offline', 'Luring')
        : t('Presence unknown', 'Status kehadiran tidak diketahui')
  const statusLabel = presence?.description
    ? status + ' · ' + presence.description
    : status
  const avatar = (
    <span
      className="relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline focus-visible:outline-ring"
      tabIndex={presence && !compact ? 0 : undefined}
      role={presence ? 'img' : undefined}
      aria-label={presence ? statusLabel : undefined}
    >
      <Avatar className="size-9">
        <AvatarFallback>{initials || '?'}</AvatarFallback>
      </Avatar>
      {presence && (
        <span
          className={cn(
            'absolute right-0.5 bottom-0.5 size-3 rounded-full border-2 border-background',
            presence.state === 'online'
              ? 'bg-emerald-500'
              : presence.state === 'offline'
                ? 'bg-slate-400'
                : 'bg-muted-foreground/50',
          )}
          aria-hidden="true"
        />
      )}
    </span>
  )
  const verifiedLabel = t('Email verified', 'Email terverifikasi')
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {presence ? (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>{avatar}</TooltipTrigger>
            <TooltipContent>{statusLabel}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : (
        avatar
      )}
      <div className="min-w-0 text-left">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="min-w-0 truncate text-sm font-medium text-foreground"
            title={name}
          >
            {name}
          </span>
          {verified && (
            <span
              className="inline-flex shrink-0 items-center"
              role="img"
              aria-label={verifiedLabel}
              title={verifiedLabel}
            >
              <BadgeCheck className="size-4 text-primary" aria-hidden="true" />
            </span>
          )}
        </div>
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
export function TeamIdentity({
  name,
  secondary,
}: {
  name: string
  secondary?: string | null
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/50 text-foreground">
        <UsersRound className="size-4" />
      </span>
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
  order,
}: {
  search: string
  onSearch: (value: string) => void
  placeholder: string
  filters?: readonly AccessFilter[]
  canClear?: boolean
  onClear?: () => void
  actions?: ReactNode
  order?: ReactNode
}) {
  const { t } = useAuthLanguage()
  const searchRef = useRef<HTMLInputElement>(null)
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2"
      aria-label={t('Table toolbar', 'Bilah alat tabel')}
    >
      <div className="relative min-w-0 basis-full sm:min-w-52 sm:max-w-[22rem] sm:flex-[0_1_22rem]">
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
          className={cn('min-h-11 pl-9', onClear && 'pr-12')}
        />
        {canClear && onClear && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-0 top-0 size-11"
            aria-label={t('Clear', 'Hapus filter')}
            onClick={() => {
              onClear()
              searchRef.current?.focus({ preventScroll: true })
            }}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
      {filters?.map((f) => (
        <Select
          key={f.label}
          value={
            f.options.some((option) => option.value === f.value)
              ? 'v:' + f.value
              : ''
          }
          onValueChange={(value) => {
            const option = f.options.find(
              (option) => 'v:' + option.value === value,
            )
            if (option) f.onChange(option.value)
          }}
          disabled={f.options.length === 0}
        >
          <SelectTrigger
            className="min-w-0 max-w-full flex-[1_1_10rem] sm:flex-initial"
            size="lg"
            aria-label={f.label}
          >
            <SelectValue placeholder={f.label} />
          </SelectTrigger>
          <SelectContent>
            {f.options.map((o) => (
              <SelectItem key={o.value} value={'v:' + o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {order && (
        <div className="min-w-0 flex-[1_1_10rem] md:hidden">{order}</div>
      )}
      {actions && (
        <div className="flex min-w-0 max-w-full basis-full flex-wrap items-center gap-2 sm:ml-auto sm:basis-auto sm:flex-nowrap sm:shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}
export function AccessLoadState({
  loading,
  error,
  onRetry,
  children,
}: {
  loading: boolean
  error: unknown
  onRetry: () => void
  children: ReactNode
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
      <section
        role="status"
        aria-label={t('Loading records', 'Memuat data')}
        className="space-y-3 rounded-xl border bg-card p-4"
      >
        <Skeleton className="h-11 w-full" />
        {Array.from({ length: 5 }, (_, i) => (
          <div className="flex items-center gap-3" key={i}>
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="h-4 min-w-0 flex-1" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </section>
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
  placeholder,
}: {
  id: string
  label: string
  value: string
  choices: readonly AccessChoice[]
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        disabled={disabled || choices.length === 0}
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
          aria-describedby={
            !disabled && choices.length === 0 ? id + '-empty' : undefined
          }
        >
          <SelectValue placeholder={placeholder ?? t('Select…', 'Pilih…')} />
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
      {!disabled && choices.length === 0 && (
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
