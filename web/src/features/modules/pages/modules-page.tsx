import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import {
  Search,
  SlidersHorizontal,
  Lock,
  Info,
  ArrowUp,
  ArrowDown,
  Ellipsis,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetHeader,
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
  if (
    !canView ||
    (query.error instanceof ApiHttpError && query.error.status === 403)
  )
    return <SettingsError code={403} />
  return (
    <div className="min-w-0 space-y-5">
      {!query.data && <ModulesHeader />}
      {query.isError && !query.data ? (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <AuthError error={query.error} />
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('Try again', 'Coba lagi')}
          </Button>
        </div>
      ) : !query.data ? (
        <div
          role="status"
          aria-label={t('Loading modules', 'Memuat modul')}
          className="space-y-3 rounded-xl border bg-card p-4"
        >
          <Skeleton className="h-10 w-full" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : (
        <RegistryEditor
          key={id}
          current={query.data}
          accountId={id}
          canManage={
            session.capabilities.includes('modules.manage') &&
            query.data.can_manage
          }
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
function ModulesHeader({ onManage }: { onManage?: () => void }) {
  const { t } = useAuthLanguage()
  return (
    <header className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b pb-4">
      <div className="min-w-0 flex-[1_1_220px]">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('Modules', 'Modul')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t(
            'View application modules and organize their navigation.',
            'Lihat modul aplikasi dan atur navigasinya.',
          )}
        </p>
      </div>
      {onManage && (
        <Button
          className="min-h-11 w-full whitespace-nowrap sm:w-auto"
          onClick={onManage}
        >
          <SlidersHorizontal className="shrink-0" />
          {t('Manage navigation', 'Kelola navigasi')}
        </Button>
      )}
    </header>
  )
}
function ModuleRowActions({
  label,
  onDetails,
}: {
  label: string
  onDetails: () => void
}) {
  const { t } = useAuthLanguage()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 shrink-0"
          aria-label={t('Actions for ', 'Aksi untuk ') + label}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11" onSelect={onDetails}>
          {t('View details', 'Lihat detail')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
function PermissionInfo() {
  const { t } = useAuthLanguage(),
    mobile = useIsMobile()
  const description = t(
    'Scope and permissions are defined by the application and cannot be changed here.',
    'Cakupan dan izin ditentukan aplikasi dan tidak bisa diubah di sini.',
  )
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      className="size-11 shrink-0 sm:size-8"
      aria-label={t(
        'About module scope and required permission',
        'Tentang cakupan modul dan izin yang diperlukan',
      )}
    >
      <Info className="size-4 shrink-0" />
    </Button>
  )
  if (mobile)
    return (
      <Popover modal>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          data-module-permission-info
          side="bottom"
          align="start"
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
function RegistryEditor({
  current,
  accountId,
  canManage,
  onReload,
}: {
  current: ModuleRegistry
  accountId: string
  canManage: boolean
  onReload: () => Promise<ModuleRegistry>
}) {
  const { t } = useAuthLanguage(),
    qc = useQueryClient(),
    locale = t('en', 'id') as 'en' | 'id'
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [scopeFilter, setScopeFilter] = useState('all'),
    [sort, setSort] = useState('name-asc'),
    [mode, setMode] = useState<'list' | 'organizer'>('list'),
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
  const tree = draft?.tree ?? current.navigation,
    dirty = draft !== null && !sameTree(draft.baseline, draft.tree),
    conflict = stale || (!!draft && draft.version !== current.version)
  const module = current.modules.find((m) => m.key === selected),
    node = tree.find((n) => n.module_key === selected)
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) =>
      blocksAccountDraftNavigation(dirty || busy, from.fullPath, next.fullPath),
    enableBeforeUnload: () => dirty || busy,
    withResolver: true,
  })
  const label = (m: ModuleRecord) => (locale === 'id' ? m.label_id : m.label_en)
  const list = current.modules
    .filter(
      (m) =>
        (filter === 'all' || m.availability === filter) &&
        (scopeFilter === 'all' || m.scope === scopeFilter) &&
        [m.label_en, m.label_id, m.key, m.description_en, m.description_id]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === 'name-desc'
        ? label(b).localeCompare(label(a), locale)
        : label(a).localeCompare(label(b), locale),
    )
  function reset() {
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
  const scope = (m: ModuleRecord) =>
    m.scope === 'global'
      ? t('Global', 'Global')
      : m.scope === 'team_shared'
        ? t('Team shared', 'Bersama tim')
        : t('Own', 'Milik sendiri')
  const availability = (m: ModuleRecord) =>
    m.availability === 'available'
      ? t('Available', 'Tersedia')
      : t('Unavailable', 'Belum tersedia')
  const toggleSort = () =>
    setSort((old) => (old === 'name-asc' ? 'name-desc' : 'name-asc'))
  const navStatus = (m: ModuleRecord) =>
    m.availability === 'unavailable'
      ? t('Not shown', 'Tidak ditampilkan')
      : m.protected
        ? t('Protected', 'Dilindungi')
        : m.shown
          ? t('Shown', 'Ditampilkan')
          : t('Hidden', 'Disembunyikan')
  const SortIcon = sort === 'name-asc' ? ArrowUp : ArrowDown
  return (
    <>
      <ModulesHeader
        onManage={
          canManage && mode === 'list'
            ? () => {
                setMode('organizer')
                setSaved(false)
              }
            : undefined
        }
      />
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
          busy={busy}
          conflict={conflict}
          onSave={() => void save()}
          onCancel={dismiss}
          onReload={() => setConfirm('reload')}
        />
      ) : (
        <div className="min-w-0 space-y-3">
          <div
            className="flex min-w-0 flex-wrap items-center gap-2"
            aria-label={t('Module filters', 'Filter modul')}
          >
            <div className="relative min-w-0 flex-[1_0_100%] sm:max-w-xs sm:flex-[1_1_220px]">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-11 pl-9"
                aria-label={t('Search modules', 'Cari modul')}
                placeholder={t('Search modules', 'Cari modul')}
              />
            </div>
            <Select value={scopeFilter} onValueChange={setScopeFilter}>
              <SelectTrigger
                size="lg"
                aria-label={t('Scope filter', 'Filter cakupan')}
                className="min-h-11 w-auto flex-[1_0_10rem] sm:flex-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem className="min-h-11" value="all">
                  {t('All scopes', 'Semua cakupan')}
                </SelectItem>
                <SelectItem className="min-h-11" value="global">
                  {t('Global', 'Global')}
                </SelectItem>
                <SelectItem className="min-h-11" value="team_shared">
                  {t('Team shared', 'Bersama tim')}
                </SelectItem>
                <SelectItem className="min-h-11" value="own">
                  {t('Own', 'Milik sendiri')}
                </SelectItem>
              </SelectContent>
            </Select>
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger
                size="lg"
                aria-label={t('Availability filter', 'Filter ketersediaan')}
                className="min-h-11 w-auto flex-[1_0_10rem] sm:flex-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem className="min-h-11" value="all">
                  {t('All availability', 'Semua ketersediaan')}
                </SelectItem>
                <SelectItem className="min-h-11" value="available">
                  {t('Available', 'Tersedia')}
                </SelectItem>
                <SelectItem className="min-h-11" value="unavailable">
                  {t('Unavailable', 'Belum tersedia')}
                </SelectItem>
              </SelectContent>
            </Select>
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
            {(search || filter !== 'all' || scopeFilter !== 'all') && (
              <Button
                variant="ghost"
                className="min-h-11 shrink-0"
                onClick={() => {
                  setSearch('')
                  setFilter('all')
                  setScopeFilter('all')
                }}
              >
                {t('Clear', 'Bersihkan')}
              </Button>
            )}
          </div>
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
                    <TableHead>{t('Availability', 'Ketersediaan')}</TableHead>
                    <TableHead>{t('Navigation', 'Navigasi')}</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">{t('Actions', 'Aksi')}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((m) => (
                    <TableRow key={m.key}>
                      <TableCell>
                        <button
                          type="button"
                          className="flex min-w-0 max-w-[28rem] items-center gap-3 whitespace-normal text-left"
                          onClick={() => setSelected(m.key)}
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted/30">
                            <ModuleIcon name={m.icon} />
                          </span>
                          <div className="min-w-0">
                            <p className="break-words font-medium">
                              {label(m)}
                            </p>
                            <p className="break-words text-xs text-muted-foreground">
                              {m.key}
                            </p>
                          </div>
                        </button>
                      </TableCell>
                      <TableCell>{scope(m)}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{availability(m)}</Badge>
                      </TableCell>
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
                          onDetails={() => setSelected(m.key)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="divide-y md:hidden">
              {list.map((m) => (
                <div key={m.key} className="min-w-0 space-y-3 p-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <button
                      type="button"
                      className="flex min-h-11 min-w-0 flex-1 items-start gap-2 text-left"
                      onClick={() => setSelected(m.key)}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-md border bg-muted/30">
                        <ModuleIcon name={m.icon} />
                      </span>
                      <span className="min-w-0">
                        <span className="block break-words font-medium">
                          {label(m)}
                        </span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {m.key}
                        </span>
                      </span>
                    </button>
                    <ModuleRowActions
                      label={label(m)}
                      onDetails={() => setSelected(m.key)}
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
                        {t('Availability', 'Ketersediaan')}
                      </dt>
                      <dd className="mt-1 break-words">{availability(m)}</dd>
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
              {list.length} {t('of', 'dari')} {current.modules.length}{' '}
              {t('modules', 'modul')}
            </footer>
          </section>
        </div>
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
            presentation="inspector"
            className="flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-[520px]"
            showCloseButton
          >
            <SheetHeader className="border-b p-5 pr-14">
              <SheetTitle>{label(module)}</SheetTitle>
              <SheetDescription>
                {locale === 'id'
                  ? module.description_id
                  : module.description_en}
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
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
                        : 'min-w-0 max-[359px]:col-span-2'
                    }
                  >
                    <dt className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <PermissionInfo />
                      <span className="min-w-0 break-words">
                        {module.permission_any_of
                          ? t(
                              'Required permission (any one)',
                              'Izin yang diperlukan (salah satu)',
                            )
                          : t('Required permission', 'Izin yang diperlukan')}
                      </span>
                    </dt>
                    <dd className="break-all font-medium max-[359px]:pl-12">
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
                <h3 className="font-semibold">{t('Navigation', 'Navigasi')}</h3>
                {(module.protected ||
                  module.availability === 'unavailable') && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Lock className="size-4 shrink-0" />
                    {t(
                      'This navigation is protected or unavailable.',
                      'Navigasi ini dilindungi atau belum tersedia.',
                    )}
                  </p>
                )}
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
                  <Switch
                    id="module-shown"
                    checked={node?.shown ?? module.shown}
                    disabled={
                      !canManage || !node || node.locked || busy || conflict
                    }
                    onCheckedChange={(shown) => patch({ shown })}
                  />
                </div>
                {canManage && node && !node.locked ? (
                  <div className="grid min-w-0 grid-cols-1 gap-3 min-[480px]:grid-cols-2">
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <Label htmlFor="module-label-en">
                        {t('English label', 'Label Inggris')}
                      </Label>
                      <Input
                        id="module-label-en"
                        value={node?.label_en ?? module.label_en}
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
                        maxLength={80}
                        disabled={
                          !canManage || !node || node.locked || busy || conflict
                        }
                        onChange={(e) => patch({ label_id: e.target.value })}
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      {' '}
                      <Label>{t('Icon', 'Ikon')}</Label>
                      <ModuleIconPicker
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
            </div>
            <SheetFooter className="border-t p-4">
              {dirty && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t('Unsaved changes', 'Perubahan belum disimpan')}
                </p>
              )}
              <div className="flex w-full flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={dismiss}
                  className="min-h-11 flex-[1_0_10.5rem] whitespace-nowrap"
                >
                  {dirty ? t('Cancel', 'Batal') : t('Close', 'Tutup')}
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
                  className="min-h-11 flex-[1_0_10.5rem] whitespace-nowrap"
                  onClick={() => void save()}
                >
                  {busy
                    ? t('Saving…', 'Menyimpan…')
                    : t('Save changes', 'Simpan perubahan')}
                </Button>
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
