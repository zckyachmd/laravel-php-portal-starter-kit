import { TeamGlyph } from './team-icon'
import type { ReactNode, Ref } from 'react'
import {
  Fragment,
  useCallback,
  useImperativeHandle,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  Bell,
  BookOpen,
  ChevronDown,
  ChevronsUpDown,
  Layers,
  Menu,
  Moon,
  PanelLeft,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Sun,
  Check,
  CheckCheck,
  CircleAlert,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { ThemeMode } from '@/lib/theme-context'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'
import { PortalCommand } from './portal-command'
import {
  bareShortcut,
  contextSearchTarget,
  escapeMatchesNativeFullscreenExit,
  globalShortcutId,
  hasOwnedLayer,
  isEditableShortcutTarget,
  isPaletteShortcut,
  shortcutModifier,
  type ShellCommand,
} from './keyboard-shortcuts'
import { notifyPortal } from './notify-portal'
import { PageActionDockHostContext } from './page-action-dock-state'
import { NavigationIcon } from './navigation-icon'
import { SidebarNavigationLoading } from './sidebar-navigation-loading'
import { showMarkAllAsRead } from './notification-menu-state'
import {
  PortalNotificationItem,
  PortalNotificationSkeleton,
} from './portal-notification-item'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'

export interface PortalNavItem {
  id: string
  label: string
  icon: LucideIcon
  iconKey?: string
  children?: readonly PortalNavItem[]
}
export interface PortalNavGroup {
  id?: string
  label: string
  items: readonly PortalNavItem[]
}
export interface PortalWorkspace {
  id: string
  name: string
  initials: string
  iconKey?: string | null
  subtitle?: string
  kind?: 'console' | 'team'
}
export interface PortalNotice {
  id: string
  title: string
  description: string
  time: string
  timeLabel?: string
  dateTime?: string
  statusLabel?: string
  contextLabel?: string
  severity?: 'success' | 'info' | 'warning'
  icon?: LucideIcon
  unread: boolean
  onOpen: () => void | Promise<boolean>
  actionLabel?: string
  actionDisabled?: boolean
}
export interface PortalInbox {
  items: readonly PortalNotice[]
  unreadCount?: number
  unreadOnly: boolean
  onFilterChange: (unread: boolean) => void
  onOpen: () => void
  onClose?: () => void
  pending: boolean
  failed: boolean
  busy: boolean
  onRetry: () => void
  onMarkAll: () => void
  hasMore: boolean
  onLoadMore: () => void
}
interface PortalShellProps {
  brand: { title: string; tagline: string; mark?: ReactNode }
  groups: readonly PortalNavGroup[]
  navigationPending?: boolean
  active: string
  breadcrumbRoot?: string
  breadcrumbLabel?: string
  commandGroups?: readonly PortalNavGroup[]
  sidebarCollapsed?: boolean
  onSidebarCollapsedChange?: (collapsed: boolean) => void
  onNavigate: (id: string) => void
  workspace?: {
    selected: PortalWorkspace
    options: readonly PortalWorkspace[]
    onChange: (id: string) => void
  }
  guide?: {
    label: string
    onOpen: () => void
    onKeyboardShortcuts?: () => void
    active: boolean
  }
  shortcutAccountId?: string
  account: {
    name: string
    initials: string
    avatar?: ReactNode
    actions: ReadonlyArray<{
      label: string
      icon?: LucideIcon
      danger?: boolean
      onSelect: () => void
    }>
  }
  notices?: readonly PortalNotice[]
  inbox?: PortalInbox
  notificationControls?: ReactNode
  onNotificationSettings?: () => void
  notificationOpenRequest?: number
  translate?: (en: string, id: string) => string
  topbarControls?: ReactNode
  floatingAccessory?: (visible: boolean) => ReactNode
  onAppearanceChange?: (theme: ThemeMode, origin: HTMLElement) => void
  appearanceDisabled?: boolean
  appearanceHidden?: boolean
  footer: ReactNode
  children: ReactNode
}

function navLeaves(
  items: readonly PortalNavItem[],
  prefix = '',
): PortalNavItem[] {
  return items.flatMap((item) =>
    item.children?.length
      ? navLeaves(item.children, prefix + item.label + ' / ')
      : [{ ...item, label: prefix + item.label }],
  )
}

function NavItem({
  item,
  active,
  compact,
  onNavigate,
}: {
  item: PortalNavItem
  active: string
  compact: boolean
  onNavigate: (id: string) => void
}) {
  const [expanded, setExpanded] = useState<boolean | null>(null)
  const selected =
    active === item.id ||
    (!!item.children &&
      navLeaves(item.children).some((child) => child.id === active))
  if (!item.children?.length) {
    return (
      <button
        type="button"
        title={compact ? item.label : undefined}
        aria-label={item.label}
        aria-current={selected ? 'page' : undefined}
        className="portal-nav-item"
        onClick={() => onNavigate(item.id)}
      >
        <NavigationIcon iconKey={item.iconKey} fallback={item.icon} size={17} />
        <span className="portal-nav-label" aria-hidden="true">
          {item.label}
        </span>
      </button>
    )
  }
  return (
    <Collapsible
      open={!compact && (expanded ?? selected)}
      onOpenChange={setExpanded}
    >
      {compact ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={cn(
                'portal-nav-item',
                selected && 'portal-nav-parent-active',
              )}
              title={item.label}
              aria-label={item.label}
            >
              <NavigationIcon
                iconKey={item.iconKey}
                fallback={item.icon}
                size={17}
              />
              <span className="portal-nav-label" aria-hidden="true">
                {item.label}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start" className="min-w-44">
            <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
            {navLeaves(item.children).map((child) => (
              <DropdownMenuItem
                key={child.id}
                onSelect={() => onNavigate(child.id)}
              >
                <NavigationIcon iconKey={child.iconKey} fallback={child.icon} />
                {child.label}
                {active === child.id && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <CollapsibleTrigger asChild>
          <button
            type="button"
            aria-label={item.label}
            className={cn(
              'portal-nav-item',
              selected && 'portal-nav-parent-active',
            )}
          >
            <NavigationIcon
              iconKey={item.iconKey}
              fallback={item.icon}
              size={17}
            />
            <span className="portal-nav-label" aria-hidden="true">
              {item.label}
            </span>
            <ChevronDown
              className={cn(
                'portal-nav-chevron ml-auto size-3.5 transition-transform',
                (expanded ?? selected) && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </button>
        </CollapsibleTrigger>
      )}
      <CollapsibleContent className="portal-subnav-motion">
        <div className="portal-subnav">
          {item.children.map((child) => (
            <NavItem
              key={child.id}
              item={child}
              active={active}
              compact={false}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function BrandLine({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const line = ref.current
    const inner = line?.firstElementChild
    if (!line || !(inner instanceof HTMLElement)) return
    const measure = () => {
      const delta = inner.scrollWidth - line.clientWidth
      line.dataset.overflow = String(delta > 1)
      line.style.setProperty(
        '--portal-brand-offset',
        `-${Math.max(0, delta)}px`,
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(line)
    measure()
    return () => observer.disconnect()
  }, [value])
  return (
    <span className="portal-brand-line" ref={ref}>
      <span>{value}</span>
    </span>
  )
}

function WorkspaceSelector({
  workspace,
  compact,
  translate: t,
}: {
  workspace: NonNullable<PortalShellProps['workspace']>
  compact: boolean
  translate: NonNullable<PortalShellProps['translate']>
}) {
  const mobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { selected, options, onChange } = workspace
  const hasTeams = options.some((team) => team.kind !== 'console')
  const label = t('Switch context', 'Ganti konteks')
  const filtered = options.filter(
    (team) =>
      team.kind !== 'console' &&
      (team.name + ' ' + (team.subtitle ?? ''))
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  )
  const content = (
    <>
      <span className="portal-team-mark">
        {selected.kind === 'console' ? (
          <ShieldCheck size={16} aria-hidden />
        ) : (
          <TeamGlyph name={selected.name} icon={selected.iconKey} />
        )}
      </span>
      <span className="portal-workspace-copy">
        <strong title={selected.name}>{selected.name}</strong>
        {selected.kind !== 'console' && (
          <small title={selected.subtitle}>
            {selected.subtitle ?? t('Active team', 'Tim aktif')}
          </small>
        )}
      </span>
    </>
  )
  const changeOpen = (next: boolean) => {
    setOpen(next)
    if (!next) setSearch('')
  }
  function choose(id: string) {
    if (!options.some((o) => o.id === id)) return
    changeOpen(false)
    if (id !== selected.id) onChange(id)
  }
  const trigger = (
    <button
      type="button"
      className="portal-workspace w-full"
      aria-label={label + ': ' + selected.name}
      title={compact ? selected.name : undefined}
    >
      {content}
      <ChevronsUpDown
        size={15}
        className="portal-workspace-chevron"
        aria-hidden="true"
      />
    </button>
  )
  const optionButton = (team: PortalWorkspace) => (
    <button
      key={team.id}
      type="button"
      className={cn(
        'flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
        team.id === selected.id && 'bg-accent/60',
      )}
      aria-label={team.name + (team.subtitle ? ' · ' + team.subtitle : '')}
      aria-current={team.id === selected.id ? 'true' : undefined}
      onClick={() => choose(team.id)}
    >
      <span className="portal-team-mark">
        {team.kind === 'console' ? (
          <ShieldCheck size={16} aria-hidden />
        ) : (
          <TeamGlyph name={team.name} icon={team.iconKey} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium" title={team.name}>
          {team.name}
        </span>
        {team.subtitle && (
          <span
            className="block truncate text-xs text-muted-foreground"
            title={team.subtitle}
          >
            {team.subtitle}
          </span>
        )}
      </span>
      {team.id === selected.id && (
        <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
      )}
    </button>
  )
  const consoleOption = options.find((team) => team.kind === 'console')
  const choices = (
    <div className="min-h-0">
      {hasTeams && (
        <div className="relative mb-2">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 pl-9"
            placeholder={t('Filter teams…', 'Filter tim…')}
            aria-label={t('Filter teams', 'Filter tim')}
          />
        </div>
      )}
      {consoleOption && (
        <div className="mb-2 border-b pb-2">
          <p className="px-2 py-1 text-xs font-medium text-muted-foreground">
            {t('Console', 'Konsol')}
          </p>
          {optionButton(consoleOption)}
        </div>
      )}
      <p className="px-2 py-1 text-xs font-medium text-muted-foreground">
        {t('Teams', 'Tim')}
      </p>
      <div className="max-h-[min(45dvh,320px)] overflow-auto space-y-0.5">
        {filtered.map(optionButton)}
        {!filtered.length && (
          <p role="status" className="p-3 text-sm text-muted-foreground">
            {hasTeams
              ? t('No matching teams', 'Tidak ada tim yang cocok')
              : t(
                  'No eligible team workspaces',
                  'Tidak ada ruang kerja tim yang tersedia',
                )}
          </p>
        )}
      </div>
    </div>
  )
  if (mobile)
    return (
      <Drawer open={open} onOpenChange={changeOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent
          className="!inset-x-2.5 !bottom-2.5 !rounded-inspector !max-h-[78dvh] !overflow-hidden"
          showHandle
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <DrawerTitle>{label}</DrawerTitle>
            <DrawerClose asChild>
              <Button variant="ghost" className="min-h-11">
                {t('Cancel', 'Batal')}
              </Button>
            </DrawerClose>
          </div>
          <DrawerDescription className="sr-only">
            {t(
              'Choose one of your eligible team workspaces.',
              'Pilih salah satu ruang kerja tim yang memenuhi syarat.',
            )}
          </DrawerDescription>
          <DrawerBody className="p-3 pb-4">{choices}</DrawerBody>
        </DrawerContent>
      </Drawer>
    )
  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        side={compact ? 'right' : 'top'}
        align="start"
        className="w-[260px] max-w-[calc(100vw-24px)] p-2.5"
        aria-label={label}
      >
        {choices}
      </PopoverContent>
    </Popover>
  )
}

function Sidebar({
  brand,
  groups,
  navigationPending = false,
  active,
  onNavigate,
  workspace,
  guide,
  translate,
  compact,
  onSearch,
  searchRef,
  shortcutHint,
}: Pick<
  PortalShellProps,
  | 'brand'
  | 'groups'
  | 'navigationPending'
  | 'active'
  | 'onNavigate'
  | 'workspace'
  | 'guide'
  | 'translate'
> & {
  compact: boolean
  onSearch: () => void
  searchRef?: Ref<HTMLButtonElement>
  shortcutHint?: string
}) {
  const t = translate ?? ((en: string) => en)
  return (
    <div
      className={cn(
        'portal-sidebar-inner',
        compact && 'portal-sidebar-compact',
      )}
    >
      <div className="portal-brand" title={brand.title + ' — ' + brand.tagline}>
        <span className="portal-brand-mark">
          {brand.mark ?? <Layers size={19} aria-hidden="true" />}
        </span>
        <div className="portal-brand-copy">
          <strong>
            <BrandLine value={brand.title} />
          </strong>
          <span>
            <BrandLine value={brand.tagline} />
          </span>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="portal-sidebar-command"
        ref={searchRef}
        onClick={onSearch}
        aria-label={t('Search commands', 'Cari perintah')}
        aria-keyshortcuts={
          shortcutHint
            ? shortcutHint === '⌘'
              ? 'Meta+K'
              : 'Control+K'
            : undefined
        }
        title={compact ? t('Search commands', 'Cari perintah') : undefined}
      >
        <Search aria-hidden="true" />
        <span>{t('Search commands', 'Cari perintah')}</span>
        {shortcutHint && <kbd>{shortcutHint} K</kbd>}
      </Button>
      <nav
        className="portal-nav"
        aria-label={t('Workspace navigation', 'Navigasi ruang kerja')}
        aria-busy={navigationPending || undefined}
      >
        {navigationPending ? (
          <SidebarNavigationLoading
            compact={compact}
            label={t('Loading navigation', 'Memuat navigasi')}
          />
        ) : (
          groups.map((group) => (
            <section
              className="portal-nav-group"
              aria-label={group.label || undefined}
              key={group.id ?? group.label}
            >
              {group.label && (
                <p className="portal-nav-group-label">{group.label}</p>
              )}
              {group.items.map((item) => (
                <NavItem
                  key={item.id}
                  item={item}
                  active={active}
                  compact={compact}
                  onNavigate={onNavigate}
                />
              ))}
            </section>
          ))
        )}
      </nav>
      {(guide || workspace) && (
        <div className="portal-sidebar-footer">
          {guide && (
            <button
              type="button"
              className="portal-nav-item"
              title={compact ? guide.label : undefined}
              aria-label={guide.label}
              aria-current={guide.active ? 'page' : undefined}
              onClick={guide.onOpen}
            >
              <BookOpen size={17} aria-hidden="true" />
              <span className="portal-nav-label" aria-hidden="true">
                {guide.label}
              </span>
            </button>
          )}
          {workspace && workspace.options.length > 1 && (
            <WorkspaceSelector
              workspace={workspace}
              compact={compact}
              translate={t}
            />
          )}
        </div>
      )}
    </div>
  )
}

function NotificationMenu({
  notices = [],
  inbox,
  controls,
  onSettings,
  translate,
  controlRef,
  openRequest = 0,
}: {
  notices?: readonly PortalNotice[]
  inbox?: PortalInbox
  controls?: ReactNode
  onSettings?: () => void
  translate?: PortalShellProps['translate']
  controlRef?: Ref<{ open: () => void }>
  openRequest?: number
}) {
  const t = translate ?? ((en: string) => en)
  const [previewUnreadOnly, setPreviewUnreadOnly] = useState(false)
  const [open, setOpen] = useState(false)
  const openingNotice = useRef<string | null>(null)
  const menuGeneration = useRef(0)
  const [noticePending, setNoticePending] = useState<string | null>(null)
  const [controlsReadyOnOpen, setControlsReadyOnOpen] = useState(false)
  const visibleControls = controlsReadyOnOpen ? controls : null
  const focusedEnable = useRef(false)
  const unreadOnly = inbox?.unreadOnly ?? previewUnreadOnly
  const count = inbox
    ? inbox.unreadCount
    : notices.filter((notice) => notice.unread).length
  const visible =
    inbox?.items ??
    (unreadOnly ? notices.filter((notice) => notice.unread) : notices)
  const mobile = useIsMobile()
  const [expanded, setExpanded] = useState(false)
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight)
  const handleDragged = useRef(false)
  const focusedMarkAll = useRef(false)
  const activeFilter = useRef<HTMLButtonElement>(null)
  const showMarkAll = showMarkAllAsRead(inbox)
  useLayoutEffect(() => {
    if (!open) focusedEnable.current = false
    else if (!visibleControls && focusedEnable.current) {
      focusedEnable.current = false
      if (document.activeElement === document.body)
        activeFilter.current?.focus({ preventScroll: true })
    }
  }, [open, visibleControls])
  useLayoutEffect(() => {
    if (!open) {
      focusedMarkAll.current = false
      return
    }
    if (showMarkAll) return
    const restore = focusedMarkAll.current
    focusedMarkAll.current = false
    // If the focused action disappears after a read, keep keyboard focus
    // inside the still-open notification surface, without stealing it.
    if (restore && document.activeElement === document.body)
      activeFilter.current?.focus({ preventScroll: true })
  }, [open, showMarkAll])
  useEffect(() => {
    const resize = () => setViewportHeight(window.innerHeight)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const compactSnap = Math.min(
    0.58,
    Math.min(
      460,
      Math.max(
        360,
        150 +
          (controlsReadyOnOpen ? 48 : 0) +
          visible.length * 84 +
          (inbox?.hasMore ? 52 : 0) +
          (inbox?.failed ? 80 : 0),
      ),
    ) / Math.max(1, viewportHeight),
  )
  const snapPoints = useMemo(() => [compactSnap, 0.92], [compactSnap])
  function changeOpen(next: boolean) {
    menuGeneration.current++
    setOpen(next)
    if (next) {
      setControlsReadyOnOpen(Boolean(controls))
      setExpanded(false)
      inbox?.onOpen()
    } else inbox?.onClose?.()
  }
  const lastOpenRequest = useRef(0)
  const openRequested = useEffectEvent(() => {
    if (!open) changeOpen(true)
  })
  useEffect(() => {
    if (openRequest > lastOpenRequest.current) {
      lastOpenRequest.current = openRequest
      openRequested()
    }
  }, [openRequest])
  useImperativeHandle(controlRef, () => ({
    open: () => {
      if (!open) changeOpen(true)
    },
  }))
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      className="portal-inbox-trigger relative"
      aria-label={
        t('Notifications', 'Notifikasi') +
        (count ? ', ' + count + ' ' + t('unread', 'belum dibaca') : '')
      }
    >
      <Bell aria-hidden="true" />
      {!!count && (
        <span className="portal-notification-count" aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Button>
  )
  const header = (
    <>
      <div className="portal-inbox-heading">
        {mobile ? (
          <DrawerTitle className="portal-inbox-drawer-title">
            {t('Notifications', 'Notifikasi')}
          </DrawerTitle>
        ) : (
          <h2 className="text-sm font-semibold">
            {t('Notifications', 'Notifikasi')}
          </h2>
        )}
        {inbox && showMarkAll && (
          <Button
            size="sm"
            variant="text"
            className="portal-inbox-mark ml-auto"
            aria-label={t('Mark all as read', 'Tandai semua dibaca')}
            disabled={inbox.busy}
            onFocus={() => {
              focusedMarkAll.current = true
            }}
            onBlur={(event) => {
              if (event.relatedTarget) focusedMarkAll.current = false
            }}
            onClick={() => {
              focusedMarkAll.current = true
              inbox.onMarkAll()
            }}
          >
            {mobile ? (
              <CheckCheck aria-hidden="true" />
            ) : (
              t('Mark all as read', 'Tandai semua dibaca')
            )}
          </Button>
        )}
        {onSettings && (
          <Button
            variant="text"
            size="icon"
            className="portal-inbox-settings text-muted-foreground shrink-0"
            aria-label={t('Notification preferences', 'Preferensi notifikasi')}
            title={t('Notification preferences', 'Preferensi notifikasi')}
            onClick={() => {
              setOpen(false)
              onSettings()
            }}
          >
            <Settings aria-hidden="true" />
          </Button>
        )}
        {mobile && (
          <DrawerClose asChild>
            <Button
              variant="ghost"
              size="icon"
              className="portal-inbox-close"
              aria-label={t('Close notifications', 'Tutup notifikasi')}
            >
              <X aria-hidden="true" />
            </Button>
          </DrawerClose>
        )}
      </div>
      <div
        className="portal-inbox-tabs"
        role="group"
        aria-label={t('Notification filter', 'Filter notifikasi')}
      >
        {[false, true].map((value) => (
          <button
            type="button"
            key={String(value)}
            ref={unreadOnly === value ? activeFilter : undefined}
            aria-pressed={unreadOnly === value}
            onClick={() =>
              inbox ? inbox.onFilterChange(value) : setPreviewUnreadOnly(value)
            }
          >
            {value ? t('Unread', 'Belum dibaca') : t('All', 'Semua')}
            {value && !!count ? ' (' + count + ')' : ''}
          </button>
        ))}
      </div>
    </>
  )
  const enableFooter = visibleControls && (
    <div
      className="portal-inbox-enable-footer shrink-0"
      onFocusCapture={(event) => {
        focusedEnable.current = (event.target as HTMLElement).matches(
          ':focus-visible',
        )
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget) focusedEnable.current = false
      }}
    >
      {visibleControls}
    </div>
  )
  const items = (
    <>
      {inbox?.failed && (
        <div
          role="alert"
          className={cn(
            visible.length
              ? 'portal-inbox-refresh-error'
              : 'portal-inbox-empty space-y-3',
          )}
        >
          <CircleAlert
            className={cn(
              'size-5 text-muted-foreground shrink-0',
              !visible.length && 'mx-auto',
            )}
            aria-hidden="true"
          />
          <p className="text-sm font-medium">
            {t('Could not load notifications', 'Notifikasi gagal dimuat.')}
          </p>
          <Button variant="outline" size="sm" onClick={inbox.onRetry}>
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      )}
      {inbox?.pending && !inbox.failed && !visible.length ? (
        <div
          role="status"
          aria-label={t('Loading notifications', 'Memuat notifikasi')}
        >
          {[0, 1, 2].map((i) => (
            <PortalNotificationSkeleton key={i} />
          ))}
        </div>
      ) : visible.length ? (
        visible.map((notice) => (
          <PortalNotificationItem
            key={notice.id}
            notice={notice}
            disabled={
              !!(inbox?.busy || noticePending !== null || notice.actionDisabled)
            }
            pending={noticePending === notice.id}
            unreadLabel={t('Unread', 'Belum dibaca')}
            pendingLabel={t('Opening notification', 'Membuka notifikasi')}
            onOpen={() => {
              if (
                openingNotice.current !== null ||
                inbox?.busy ||
                notice.actionDisabled
              )
                return
              openingNotice.current = notice.id
              setNoticePending(notice.id)
              const generation = menuGeneration.current
              void Promise.resolve()
                .then<boolean | void>(() => notice.onOpen())
                .then((result) => {
                  if (result !== false && menuGeneration.current === generation)
                    changeOpen(false)
                })
                .catch(() => {
                  if (menuGeneration.current === generation)
                    notifyPortal({
                      title: t(
                        'Could not open notification',
                        'Notifikasi gagal dibuka',
                      ),
                      variant: 'error',
                      operationId: 'portal.notification.open',
                      dismissLabel: t(
                        'Dismiss notification',
                        'Tutup notifikasi',
                      ),
                    })
                })
                .finally(() => {
                  openingNotice.current = null
                  setNoticePending(null)
                })
            }}
          />
        ))
      ) : (
        !inbox?.failed && (
          <div className="portal-inbox-empty">
            <span className="portal-inbox-event-icon mx-auto mb-3">
              {unreadOnly ? (
                <CheckCheck aria-hidden="true" />
              ) : (
                <Bell aria-hidden="true" />
              )}
            </span>
            <p className="text-sm font-medium">
              {unreadOnly
                ? t('You’re all caught up', 'Semua sudah dibaca')
                : t('No notifications yet', 'Belum ada notifikasi')}
            </p>
          </div>
        )
      )}
      {inbox?.hasMore && !inbox.failed && (
        <div className="border-t p-2 text-center">
          <Button
            size="sm"
            variant="text"
            disabled={inbox.busy}
            onClick={inbox.onLoadMore}
          >
            {t('Load more', 'Muat lainnya')}
          </Button>
        </div>
      )}
    </>
  )
  if (mobile) {
    return (
      <Drawer
        open={open}
        onOpenChange={changeOpen}
        autoFocus
        handleOnly
        snapPoints={snapPoints}
        activeSnapPoint={expanded ? 0.92 : compactSnap}
        setActiveSnapPoint={(point) => setExpanded(point === 0.92)}
        fadeFromIndex={0}
        snapToSequentialPoint
        onDrag={() => {
          handleDragged.current = true
        }}
      >
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="portal-inbox-drawer" showHandle={false}>
          <div className="portal-inbox-snap-surface" data-expanded={expanded}>
            <DrawerDescription className="sr-only">
              {t(
                'Account updates and unread notifications.',
                'Pembaruan akun dan notifikasi belum dibaca.',
              )}
            </DrawerDescription>
            <DrawerHandle
              preventCycle
              role="button"
              tabIndex={0}
              aria-hidden={false}
              aria-label={
                expanded
                  ? t('Collapse notifications', 'Ciutkan notifikasi')
                  : t('Expand notifications', 'Perluas notifikasi')
              }
              aria-expanded={expanded}
              className="portal-inbox-snap-handle"
              onPointerDownCapture={() => {
                handleDragged.current = false
              }}
              onClick={() => {
                if (!handleDragged.current) setExpanded((value) => !value)
                handleDragged.current = false
              }}
              onKeyDown={(event) => {
                if (!['Enter', ' ', 'ArrowUp', 'ArrowDown'].includes(event.key))
                  return
                event.preventDefault()
                if (event.key === 'ArrowUp') setExpanded(true)
                else if (event.key === 'ArrowDown') setExpanded(false)
                else setExpanded((value) => !value)
              }}
            />
            {header}
            <DrawerBody
              className="portal-inbox-drawer-body"
              aria-busy={inbox?.pending || inbox?.busy}
            >
              {items}
            </DrawerBody>
            {enableFooter}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={7}
        collisionPadding={10}
        className="portal-inbox w-[min(360px,calc(100vw-20px))] p-0"
      >
        {header}
        <div
          className="max-h-[min(360px,65dvh)] overflow-y-auto"
          aria-busy={inbox?.pending || inbox?.busy}
        >
          {items}
        </div>
        {enableFooter}
      </PopoverContent>
    </Popover>
  )
}

export function PortalShell(props: PortalShellProps) {
  const [dockHost, setDockHost] = useState<HTMLDivElement | null>(null)
  const [dockScrollport, setDockScrollport] = useState<HTMLElement | null>(null)
  const subscribeDock = useCallback(
    (notify: () => void) => {
      if (!dockHost) return () => undefined
      const observer = new MutationObserver(notify)
      observer.observe(dockHost, { childList: true })
      return () => observer.disconnect()
    },
    [dockHost],
  )
  const hasDock = useSyncExternalStore(
    subscribeDock,
    () => !!dockHost?.firstElementChild,
    () => false,
  )
  const [stickyDockCount, setStickyDockCount] = useState(0)
  const reportStickyDock = useCallback((active: boolean) => {
    setStickyDockCount((count) => Math.max(0, count + (active ? 1 : -1)))
  }, [])
  const dockContext = useMemo(
    () => ({
      host: dockHost,
      scrollport: dockScrollport,
      reportStickyDock,
    }),
    [dockHost, dockScrollport, reportStickyDock],
  )
  const t = props.translate ?? ((en: string) => en)
  const [internalCompact, setInternalCompact] = useState(false)
  const compact = props.sidebarCollapsed ?? internalCompact
  function setCompact(next: boolean) {
    if (props.sidebarCollapsed === undefined) setInternalCompact(next)
    props.onSidebarCollapsedChange?.(next)
  }
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const appFullscreen = useRef(false)
  const fullscreenExitRequested = useRef(false)
  const lastNativeFullscreenExit = useRef<number | null>(null)
  const [fullscreen, setFullscreen] = useState(
    () => !!document.fullscreenElement,
  )
  const notificationControl = useRef<{ open: () => void }>(null)
  const [tableSearchAvailable, setTableSearchAvailable] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)
  const blockedShortcutEvents = useRef(new WeakSet<KeyboardEvent>())
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const focusTrigger = useRef<HTMLButtonElement>(null)
  const appearanceTrigger = useRef<HTMLButtonElement>(null)
  const focusOrigin = useRef<HTMLElement | null>(null)
  const modifier = shortcutModifier(navigator.platform)
  const preferenceKey = props.shortcutAccountId
    ? 'portal:keyboard-shortcuts:' + props.shortcutAccountId
    : undefined
  function readShortcuts() {
    try {
      return (
        !preferenceKey || localStorage.getItem(preferenceKey) !== 'disabled'
      )
    } catch {
      return true
    }
  }
  const [shortcutsEnabled, setShortcutsEnabled] = useState(readShortcuts)
  function updateShortcuts(enabled: boolean) {
    setShortcutsEnabled(enabled)
    try {
      if (preferenceKey)
        localStorage.setItem(preferenceKey, enabled ? 'enabled' : 'disabled')
    } catch {
      /* Device storage may be unavailable. */
    }
  }
  const searchFields = useCallback(() => {
    return [
      ...(shellRef.current?.querySelectorAll<HTMLInputElement>(
        '.portal-main [data-portal-shortcut-search]',
      ) ?? []),
    ].filter((el) => !el.disabled && !!el.getClientRects().length)
  }, [])
  const openCommand = useCallback(() => {
    setTableSearchAvailable(searchFields().length === 1)
    setSearchOpen(true)
  }, [searchFields])
  const exitFocusMode = useCallback(() => {
    setFocusMode(false)
    requestAnimationFrame(() => {
      const origin = focusOrigin.current
      if (origin?.isConnected && origin.getClientRects().length)
        origin.focus({ preventScroll: true })
      else if (searchTrigger.current?.getClientRects().length)
        searchTrigger.current.focus({ preventScroll: true })
      else shellRef.current?.focus({ preventScroll: true })
    })
  }, [])
  function toggleFocusMode() {
    if (focusMode) {
      exitFocusMode()
      return
    }
    focusOrigin.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setFocusMode(true)
    setMobileOpen(false)
    requestAnimationFrame(() =>
      focusTrigger.current?.focus({ preventScroll: true }),
    )
  }
  useEffect(() => {
    let wasFullscreen = !!document.fullscreenElement
    const sync = (event: Event) => {
      const active = !!document.fullscreenElement
      if (wasFullscreen && !active) {
        if (!fullscreenExitRequested.current)
          lastNativeFullscreenExit.current = event.timeStamp
        fullscreenExitRequested.current = false
        appFullscreen.current = false
      }
      wasFullscreen = active
      setFullscreen(active)
    }
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      if (
        appFullscreen.current &&
        document.fullscreenElement === document.documentElement
      )
        void document.exitFullscreen().catch(() => {})
    }
  }, [])
  const exitAppFullscreen = useCallback(() => {
    fullscreenExitRequested.current = true
    return document.exitFullscreen().catch((error) => {
      fullscreenExitRequested.current = false
      throw error
    })
  }, [])
  function toggleFullscreen() {
    const entering = !document.fullscreenElement
    const request = entering
      ? document.fullscreenEnabled
        ? document.documentElement.requestFullscreen?.()
        : undefined
      : exitAppFullscreen()
    if (request && entering) appFullscreen.current = true
    if (request)
      void request.catch(() => {
        if (!document.fullscreenElement) appFullscreen.current = false
        notifyPortal({
          title: t('Fullscreen is unavailable', 'Layar penuh tidak tersedia'),
          variant: 'info',
          operationId: 'shell.fullscreen',
        })
      })
  }
  function toggleAppearance() {
    const origin = appearanceTrigger.current
    if (!origin || props.appearanceHidden || props.appearanceDisabled) return
    const next = resolvedTheme === 'dark' ? 'light' : 'dark'
    if (props.onAppearanceChange) props.onAppearanceChange(next, origin)
    else revealAppearance(origin, () => setTheme(next))
  }
  function toggleNavigation() {
    if (focusMode) {
      exitFocusMode()
      return
    }
    if (window.matchMedia('(max-width: 1023px)').matches)
      setMobileOpen((value) => !value)
    else setCompact(!compact)
  }

  const { resolvedTheme, setTheme } = useTheme()
  const allItems = props.groups.flatMap((group) => navLeaves(group.items))
  const current = allItems.find((item) => item.id === props.active)
  const activeLabel =
    props.breadcrumbLabel ??
    (props.guide?.active
      ? props.guide.label
      : (current?.label ?? t('Workspace', 'Ruang kerja')))
  const focusTableSearch = useCallback(() => {
    const targets = searchFields()
    if (targets.length === 1) targets[0].focus({ preventScroll: false })
  }, [searchFields])
  const commands: ShellCommand[] = [
    {
      id: 'sidebar',
      label: t('Toggle sidebar', 'Alihkan navigasi'),
      run: toggleNavigation,
      afterClose: true,
    },
    ...(document.fullscreenEnabled || fullscreen
      ? [
          {
            id: 'fullscreen' as const,
            label: fullscreen
              ? t('Exit fullscreen', 'Keluar layar penuh')
              : t('Enter fullscreen', 'Masuk layar penuh'),
            run: toggleFullscreen,
          },
        ]
      : []),
    {
      id: 'focus',
      label: focusMode
        ? t('Exit focus mode', 'Keluar mode fokus')
        : t('Enter focus mode (kiosk)', 'Masuk mode fokus (kiosk)'),
      run: toggleFocusMode,
      afterClose: true,
    },
    ...(!props.appearanceHidden && !props.appearanceDisabled
      ? [
          {
            id: 'appearance' as const,
            label:
              resolvedTheme === 'dark'
                ? t('Switch to light appearance', 'Gunakan tampilan terang')
                : t('Switch to dark appearance', 'Gunakan tampilan gelap'),
            run: toggleAppearance,
          },
        ]
      : []),
    ...(props.notices || props.inbox
      ? [
          {
            id: 'notifications' as const,
            label: t('Open notifications', 'Buka notifikasi'),
            run: () => notificationControl.current?.open(),
            afterClose: true,
          },
        ]
      : []),
    ...(props.guide?.onKeyboardShortcuts
      ? [
          {
            id: 'help' as const,
            label: t('Keyboard shortcuts guide', 'Panduan pintasan keyboard'),
            run: props.guide.onKeyboardShortcuts,
            afterClose: true,
          },
        ]
      : []),
    ...(searchOpen && tableSearchAvailable
      ? [
          {
            id: 'search-table' as const,
            label: t('Search this table', 'Cari pada tabel ini'),
            run: focusTableSearch,
            afterClose: true,
          },
        ]
      : []),
  ]
  const invokeGlobalShortcut = useEffectEvent((id: ShellCommand['id']) => {
    const command = commands.find((item) => item.id === id)
    if (!command) return false
    command.run()
    return true
  })
  useEffect(() => {
    const blocked = blockedShortcutEvents.current
    function capture(event: KeyboardEvent) {
      const layer = hasOwnedLayer(document)
      const editable = isEditableShortcutTarget(event.target)
      if (layer || editable) blocked.add(event)
      if (
        event.key === 'Escape' &&
        escapeMatchesNativeFullscreenExit(
          event.timeStamp,
          lastNativeFullscreenExit.current,
        )
      ) {
        blocked.add(event)
        // Native fullscreen already exited; don't let that same Escape also
        // dismiss an application layer. A later distinct event is not blocked.
        if (layer && !editable && !event.isComposing) {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }
      if (event.key === 'Escape' && event.repeat && layer && !editable) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    function shortcut(event: KeyboardEvent) {
      if (
        blocked.has(event) ||
        !document.hasFocus() ||
        !(
          event.target === document.body ||
          (event.target instanceof Node &&
            shellRef.current?.contains(event.target))
        )
      )
        return
      if (shortcutsEnabled && isPaletteShortcut(event, modifier)) {
        event.preventDefault()
        openCommand()
      } else if (shortcutsEnabled) {
        const id = globalShortcutId(event, modifier)
        if (id && invokeGlobalShortcut(id)) {
          event.preventDefault()
          return
        }
        const target = contextSearchTarget(event, modifier)
        if (target) {
          event.preventDefault()
          target.focus({ preventScroll: false })
          return
        }
      }
      if (
        event.key === 'Escape' &&
        bareShortcut(event) &&
        !hasOwnedLayer(document)
      ) {
        // Native fullscreen Escape need not reach this listener. Never force re-entry.
        if (document.fullscreenElement && appFullscreen.current) {
          event.preventDefault()
          event.stopPropagation()
          void exitAppFullscreen().catch(() => {})
          return
        }
        if (document.fullscreenElement) return
        if (focusMode && !fullscreen) {
          event.preventDefault()
          event.stopPropagation()
          exitFocusMode()
        }
      }
    }
    window.addEventListener('keydown', capture, true)
    window.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('keydown', capture, true)
      window.removeEventListener('keydown', shortcut)
    }
  }, [
    shortcutsEnabled,
    modifier,
    focusMode,
    fullscreen,
    openCommand,
    exitFocusMode,
    exitAppFullscreen,
  ])
  function navigate(id: string) {
    setMobileOpen(false)
    setSearchOpen(false)
    props.onNavigate(id)
  }
  return (
    <div
      ref={shellRef}
      tabIndex={-1}
      className={cn(
        'portal-shell outline-none',
        compact && 'portal-shell-compact',
        focusMode && 'portal-shell-focus',
      )}
    >
      <aside className="portal-sidebar">
        <Sidebar
          {...props}
          compact={compact}
          onSearch={() => openCommand()}
          searchRef={searchTrigger}
          shortcutHint={shortcutsEnabled ? modifier : undefined}
        />
      </aside>
      <div className="portal-workspace-panel">
        <header className="portal-topbar">
          <div className="portal-topbar-leading flex min-w-0 items-center gap-2">
            {focusMode && (
              <Button
                ref={focusTrigger}
                variant="text"
                size="sm"
                className="portal-focus-exit"
                aria-label={t('Exit focus mode', 'Keluar mode fokus')}
                title={t('Exit focus mode', 'Keluar mode fokus')}
                onClick={exitFocusMode}
              >
                <PanelLeftOpen aria-hidden="true" />
                <span>{t('Exit focus', 'Keluar fokus')}</span>
              </Button>
            )}
            {focusMode && (
              <Button
                variant="text"
                size="icon"
                className="portal-focus-search"
                aria-label={t('Search commands', 'Cari perintah')}
                title={t('Search commands', 'Cari perintah')}
                onClick={() => openCommand()}
              >
                <Search aria-hidden />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              className="portal-desktop-toggle"
              onClick={() => setCompact(!compact)}
              aria-label={
                compact
                  ? t('Expand sidebar', 'Perluas sidebar')
                  : t('Collapse sidebar', 'Ciutkan sidebar')
              }
              aria-expanded={!compact}
            >
              <PanelLeft aria-hidden="true" />
            </Button>
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="portal-mobile-toggle"
                  aria-label={t('Open navigation', 'Buka navigasi')}
                >
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="portal-mobile-nav !w-full max-w-[min(20rem,100vw)] !gap-0 !p-0"
              >
                <SheetTitle className="sr-only">
                  {t('Navigation', 'Navigasi')}
                </SheetTitle>
                <SheetDescription className="sr-only">
                  {t('Workspace menu', 'Menu ruang kerja')}
                </SheetDescription>
                <Sidebar
                  {...props}
                  compact={false}
                  onSearch={() => openCommand()}
                  shortcutHint={shortcutsEnabled ? modifier : undefined}
                  onNavigate={navigate}
                  workspace={
                    props.workspace
                      ? {
                          ...props.workspace,
                          onChange: (id) => {
                            setMobileOpen(false)
                            props.workspace?.onChange(id)
                          },
                        }
                      : undefined
                  }
                  guide={
                    props.guide
                      ? {
                          ...props.guide,
                          onOpen: () => {
                            setMobileOpen(false)
                            props.guide?.onOpen()
                          },
                        }
                      : undefined
                  }
                />
              </SheetContent>
            </Sheet>
            <div
              className="portal-mobile-brand"
              title={props.brand.title + ' — ' + props.brand.tagline}
            >
              <span className="portal-brand-mark">
                {props.brand.mark ?? <Layers size={18} aria-hidden="true" />}
              </span>
              <div className="portal-mobile-brand-copy">
                <strong>{props.brand.title}</strong>
                <small>{props.brand.tagline}</small>
              </div>
            </div>
            <nav
              aria-label={t('Breadcrumb', 'Navigasi halaman')}
              className="portal-breadcrumb"
            >
              <span className="portal-breadcrumb-root">
                {props.breadcrumbRoot ?? t('Workspace', 'Ruang kerja')}
              </span>
              <span className="portal-breadcrumb-root" aria-hidden="true">
                /
              </span>
              <span
                aria-current="page"
                className="truncate font-medium text-foreground"
                title={activeLabel}
              >
                {activeLabel}
              </span>
            </nav>
          </div>
          <div className="portal-topbar-actions">
            {props.topbarControls}
            {!props.appearanceHidden && (
              <Button
                variant="ghost"
                size="icon"
                ref={appearanceTrigger}
                className="portal-appearance-trigger"
                aria-label={
                  resolvedTheme === 'dark'
                    ? t('Switch to light appearance', 'Gunakan tampilan terang')
                    : t('Switch to dark appearance', 'Gunakan tampilan gelap')
                }
                disabled={props.appearanceDisabled}
                onClick={toggleAppearance}
              >
                {resolvedTheme === 'dark' ? (
                  <Sun aria-hidden="true" />
                ) : (
                  <Moon aria-hidden="true" />
                )}
              </Button>
            )}
            {(props.notices || props.inbox) && (
              <NotificationMenu
                notices={props.notices}
                inbox={props.inbox}
                controls={props.notificationControls}
                onSettings={props.onNotificationSettings}
                translate={t}
                controlRef={notificationControl}
                openRequest={props.notificationOpenRequest}
              />
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="portal-account-trigger"
                  aria-label={
                    t('Account menu: ', 'Menu akun: ') + props.account.name
                  }
                >
                  <span className="portal-account-avatar">
                    {props.account.avatar ?? props.account.initials}
                  </span>
                  <span className="portal-account-name">
                    {props.account.name}
                  </span>
                  <ChevronDown
                    className="portal-account-chevron"
                    aria-hidden="true"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                className="portal-account-menu w-[204px] max-w-[calc(100vw-20px)] p-1"
              >
                <DropdownMenuLabel className="portal-account-mobile-identity">
                  <span className="portal-account-avatar">
                    {props.account.avatar ?? props.account.initials}
                  </span>
                  <span className="min-w-0 truncate">{props.account.name}</span>
                </DropdownMenuLabel>
                {props.account.actions.map((action) => {
                  const Icon = action.icon
                  return (
                    <Fragment key={action.label}>
                      {action.danger && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        variant={action.danger ? 'destructive' : 'default'}
                        className="portal-account-menu-item"
                        onSelect={action.onSelect}
                      >
                        {Icon && <Icon aria-hidden="true" />}
                        {action.label}
                      </DropdownMenuItem>
                    </Fragment>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <PageActionDockHostContext.Provider value={dockContext}>
          <main
            ref={setDockScrollport}
            className="portal-main"
            data-scroll-restoration-id="portal-content"
          >
            {props.children}
          </main>
        </PageActionDockHostContext.Provider>
        <div ref={setDockHost} className="portal-action-dock-host" />
        <footer className="portal-content-footer">{props.footer}</footer>
      </div>
      {props.floatingAccessory?.(
        !focusMode && !hasDock && stickyDockCount === 0,
      )}
      <PortalCommand
        open={searchOpen}
        onOpenChange={setSearchOpen}
        groups={props.commandGroups ?? props.groups}
        onNavigate={navigate}
        guide={props.guide}
        translate={props.translate}
        triggerRef={focusMode ? focusTrigger : searchTrigger}
        commands={commands}
        modifier={modifier}
        shortcutsEnabled={shortcutsEnabled}
        onShortcutsEnabled={updateShortcuts}
      />
    </div>
  )
}
