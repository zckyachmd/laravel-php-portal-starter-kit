import { PageHeader } from '@/components/shared/page-header'
import {
  RowActionMenuContent,
  RowActionMenuItem,
  RowActionContextContent,
  RowActionContextItem,
} from '@/components/shared/action-menu'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { useRowPrimaryAction } from '@/components/shared/row-primary-action'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, useRef, useState } from 'react'
import './modules-layout.css'
import { usePageFilters } from '@/hooks/use-page-filters'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import { moduleDirectoryFilters } from '@/features/access-management/directory-filter-state'
import {
  SlidersHorizontal,
  Lock,
  Info,
  ArrowUp,
  ArrowDown,
  Ellipsis,
  Eye,
  Power,
  Settings2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AccessToolbar } from '@/features/access-management/components/access-presentation'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from '@/components/ui/tooltip'
import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { useIsMobile } from '@/hooks/use-mobile'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table'
import { AuthError, useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { authorizedNavigationKey } from '@/features/account/api/authorized-navigation'
import { ApiHttpError } from '@/services/api/client'
import {
  getModules,
  saveNavigation,
  type ModuleRegistry,
  type ModuleRecord,
} from '../api/modules-client'
import { NavigationOrganizer } from '../components/navigation-organizer'
import { AddonActivationProofDialog } from '../components/module-addons-panel'
import { useModuleAddons } from '../components/use-module-addons'
import {
  addonCopy,
  filterModuleRows,
  moduleDirectoryRows,
  moduleStatus,
  type ModuleDirectoryRow,
} from '../module-directory'
import { ModuleIconPicker } from '../components/module-icon-picker'
import { ModuleIcon } from '../components/module-icons'
import { canonicalIconName } from '../icon-search'
import { locationLabel, sameTree, type NavNode } from '../navigation-tree'

export function ModulesPage() {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity(),
    id = session.user?.id ?? ''
  const canView = session.capabilities.includes('modules.view')
  const query = useQuery({
    queryKey: ['modules', id, 'registry'],
    queryFn: ({ signal }) => getModules(signal),
    enabled: canView,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  if (!canView || accessDenied(query.error)) return <SettingsError code={403} />
  return (
    <div className="min-w-0 space-y-4">
      {!query.data && (
        <ModulesHeader
          loading={
            query.isPending && session.capabilities.includes('modules.manage')
          }
        />
      )}
      {query.isError && !query.data ? (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <AuthError error={query.error} />
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('Try again', 'Coba lagi')}
          </Button>
        </div>
      ) : !query.data ? (
        <DirectoryLoadingSkeleton
          label={t('Loading modules', 'Memuat modul')}
          filters={2}
          variant="modules"
        />
      ) : (
        <RegistryEditor
          key={
            id +
            ':' +
            String(
              session.capabilities.includes('modules.manage') &&
                query.data.can_manage,
            )
          }
          current={query.data}
          accountId={id}
          canManage={
            session.capabilities.includes('modules.manage') &&
            query.data.can_manage
          }
          authorityReady={query.isSuccess && !query.isFetching}
          refreshError={query.error}
          onReload={async () => {
            const result = await query.refetch()
            if (result.error) throw result.error
            return result.data!
          }}
        />
      )}
    </div>
  )
}
function ModulesHeader({
  onManage,
  manageRef,
  disabled,
  loading = false,
}: {
  loading?: boolean
  onManage?: () => void
  manageRef?: React.Ref<HTMLButtonElement>
  disabled?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <PageHeader
      title={t('Modules', 'Modul')}
      description={t(
        'View application modules, control add-ons, and organize navigation.',
        'Lihat modul aplikasi, atur add-on, dan susun navigasi.',
      )}
      actions={
        loading || onManage ? (
          <>
            {' '}
            {loading && (
              <Skeleton aria-hidden="true" className="h-11 w-full sm:w-44" />
            )}
            {onManage && (
              <Button
                ref={manageRef}
                className="min-h-11 w-full whitespace-nowrap sm:w-auto"
                onClick={onManage}
                disabled={disabled}
              >
                <SlidersHorizontal className="shrink-0" />
                {t('Manage navigation', 'Kelola navigasi')}
              </Button>
            )}{' '}
          </>
        ) : undefined
      }
    />
  )
}
type ModuleAction = {
  label: string
  action: () => void
  disabled?: boolean
  kind: 'activation' | 'settings'
}

function ModuleRowActions({
  label,
  onDetails,
  actions = [],
}: {
  label: string
  onDetails: (trigger: HTMLButtonElement | null) => void
  actions?: ModuleAction[]
}) {
  const { t } = useAuthLanguage()
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          size="icon"
          className="size-11 shrink-0"
          aria-label={t('Actions for ', 'Aksi untuk ') + label}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <RowActionMenuContent>
        <RowActionMenuItem
          label={t('View details', 'Lihat detail')}
          className="min-h-11"
          onSelect={() => onDetails(triggerRef.current)}
        >
          <Eye aria-hidden="true" />
        </RowActionMenuItem>
        {actions.map((action) => (
          <RowActionMenuItem
            key={action.kind}
            label={action.label}
            disabled={action.disabled}
            onSelect={action.action}
          >
            {action.kind === 'activation' ? (
              <Power aria-hidden="true" />
            ) : (
              <Settings2 aria-hidden="true" />
            )}
          </RowActionMenuItem>
        ))}
      </RowActionMenuContent>
    </DropdownMenu>
  )
}
function ModuleInfo({
  label,
  description,
  kind,
}: {
  label: string
  description: string
  kind: 'permission' | 'navigation'
}) {
  const mobile = useIsMobile()
  const trigger = (
    <Button
      variant="text"
      size="icon"
      className="size-11 shrink-0 -my-2.5 -mr-2.5 text-muted-foreground sm:size-7 sm:my-0 sm:mr-0"
      aria-label={label}
      data-module-info={kind}
    >
      <Info className="size-4 shrink-0" aria-hidden="true" />
    </Button>
  )
  if (mobile)
    return (
      <Popover modal>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          role="tooltip"
          data-module-permission-info={kind === 'permission' || undefined}
          data-module-navigation-info={kind === 'navigation' || undefined}
          side="bottom"
          align="end"
          collisionPadding={12}
          className="w-auto max-w-[min(20rem,calc(100vw-2rem))] bg-foreground p-2.5 text-xs text-background"
        >
          {description}
        </PopoverContent>
      </Popover>
    )
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent
          side="bottom"
          collisionPadding={12}
          className="max-w-[min(20rem,calc(100vw-2rem))] whitespace-normal"
        >
          {description}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
function PermissionInfo() {
  const { t } = useAuthLanguage()
  return (
    <ModuleInfo
      kind="permission"
      label={t(
        'About module scope and required permission',
        'Tentang cakupan modul dan izin yang diperlukan',
      )}
      description={t(
        'Scope and permissions are defined by the application and cannot be changed here.',
        'Cakupan dan izin ditentukan aplikasi dan tidak bisa diubah di sini.',
      )}
    />
  )
}
function RegistryEditor({
  current,
  accountId,
  canManage: grantedManage,
  authorityReady,
  refreshError,
  onReload,
}: {
  current: ModuleRegistry
  accountId: string
  canManage: boolean
  authorityReady: boolean
  refreshError: unknown
  onReload: () => Promise<ModuleRegistry>
}) {
  const canManage = grantedManage && authorityReady
  const rowPrimary = useRowPrimaryAction()
  const { t } = useAuthLanguage(),
    qc = useQueryClient(),
    locale = t('en', 'id') as 'en' | 'id'
  const pageFilters = usePageFilters(moduleDirectoryFilters)
  const {
    search,
    availability: filter,
    scope: scopeFilter,
    sort,
  } = pageFilters.value
  const updateFilters = pageFilters.update
  const [mode, setMode] = useState<'list' | 'organizer'>('list'),
    [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<{
      version: number
      baseline: NavNode[]
      tree: NavNode[]
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    [stale, setStale] = useState(false),
    [confirm, setConfirm] = useState<'discard' | 'reload' | null>(null),
    [saved, setSaved] = useState(false)
  const manageRef = useRef<HTMLButtonElement>(null)
  const detailTrigger = useRef<HTMLButtonElement | null>(null)
  const listScroll = useRef(0)
  const tree = draft?.tree ?? current.navigation,
    dirty = draft !== null && !sameTree(draft.baseline, draft.tree),
    conflict = stale || (!!draft && draft.version !== current.version)
  const module = current.modules.find((m) => m.key === selected),
    node = tree.find((n) => n.module_key === selected)
  const editable =
    grantedManage &&
    !!node &&
    !node.locked &&
    module?.availability === 'available'
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) =>
      blocksAccountDraftNavigation(dirty || busy, from.fullPath, next.fullPath),
    enableBeforeUnload: () => dirty || busy,
    withResolver: true,
  })
  const addons = useModuleAddons(
    mode === 'list' &&
      authorityReady &&
      !busy &&
      !dirty &&
      !conflict &&
      !selected,
  )
  const rows = moduleDirectoryRows(current.modules, addons.descriptors)
  const selectedAddon = rows.find(
    (row) => row.key === selected && row.kind === 'addon',
  )
  useEffect(() => {
    if (selected?.startsWith('addon:') && !selectedAddon) {
      queueMicrotask(() =>
        setSelected((previous) => (previous === selected ? null : previous)),
      )
    }
  }, [selected, selectedAddon])
  const label = (m: Pick<ModuleRecord, 'label_en' | 'label_id'>) =>
    locale === 'id' ? m.label_id : m.label_en
  const list = filterModuleRows(
    rows,
    { search, availability: filter, scope: scopeFilter, sort },
    locale,
  )
  const rowActions = (row: ModuleDirectoryRow): ModuleAction[] => {
    if (row.kind !== 'addon') return []
    const model = addons.actions(row.descriptor)
    const actions: ModuleAction[] = []
    if (model.model?.showSwitch)
      actions.push({
        kind: 'activation',
        label:
          row.descriptor.state === 'enabled'
            ? t('Disable', 'Nonaktifkan')
            : t('Enable', 'Aktifkan'),
        action: model.activate,
        disabled: !model.intent,
      })
    if (model.settings)
      actions.push({
        kind: 'settings',
        label: t('Settings', 'Pengaturan'),
        action: model.openSettings,
        disabled: !model.model?.canOpenSettings,
      })
    return actions
  }
  function openFromRow(key: string, row: HTMLElement) {
    openDetails(
      key,
      row.querySelector<HTMLButtonElement>('button[data-module-row-key]'),
    )
  }
  function openDetails(key: string, trigger: HTMLButtonElement | null) {
    if (addons.activation.busy) return
    detailTrigger.current = trigger
    setSelected(key)
  }
  function openOrganizer() {
    listScroll.current =
      document.querySelector('[data-scroll-restoration-id="portal-content"]')
        ?.scrollTop ?? window.scrollY
    setMode('organizer')
    setSaved(false)
    requestAnimationFrame(() => {
      const main = document.querySelector(
        '[data-scroll-restoration-id="portal-content"]',
      )
      if (main && main.scrollHeight > main.clientHeight)
        main.scrollTo({ top: 0 })
      else window.scrollTo({ top: 0 })
      document
        .querySelector<HTMLElement>(
          '[data-module-navigation-workspace] [data-page-header-title]',
        )
        ?.focus({ preventScroll: true })
    })
  }
  function reset() {
    if (mode === 'organizer')
      requestAnimationFrame(() => {
        const main = document.querySelector(
          '[data-scroll-restoration-id="portal-content"]',
        )
        if (main && main.scrollHeight > main.clientHeight)
          main.scrollTo({ top: listScroll.current })
        else window.scrollTo({ top: listScroll.current })
        manageRef.current?.focus({ preventScroll: true })
      })
    setDraft(null)
    setStale(false)
    setError(null)
    setSelected(null)
    setMode('list')
    setConfirm(null)
  }
  function change(next: NavNode[]) {
    if (busy || conflict || !canManage) return
    setDraft((prev) =>
      prev
        ? { ...prev, tree: next }
        : {
            version: current.version,
            baseline: current.navigation,
            tree: next,
          },
    )
    setSaved(false)
    setError(null)
  }
  function patch(patch: Partial<NavNode>) {
    if (node)
      change(tree.map((n) => (n.id === node.id ? { ...n, ...patch } : n)))
  }
  function dismiss() {
    if (busy) return
    if (dirty) setConfirm('discard')
    else reset()
  }
  async function reload() {
    setBusy(true)
    setError(null)
    try {
      await onReload()
      reset()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    if (!draft || !dirty || busy || conflict || !canManage) return
    setBusy(true)
    setError(null)
    try {
      const updated = await saveNavigation(draft.version, draft.tree)
      qc.setQueryData(['modules', accountId, 'registry'], updated)
      await qc.invalidateQueries({
        queryKey: authorizedNavigationKey(accountId),
        exact: true,
      })
      reset()
      setSaved(true)
    } catch (e) {
      setError(e)
      if (e instanceof ApiHttpError && e.status === 409) setStale(true)
    } finally {
      setBusy(false)
    }
  }
  const scope = (m: Pick<ModuleRecord, 'scope'>) =>
    m.scope === 'global'
      ? t('Global', 'Global')
      : m.scope === 'team_shared'
        ? t('Team shared', 'Bersama tim')
        : t('Own', 'Milik sendiri')
  const availability = (m: ModuleRecord | ModuleDirectoryRow) => {
    const status = 'kind' in m ? moduleStatus(m) : m.availability
    return status === 'available'
      ? t('Active', 'Aktif')
      : status === 'inactive'
        ? t('Inactive', 'Nonaktif')
        : t('Unavailable', 'Belum tersedia')
  }
  const availabilityBadge = (row: ModuleDirectoryRow) => (
    <Badge
      variant="outline"
      className={
        moduleStatus(row) === 'available'
          ? 'border-success/40 bg-success/10 text-success'
          : 'text-muted-foreground'
      }
    >
      {availability(row)}
    </Badge>
  )
  const toggleSort = () =>
    updateFilters({ sort: sort === 'name-asc' ? 'name-desc' : undefined })
  const navStatus = (m: ModuleDirectoryRow) =>
    m.kind === 'addon'
      ? t('Policy controlled', 'Dikendalikan kebijakan')
      : m.availability === 'unavailable'
        ? t('Not shown', 'Tidak ditampilkan')
        : m.protected
          ? t('Protected', 'Dilindungi')
          : m.shown
            ? t('Shown', 'Ditampilkan')
            : t('Hidden', 'Disembunyikan')
  const SortIcon = sort === 'name-asc' ? ArrowUp : ArrowDown
  return (
    <>
      {mode === 'list' && (
        <ModulesHeader
          manageRef={manageRef}
          disabled={!authorityReady || addons.activation.busy}
          onManage={grantedManage ? openOrganizer : undefined}
        />
      )}
      <div role="status" className="sr-only">
        {saved ? t('Navigation saved.', 'Navigasi disimpan.') : ''}
      </div>
      {saved && (
        <Alert>
          <AlertDescription>
            {t('Navigation saved.', 'Navigasi disimpan.')}
          </AlertDescription>
        </Alert>
      )}
      {refreshError != null && (
        <div className="space-y-2">
          <AuthError error={refreshError} />
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setConfirm('reload')}
          >
            {t('Try again', 'Coba lagi')}
          </Button>
        </div>
      )}
      {error != null && <AuthError error={error} />}
      {mode === 'organizer' ? (
        <NavigationOrganizer
          availableKeys={current.modules
            .filter(
              (m) => m.availability === 'available' && m.route_key !== null,
            )
            .map((m) => m.key)}
          tree={tree}
          baseline={draft?.baseline ?? current.navigation}
          onChange={change}
          dirty={dirty}
          busy={busy || !authorityReady}
          conflict={conflict}
          onSave={() => void save()}
          onCancel={dismiss}
          onReload={() => setConfirm('reload')}
        />
      ) : (
        <div className="min-w-0 space-y-3">
          {addons.query.isError &&
            !(
              addons.query.error instanceof ApiHttpError &&
              [401, 403, 404].includes(addons.query.error.status)
            ) && (
              <Alert>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {t(
                      'Could not check add-on status.',
                      'Status add-on belum dapat diperiksa.',
                    )}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void addons.query.refetch()}
                  >
                    {t('Try again', 'Coba lagi')}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
          <AccessToolbar
            search={search}
            onSearch={(search) =>
              updateFilters({ search: search.slice(0, 120) })
            }
            placeholder={t('Search modules', 'Cari modul')}
            filters={[
              {
                label: t('Scope filter', 'Filter cakupan'),
                value: scopeFilter,
                options: [
                  { value: 'all', label: t('All scopes', 'Semua cakupan') },
                  { value: 'global', label: t('Global', 'Global') },
                  {
                    value: 'team_shared',
                    label: t('Team shared', 'Bersama tim'),
                  },
                  { value: 'own', label: t('Own', 'Milik sendiri') },
                ],
                onChange: pageFilters.bind('scope').onChange,
              },
              {
                label: t('Status filter', 'Filter status'),
                value: filter,
                options: [
                  {
                    value: 'all',
                    label: t('All statuses', 'Semua status'),
                  },
                  { value: 'available', label: t('Active', 'Aktif') },
                  { value: 'inactive', label: t('Inactive', 'Nonaktif') },
                  {
                    value: 'unavailable',
                    label: t('Unavailable', 'Belum tersedia'),
                  },
                ],
                onChange: pageFilters.bind('availability').onChange,
              },
            ]}
            canClear={!!search || filter !== 'all' || scopeFilter !== 'all'}
            onClear={() => {
              updateFilters({
                search: undefined,
                availability: undefined,
                scope: undefined,
              })
            }}
            actions={
              <Button
                variant="outline"
                className="min-h-11 shrink-0 whitespace-nowrap md:hidden"
                aria-label={
                  t('Sort modules by name', 'Urutkan modul menurut nama') +
                  ', ' +
                  (sort === 'name-asc'
                    ? t('ascending', 'naik')
                    : t('descending', 'turun'))
                }
                onClick={toggleSort}
              >
                {t('Name', 'Nama')}
                <SortIcon className="size-4 shrink-0" />
              </Button>
            }
          />
          <section
            className="min-w-0 overflow-hidden rounded-xl border bg-card"
            aria-label={t('Modules', 'Modul')}
          >
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead
                      aria-sort={
                        sort === 'name-asc' ? 'ascending' : 'descending'
                      }
                    >
                      <button
                        type="button"
                        className="flex min-h-9 items-center gap-2 font-medium"
                        onClick={toggleSort}
                      >
                        {t('Module', 'Modul')}
                        <SortIcon className="size-3.5 shrink-0" />
                      </button>
                    </TableHead>
                    <TableHead>{t('Scope', 'Cakupan')}</TableHead>
                    <TableHead>{t('Status', 'Status')}</TableHead>
                    <TableHead>{t('Navigation', 'Navigasi')}</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">{t('Actions', 'Aksi')}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((m) => (
                    <ContextMenu key={m.key}>
                      <ContextMenuTrigger asChild>
                        <TableRow
                          data-primary-row={
                            authorityReady && !busy && !addons.activation.busy
                              ? 'true'
                              : undefined
                          }
                          className={
                            authorityReady && !busy && !addons.activation.busy
                              ? 'cursor-pointer'
                              : undefined
                          }
                          {...rowPrimary(
                            authorityReady && !busy && !addons.activation.busy
                              ? (el) => openFromRow(m.key, el)
                              : undefined,
                          )}
                        >
                          <TableCell>
                            <button
                              type="button"
                              className="flex min-w-0 max-w-[28rem] items-center gap-3 whitespace-normal text-left"
                              data-module-row-key={m.key}
                              onClick={(event) =>
                                openDetails(m.key, event.currentTarget)
                              }
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted/30">
                                <ModuleIcon name={m.icon} />
                              </span>
                              <div className="min-w-0">
                                <p className="break-words font-medium">
                                  {label(m)}
                                </p>
                                <p className="break-words text-xs text-muted-foreground">
                                  {m.kind === 'addon'
                                    ? t('Optional add-on', 'Add-on opsional')
                                    : m.key}
                                </p>
                              </div>
                            </button>
                          </TableCell>
                          <TableCell>{scope(m)}</TableCell>
                          <TableCell>{availabilityBadge(m)}</TableCell>
                          <TableCell>
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                              {m.protected && (
                                <Lock className="size-3.5 shrink-0" />
                              )}
                              {navStatus(m)}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <ModuleRowActions
                              label={label(m)}
                              actions={rowActions(m)}
                              onDetails={(trigger) =>
                                openDetails(m.key, trigger)
                              }
                            />
                          </TableCell>
                        </TableRow>
                      </ContextMenuTrigger>
                      <RowActionContextContent>
                        <RowActionContextItem
                          label={t('View details', 'Lihat detail')}
                          onSelect={() =>
                            openDetails(
                              m.key,
                              Array.from(
                                document.querySelectorAll<HTMLButtonElement>(
                                  'button[data-module-row-key]',
                                ),
                              ).find(
                                (button) =>
                                  button.dataset.moduleRowKey === m.key &&
                                  button.getClientRects().length > 0,
                              ) ?? null,
                            )
                          }
                        >
                          <Eye aria-hidden="true" className="size-4" />
                        </RowActionContextItem>
                        {rowActions(m).map((action) => (
                          <RowActionContextItem
                            key={action.kind}
                            label={action.label}
                            disabled={action.disabled}
                            onSelect={action.action}
                          >
                            {action.kind === 'activation' ? (
                              <Power aria-hidden="true" className="size-4" />
                            ) : (
                              <Settings2
                                aria-hidden="true"
                                className="size-4"
                              />
                            )}
                          </RowActionContextItem>
                        ))}
                      </RowActionContextContent>
                    </ContextMenu>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="divide-y md:hidden">
              {list.map((m) => (
                <div
                  key={m.key}
                  data-primary-row={
                    authorityReady && !busy && !addons.activation.busy
                      ? 'true'
                      : undefined
                  }
                  className={
                    authorityReady && !busy && !addons.activation.busy
                      ? 'min-w-0 space-y-3 p-3 cursor-pointer'
                      : 'min-w-0 space-y-3 p-3'
                  }
                  {...rowPrimary(
                    authorityReady && !busy && !addons.activation.busy
                      ? (el) => openFromRow(m.key, el)
                      : undefined,
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <button
                      type="button"
                      className="flex min-h-11 min-w-0 flex-1 items-start gap-2 text-left"
                      data-module-row-key={m.key}
                      onClick={(event) =>
                        openDetails(m.key, event.currentTarget)
                      }
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted/30">
                        <ModuleIcon name={m.icon} />
                      </span>
                      <span className="min-w-0">
                        <span className="block break-words font-medium">
                          {label(m)}
                        </span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {m.kind === 'addon'
                            ? t('Optional add-on', 'Add-on opsional')
                            : m.key}
                        </span>
                      </span>
                    </button>
                    <ModuleRowActions
                      label={label(m)}
                      actions={rowActions(m)}
                      onDetails={(trigger) => openDetails(m.key, trigger)}
                    />
                  </div>
                  <dl className="grid min-w-0 grid-cols-2 gap-3 min-[390px]:grid-cols-3 text-xs">
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">
                        {t('Scope', 'Cakupan')}
                      </dt>
                      <dd className="mt-1 break-words">{scope(m)}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">
                        {t('Status', 'Status')}
                      </dt>
                      <dd className="mt-1 break-words">
                        {availabilityBadge(m)}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-muted-foreground">
                        {t('Navigation', 'Navigasi')}
                      </dt>
                      <dd className="mt-1 flex items-center gap-1.5 break-words">
                        {m.protected && <Lock className="size-3 shrink-0" />}
                        {navStatus(m)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
            {!list.length && (
              <p className="p-8 text-center text-sm text-muted-foreground">
                {t(
                  'No modules match your filters.',
                  'Tidak ada modul yang cocok dengan filter.',
                )}
              </p>
            )}
            <footer className="border-t px-4 py-3 text-xs text-muted-foreground">
              {list.length} {t('of', 'dari')} {rows.length}{' '}
              {t('modules', 'modul')}
              {addons.query.isPending && (
                <span className="ml-2">
                  {t('Checking add-ons…', 'Memeriksa add-on…')}
                </span>
              )}
            </footer>
          </section>
        </div>
      )}
      <Sheet
        open={!!selectedAddon}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      >
        {selectedAddon?.kind === 'addon' && (
          <SheetContent
            side="right"
            presentation="wide-inspector"
            className="modules-inspector flex min-w-0 flex-col gap-0 p-0"
            onCloseAutoFocus={(event) => {
              if (detailTrigger.current?.isConnected) {
                event.preventDefault()
                detailTrigger.current.focus({ preventScroll: true })
              }
            }}
          >
            <SheetHeader className="border-b p-5 pr-14">
              <SheetTitle>{label(selectedAddon)}</SheetTitle>
              <SheetDescription>
                {locale === 'id'
                  ? selectedAddon.description_id
                  : selectedAddon.description_en}
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {availabilityBadge(selectedAddon)}
                <Badge variant="secondary">
                  {t('Optional add-on', 'Add-on opsional')}
                </Badge>
              </div>
              <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/25 p-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {t('Activation scope', 'Cakupan aktivasi')}
                  </dt>
                  <dd className="mt-1 font-medium">
                    {t('Application-wide', 'Seluruh aplikasi')}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {t('Navigation', 'Navigasi')}
                  </dt>
                  <dd className="mt-1 font-medium">
                    {navStatus(selectedAddon)}
                  </dd>
                </div>
              </dl>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Activation controls availability, not account access or navigation order. Existing permissions and audience restrictions always apply. Use the module row actions to review a change.',
                  'Aktivasi mengatur ketersediaan, bukan akses akun atau susunan navigasi. Izin dan pembatasan audiens tetap berlaku. Gunakan aksi pada baris modul untuk meninjau perubahan.',
                )}
              </p>
              {selectedAddon.descriptor.state === 'enabled' &&
                !selectedAddon.descriptor.deployment_available && (
                  <Alert>
                    <AlertDescription>
                      {t(
                        'The policy is enabled but deployment is unavailable. It can still be disabled if authorized.',
                        'Kebijakan aktif tetapi deployment belum tersedia. Kebijakan tetap dapat dinonaktifkan jika berwenang.',
                      )}
                    </AlertDescription>
                  </Alert>
                )}
            </SheetBody>
          </SheetContent>
        )}
      </Sheet>
      {addons.activation.review && (
        <AddonActivationProofDialog
          accountId={addons.accountId}
          label={label(addonCopy[addons.activation.review.key])}
          activation={addons.activation}
        />
      )}
      <Sheet
        open={!!module}
        onOpenChange={(open) => {
          if (!open) dismiss()
        }}
      >
        {module && (
          <SheetContent
            side="right"
            presentation="wide-inspector"
            data-module-inspector
            className="modules-inspector flex min-w-0 flex-col gap-0 p-0"
            showCloseButton={!busy}
            onCloseAutoFocus={(event) => {
              if (detailTrigger.current?.isConnected) {
                event.preventDefault()
                detailTrigger.current.focus({ preventScroll: true })
              }
            }}
          >
            <SheetHeader className="border-b p-5 pr-14">
              <SheetTitle>{label(module)}</SheetTitle>
              <SheetDescription>
                {locale === 'id'
                  ? module.description_id
                  : module.description_en}
              </SheetDescription>
            </SheetHeader>
            <SheetBody className="space-y-5">
              <section className="space-y-2">
                <h3 className="font-semibold">
                  {t('Module information', 'Informasi modul')}
                </h3>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/25 p-3 text-sm">
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Scope', 'Cakupan')}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      {scope(module)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Availability', 'Ketersediaan')}
                    </dt>
                    <dd className="mt-1 break-words font-medium">
                      {availability(module)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">
                      {t('Module key', 'Kunci modul')}
                    </dt>
                    <dd className="mt-1 break-all font-medium">{module.key}</dd>
                  </div>
                  <div
                    className={
                      module.permission_any_of
                        ? 'col-span-2 min-w-0'
                        : 'min-w-0'
                    }
                  >
                    <dt className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <span className="min-w-0 break-words">
                        {module.permission_any_of
                          ? t(
                              'Required permission (any one)',
                              'Izin yang diperlukan (salah satu)',
                            )
                          : t('Required permission', 'Izin yang diperlukan')}
                      </span>
                      <PermissionInfo />
                    </dt>
                    <dd className="break-all font-medium">
                      {module.permission_any_of ? (
                        <ul className="space-y-1">
                          {module.permission_any_of.map((permission) => (
                            <li key={permission}>{permission}</li>
                          ))}
                        </ul>
                      ) : (
                        (module.permission ?? '—')
                      )}
                    </dd>
                  </div>
                </dl>
              </section>
              <section className="space-y-3 border-t pt-4">
                <div className="flex min-h-11 items-center gap-1 sm:min-h-7">
                  <h3 className="font-semibold">
                    {t('Navigation', 'Navigasi')}
                  </h3>
                  <ModuleInfo
                    kind="navigation"
                    label={t(
                      'About navigation availability',
                      'Tentang ketersediaan navigasi',
                    )}
                    description={t(
                      module.protected || module.availability === 'unavailable'
                        ? 'This navigation is protected or unavailable.'
                        : 'Changes affect navigation and command search only. They do not grant permissions.',
                      module.protected || module.availability === 'unavailable'
                        ? 'Navigasi ini dilindungi atau belum tersedia.'
                        : 'Perubahan hanya memengaruhi navigasi dan pencarian perintah. Perubahan tidak memberikan izin.',
                    )}
                  />
                </div>
                <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                  <div>
                    <Label htmlFor="module-shown">
                      {t('Show in navigation', 'Tampilkan di navigasi')}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'Sidebar and command search. Does not change access.',
                        'Sidebar dan pencarian perintah. Tidak mengubah akses.',
                      )}
                    </p>
                  </div>
                  {(module.protected ||
                    module.availability === 'unavailable') && (
                    <span id="module-navigation-reason" className="sr-only">
                      {t(
                        'This navigation is protected or unavailable.',
                        'Navigasi ini dilindungi atau belum tersedia.',
                      )}
                    </span>
                  )}
                  <Switch
                    id="module-shown"
                    aria-describedby={
                      module.protected || module.availability === 'unavailable'
                        ? 'module-navigation-reason'
                        : undefined
                    }
                    checked={node?.shown ?? module.shown}
                    disabled={
                      !canManage || !node || node.locked || busy || conflict
                    }
                    onCheckedChange={(shown) => patch({ shown })}
                  />
                </div>
                {editable ? (
                  <div className="grid min-w-0 grid-cols-1 gap-3 min-[480px]:grid-cols-2">
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <Label htmlFor="module-label-en">
                        {t('English label', 'Label Inggris')}
                      </Label>
                      <Input
                        id="module-label-en"
                        value={node?.label_en ?? module.label_en}
                        className="min-h-11"
                        maxLength={80}
                        disabled={
                          !canManage || !node || node.locked || busy || conflict
                        }
                        onChange={(e) => patch({ label_en: e.target.value })}
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <Label htmlFor="module-label-id">
                        {t('Indonesian label', 'Label Indonesia')}
                      </Label>
                      <Input
                        id="module-label-id"
                        value={node?.label_id ?? module.label_id}
                        className="min-h-11"
                        maxLength={80}
                        disabled={
                          !canManage || !node || node.locked || busy || conflict
                        }
                        onChange={(e) => patch({ label_id: e.target.value })}
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <Label htmlFor="module-icon-picker">
                        {t('Icon', 'Ikon')}
                      </Label>
                      <ModuleIconPicker
                        id="module-icon-picker"
                        icons={current.icons}
                        value={node?.icon ?? module.icon}
                        disabled={
                          !canManage || !node || node.locked || busy || conflict
                        }
                        onChange={(icon) => patch({ icon })}
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <div>
                        <Label>{t('Menu location', 'Lokasi menu')}</Label>
                        <p className="mt-1 text-sm">
                          {node
                            ? locationLabel(tree, node.parent_id, locale)
                            : '—'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t(
                            'Change location and order in the navigation organizer.',
                            'Ubah lokasi dan urutan di pengatur navigasi.',
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <dl className="divide-y border-y text-sm">
                    <div className="grid grid-cols-[minmax(80px,.8fr)_minmax(0,1.2fr)] items-center gap-3 py-2.5">
                      <dt className="text-muted-foreground">
                        {t('English label', 'Label Inggris')}
                      </dt>
                      <dd className="min-w-0 break-words font-medium">
                        {node?.label_en ?? module.label_en}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[minmax(80px,.8fr)_minmax(0,1.2fr)] items-center gap-3 py-2.5">
                      <dt className="text-muted-foreground">
                        {t('Indonesian label', 'Label Indonesia')}
                      </dt>
                      <dd className="min-w-0 break-words font-medium">
                        {node?.label_id ?? module.label_id}
                      </dd>
                    </div>
                    <div className="grid grid-cols-[minmax(80px,.8fr)_minmax(0,1.2fr)] items-center gap-3 py-2.5">
                      <dt className="text-muted-foreground">
                        {t('Icon', 'Ikon')}
                      </dt>
                      <dd className="flex min-w-0 items-center gap-2 font-medium">
                        <ModuleIcon name={node?.icon ?? module.icon} />
                        <span className="min-w-0 break-words">
                          {canonicalIconName(node?.icon ?? module.icon) ?? '—'}
                        </span>
                      </dd>
                    </div>
                    <div className="grid grid-cols-[minmax(80px,.8fr)_minmax(0,1.2fr)] items-center gap-3 py-2.5">
                      <dt className="text-muted-foreground">
                        {t('Menu location', 'Lokasi menu')}
                      </dt>
                      <dd className="min-w-0 break-words font-medium">
                        {node
                          ? locationLabel(tree, node.parent_id, locale)
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>
              <section className="space-y-2 border-t pt-4">
                <h3 className="font-semibold">{t('Preview', 'Pratinjau')}</h3>
                <p className="rounded-md border bg-muted/25 p-3 text-sm">
                  {node?.shown && module.availability === 'available' ? (
                    <span className="flex items-center gap-2">
                      <ModuleIcon name={node.icon} />
                      {locale === 'id' ? node.label_id : node.label_en}
                    </span>
                  ) : (
                    t('Not shown', 'Tidak ditampilkan')
                  )}
                </p>
              </section>
              {conflict && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {t(
                      'The registry has changed elsewhere. Your draft is retained.',
                      'Daftar berubah di tempat lain. Draf tetap dipertahankan.',
                    )}
                    <Button
                      variant="outline"
                      onClick={() => setConfirm('reload')}
                    >
                      {t('Reload latest', 'Muat versi terbaru')}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              {error != null && <AuthError error={error} />}
            </SheetBody>
            <SheetFooter className="border-t p-4">
              {dirty && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t('Unsaved changes', 'Perubahan belum disimpan')}
                </p>
              )}
              <div className="flex w-full min-w-0 items-center justify-end gap-2">
                {editable ? (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={dismiss}
                      className="min-h-11 h-auto min-w-0 flex-1 whitespace-normal sm:flex-none"
                    >
                      {t('Cancel', 'Batal')}
                    </Button>
                    <Button
                      disabled={
                        !dirty ||
                        busy ||
                        conflict ||
                        !canManage ||
                        !node?.label_en.trim() ||
                        !node?.label_id.trim()
                      }
                      className="min-h-11 h-auto min-w-0 flex-1 whitespace-normal sm:flex-none"
                      onClick={() => void save()}
                    >
                      {busy
                        ? t('Saving...', 'Menyimpan...')
                        : t('Save changes', 'Simpan perubahan')}
                    </Button>
                  </>
                ) : (
                  <Button
                    className="min-h-11 w-full sm:w-auto"
                    disabled={busy}
                    onClick={dismiss}
                  >
                    {t('Done', 'Selesai')}
                  </Button>
                )}
              </div>
            </SheetFooter>
          </SheetContent>
        )}
      </Sheet>
      <Dialog
        open={!!confirm || blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null)
            if (blocker.status === 'blocked') blocker.reset()
          }
        }}
      >
        <DialogContent size="compact">
          <DialogHeader>
            <DialogTitle>
              {confirm === 'reload'
                ? t(
                    'Discard and reload latest?',
                    'Buang dan muat versi terbaru?',
                  )
                : t(
                    'Discard unsaved changes?',
                    'Buang perubahan yang belum disimpan?',
                  )}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Changes in this draft will not be saved.',
                'Perubahan dalam draf ini tidak akan disimpan.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirm(null)
                if (blocker.status === 'blocked') blocker.reset()
              }}
            >
              {t('Keep editing', 'Lanjut mengedit')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (blocker.status === 'blocked') {
                  reset()
                  blocker.proceed()
                } else if (confirm === 'reload') {
                  setConfirm(null)
                  void reload()
                } else reset()
              }}
            >
              {confirm === 'reload'
                ? t('Reload', 'Muat ulang')
                : t('Discard', 'Buang')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
