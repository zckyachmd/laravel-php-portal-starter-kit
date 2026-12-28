import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  BookOpen,
  ChevronDown,
  ChevronsUpDown,
  Layers,
  Menu,
  Moon,
  PanelLeft,
  Search,
  Sun,
  Check,
  type LucideIcon,
} from 'lucide-react'
import type { ThemeMode } from '@/lib/theme-context'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'
import { PortalCommand } from './portal-command'
import { Button } from '@/components/ui/button'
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

export interface PortalNavItem {
  id: string
  label: string
  icon: LucideIcon
  children?: readonly PortalNavItem[]
}
export interface PortalNavGroup {
  label: string
  items: readonly PortalNavItem[]
}
export interface PortalWorkspace {
  id: string
  name: string
  initials: string
}
export interface PortalNotice {
  id: string
  title: string
  description: string
  time: string
  unread: boolean
  onOpen: () => void
}
interface PortalShellProps {
  brand: { title: string; tagline: string; mark?: ReactNode }
  groups: readonly PortalNavGroup[]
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
  guide?: { label: string; onOpen: () => void; active: boolean }
  account: {
    name: string
    initials: string
    actions: ReadonlyArray<{ label: string; onSelect: () => void }>
  }
  notices?: readonly PortalNotice[]
  translate?: (en: string, id: string) => string
  topbarControls?: ReactNode
  onAppearanceChange?: (theme: ThemeMode, origin: HTMLElement) => void
  appearanceDisabled?: boolean
  footer: ReactNode
  children: ReactNode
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
    active === item.id || !!item.children?.some((child) => child.id === active)
  const ItemIcon = item.icon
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
        <ItemIcon size={17} aria-hidden="true" />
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
              <ItemIcon size={17} aria-hidden="true" />
              <span className="portal-nav-label" aria-hidden="true">
                {item.label}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start" className="min-w-44">
            <DropdownMenuLabel>{item.label}</DropdownMenuLabel>
            {item.children.map((child) => (
              <DropdownMenuItem
                key={child.id}
                onSelect={() => onNavigate(child.id)}
              >
                <child.icon />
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
            <ItemIcon size={17} aria-hidden="true" />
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

function Sidebar({
  brand,
  groups,
  active,
  onNavigate,
  workspace,
  guide,
  translate,
  compact,
}: Pick<
  PortalShellProps,
  | 'brand'
  | 'groups'
  | 'active'
  | 'onNavigate'
  | 'workspace'
  | 'guide'
  | 'translate'
> & { compact: boolean }) {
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
      <nav
        className="portal-nav"
        aria-label={t('Workspace navigation', 'Navigasi ruang kerja')}
      >
        {groups.map((group) => (
          <section
            className="portal-nav-group"
            aria-label={group.label}
            key={group.label}
          >
            <p className="portal-nav-group-label">{group.label}</p>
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
        ))}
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
          {workspace && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="portal-workspace"
                  aria-label={'Switch team: ' + workspace.selected.name}
                >
                  <span className="portal-team-mark">
                    {workspace.selected.initials}
                  </span>
                  <span className="portal-workspace-copy">
                    <strong>{workspace.selected.name}</strong>
                    <small>Team workspace</small>
                  </span>
                  <ChevronsUpDown
                    size={15}
                    className="portal-workspace-chevron"
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side={compact ? 'right' : 'top'}
                align="start"
                className="min-w-52"
              >
                <DropdownMenuLabel>Switch team</DropdownMenuLabel>
                {workspace.options.map((team) => (
                  <DropdownMenuItem
                    key={team.id}
                    onSelect={() => workspace.onChange(team.id)}
                  >
                    <span className="portal-team-mark">{team.initials}</span>
                    {team.name}
                    {team.id === workspace.selected.id && (
                      <Check className="ml-auto" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  )
}

function NotificationMenu({ notices }: { notices: readonly PortalNotice[] }) {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [open, setOpen] = useState(false)
  const count = notices.filter((notice) => notice.unread).length
  const visible = unreadOnly
    ? notices.filter((notice) => notice.unread)
    : notices
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            count ? 'Notifications, ' + count + ' unread' : 'Notifications'
          }
        >
          <Bell aria-hidden="true" />
          {count > 0 && (
            <span className="portal-notification-count" aria-hidden="true">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="portal-inbox w-[min(23rem,calc(100vw-1.5rem))] p-0"
      >
        <h2 className="px-4 pt-4 text-base font-semibold">Notifications</h2>
        <div
          className="portal-inbox-tabs"
          role="group"
          aria-label="Notification filter"
        >
          {[false, true].map((value) => (
            <button
              type="button"
              key={String(value)}

              aria-pressed={unreadOnly === value}
              onClick={() => setUnreadOnly(value)}
            >
              {value ? 'Unread' : 'All'}
              {value && count > 0 ? ' (' + count + ')' : ''}
            </button>
          ))}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {visible.length ? (
            visible.map((notice) => (
              <button
                type="button"
                className="portal-inbox-row"
                key={notice.id}
                onClick={() => {
                  setOpen(false)
                  notice.onOpen()
                }}
              >
                <span
                  className={cn(
                    'portal-notice-dot',
                    !notice.unread && 'invisible',
                  )}
                  aria-label={notice.unread ? 'Unread' : undefined}
                />
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm font-medium">
                    {notice.title}
                  </strong>
                  <span className="block text-xs text-muted-foreground">
                    {notice.description}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {notice.time}
                  </span>
                </span>
              </button>
            ))
          ) : (
            <div className="px-5 py-9 text-center">
              <Bell
                className="mx-auto mb-3 size-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm font-medium">
                {unreadOnly ? 'You’re all caught up' : 'No notifications yet'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                New updates will appear here.
              </p>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function PortalShell(props: PortalShellProps) {
  const t = props.translate ?? ((en: string) => en)
  const [internalCompact, setInternalCompact] = useState(false)
  const compact = props.sidebarCollapsed ?? internalCompact
  function setCompact(next: boolean) {
    if (props.sidebarCollapsed === undefined) setInternalCompact(next)
    props.onSidebarCollapsedChange?.(next)
  }
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const { resolvedTheme, setTheme } = useTheme()
  const allItems = props.groups.flatMap((group) =>
    group.items.flatMap((item) =>
      item.children?.length ? [...item.children] : [item],
    ),
  )
  const current = allItems.find((item) => item.id === props.active)
  const activeLabel =
    props.breadcrumbLabel ??
    (props.guide?.active
      ? props.guide.label
      : (current?.label ?? t('Workspace', 'Ruang kerja')))
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  function navigate(id: string) {
    setMobileOpen(false)
    setSearchOpen(false)
    props.onNavigate(id)
  }
  return (
    <div className={cn('portal-shell', compact && 'portal-shell-compact')}>
      <aside className="portal-sidebar">
        <Sidebar {...props} compact={compact} />
      </aside>
      <div className="portal-workspace-panel">
        <header className="portal-topbar">
          <div className="portal-topbar-leading flex min-w-0 items-center gap-2">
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
                className="portal-mobile-nav !w-full max-w-[min(22rem,100vw)] !gap-0 !p-0"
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
                  onNavigate={navigate}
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
            <Button
              variant="outline"
              size="sm"
              className="portal-command-trigger"
              ref={searchTrigger}
              onClick={() => setSearchOpen(true)}
              aria-label={t('Search commands', 'Cari perintah')}
            >
              <Search aria-hidden="true" />
              <span>{t('Search commands', 'Cari perintah')}</span>
              <kbd>⌘ K</kbd>
            </Button>
            {props.topbarControls}
            <Button
              variant="ghost"
              size="icon"
              className="portal-appearance-trigger"
              aria-label={
                resolvedTheme === 'dark'
                  ? t('Switch to light appearance', 'Gunakan tampilan terang')
                  : t('Switch to dark appearance', 'Gunakan tampilan gelap')
              }
              disabled={props.appearanceDisabled}
              onClick={(event) => {
                const next = resolvedTheme === 'dark' ? 'light' : 'dark'
                if (props.onAppearanceChange)
                  props.onAppearanceChange(next, event.currentTarget)
                else revealAppearance(event.currentTarget, () => setTheme(next))
              }}
            >
              {resolvedTheme === 'dark' ? (
                <Sun aria-hidden="true" />
              ) : (
                <Moon aria-hidden="true" />
              )}
            </Button>
            {props.notices && <NotificationMenu notices={props.notices} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    t('Account menu: ', 'Menu akun: ') + props.account.name
                  }
                >
                  <span className="portal-account-avatar">
                    {props.account.initials}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuLabel>{props.account.name}</DropdownMenuLabel>
                {props.account.actions.map((action) => (
                  <DropdownMenuItem
                    key={action.label}
                    onSelect={action.onSelect}
                  >
                    {action.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="portal-main">{props.children}</main>
        <footer className="portal-content-footer">{props.footer}</footer>
      </div>
      <PortalCommand
        open={searchOpen}
        onOpenChange={setSearchOpen}
        groups={props.commandGroups ?? props.groups}
        onNavigate={navigate}
        guide={props.guide}
        translate={props.translate}
        triggerRef={searchTrigger}
      />
    </div>
  )
}
