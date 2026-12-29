import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker } from '@tanstack/react-router'
import { Lock, Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  AuthError,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { SettingsError } from '@/features/settings/components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import type { AppRole } from '@/services/api/generated/appRole'
import {
  archiveRole,
  createRole,
  getRole,
  getRoleAssignments,
  getRoles,
  restoreRole,
  updateRole,
  type RoleFilters,
} from '../api/roles-client'
import {
  RoleEditorDialog,
  type RoleDraft,
  type RoleEditorState,
} from '../components/role-editor-dialog'
import { RoleProofDialog } from '../components/role-proof-dialog'
import { RoleReadDialog } from '../components/role-read-dialog'
import { RoleAssignmentsDialog } from '../components/role-assignments-dialog'
import { permissionMap, roleDraftSame } from '../permission-draft'

const initialFilters: RoleFilters = {
  status: 'active',
  search: '',
  sort: 'name',
  direction: 'asc',
  page: 1,
}
const emptyDraft: RoleDraft = { name: '', description: '', permissions: [] }
type Operation =
  { kind: 'save' } | { kind: 'archive' | 'restore'; role: AppRole }

export function RolesPage() {
  const session = useSessionIdentity()
  if (!session.capabilities.includes('roles.view'))
    return <SettingsError code={403} />
  return (
    <RolesWorkspace
      key={session.user?.id ?? ''}
      accountId={session.user?.id ?? ''}
      manageCapability={session.capabilities.includes('roles.manage')}
      assignmentsCapability={session.capabilities.includes('users.view')}
    />
  )
}
function RolesWorkspace({
  accountId,
  manageCapability,
  assignmentsCapability,
}: {
  accountId: string
  manageCapability: boolean
  assignmentsCapability: boolean
}) {
  const { t } = useAuthLanguage(),
    qc = useQueryClient(),
    refresh = useSessionRefresh(),
    locale = t('en', 'id') as 'en' | 'id'
  const [filters, setFilters] = useState<RoleFilters>(initialFilters),
    [editor, setEditor] = useState<RoleEditorState | null>(null),
    [view, setView] = useState<AppRole | null>(null),
    [assigned, setAssigned] = useState<AppRole | null>(null),
    [assignmentSearch, setAssignmentSearch] = useState(''),
    [assignmentPage, setAssignmentPage] = useState(1),
    [operation, setOperation] = useState<Operation | null>(null),
    [error, setError] = useState<unknown>(null),
    [detailBusy, setDetailBusy] = useState(false),
    [stale, setStale] = useState(false),
    [confirm, setConfirm] = useState<'discard' | 'reload' | null>(null)
  const query = useQuery({
    queryKey: ['roles', accountId, 'list', filters],
    queryFn: ({ signal }) => getRoles(filters, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const groups = useMemo(
    () => query.data?.permission_groups ?? [],
    [query.data?.permission_groups],
  )
  const canManage = manageCapability && query.data?.can_manage === true
  const canAssignments =
    assignmentsCapability && query.data?.can_view_assignments === true
  const catalog = useMemo(() => permissionMap(groups), [groups])
  const assignmentQuery = useQuery({
    queryKey: [
      'roles',
      accountId,
      'assignments',
      assigned?.id,
      assignmentSearch,
      assignmentPage,
    ],
    queryFn: ({ signal }) =>
      getRoleAssignments(
        assigned!.id,
        assignmentSearch,
        assignmentPage,
        signal,
      ),
    enabled: !!assigned && canAssignments,
    retry: false,
    staleTime: 0,
  })
  const dirty = !!editor && !roleDraftSame(editor.draft, editor.original)
  const conflict =
    stale ||
    (!!editor?.id &&
      query.data?.items.some(
        (r) => r.id === editor.id && r.version !== editor.version,
      ) === true)
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(dirty, current.fullPath, next.fullPath),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })
  const mayChange = (role: AppRole) =>
    canManage &&
    !role.protected &&
    role.permissions.every((key) => catalog.get(key)?.grantable === true)
  function filter(next: Partial<RoleFilters>) {
    setFilters((old) => ({ ...old, ...next, page: next.page ?? 1 }))
    setError(null)
  }
  function closeEditor() {
    if (operation) return
    if (dirty) setConfirm('discard')
    else clearEditor()
  }
  function clearEditor() {
    setEditor(null)
    setStale(false)
    setError(null)
    setConfirm(null)
  }
  function openCreate() {
    if (!canManage) return
    setError(null)
    setStale(false)
    setEditor({
      mode: 'create',
      id: null,
      version: null,
      assignedUsers: 0,
      original: emptyDraft,
      draft: { ...emptyDraft, permissions: [] },
    })
  }
  async function select(
    role: AppRole,
    mode: 'view' | 'edit' | 'duplicate' | 'archive' | 'restore',
  ) {
    if (detailBusy) return
    setDetailBusy(true)
    setError(null)
    try {
      const actual = await getRole(role.id)
      if (mode === 'view') {
        setView(actual)
        return
      }
      if (
        !mayChange(actual) ||
        (mode === 'restore' && !actual.archived) ||
        (mode !== 'restore' && actual.archived)
      ) {
        setView(actual)
        return
      }
      if (mode === 'archive' || mode === 'restore') {
        setOperation({ kind: mode, role: actual })
        return
      }
      const original = {
        name: actual.name,
        description: actual.description ?? '',
        permissions: [...actual.permissions],
      }
      setStale(false)
      setEditor(
        mode === 'duplicate'
          ? {
              mode,
              id: null,
              version: null,
              assignedUsers: 0,
              original: emptyDraft,
              draft: {
                ...original,
                name:
                  actual.name.slice(0, 80 - t(' copy', ' salinan').length) +
                  t(' copy', ' salinan'),
              },
            }
          : {
              mode,
              id: actual.id,
              version: actual.version,
              assignedUsers: actual.assigned_users,
              original,
              draft: { ...original },
            },
      )
    } catch (e) {
      setError(e)
    } finally {
      setDetailBusy(false)
    }
  }
  function openAssignments(role: AppRole) {
    if (!canAssignments) return
    setView(null)
    setAssigned(role)
    setAssignmentSearch('')
    setAssignmentPage(1)
  }
  async function reloadEditor() {
    if (!editor?.id) {
      clearEditor()
      await query.refetch()
      return
    }
    setDetailBusy(true)
    setError(null)
    try {
      const latest = await getRole(editor.id)
      await query.refetch()
      if (latest.protected || latest.archived || !mayChange(latest)) {
        clearEditor()
        setView(latest)
        return
      }
      const next = {
        name: latest.name,
        description: latest.description ?? '',
        permissions: latest.permissions,
      }
      setEditor({
        ...editor,
        version: latest.version,
        assignedUsers: latest.assigned_users,
        original: next,
        draft: { ...next },
      })
      setStale(false)
    } catch (e) {
      setError(e)
    } finally {
      setDetailBusy(false)
      setConfirm(null)
    }
  }
  async function commit() {
    if (!operation || !canManage) throw new ApiHttpError(403)
    if (operation.kind === 'save') {
      if (!editor || conflict) throw new ApiHttpError(409)
      const input = {
        name: editor.draft.name.trim(),
        description: editor.draft.description.trim() || null,
        permissions: editor.draft.permissions,
      }
      if (editor.mode === 'edit' && editor.id && editor.version !== null)
        await updateRole(editor.id, { ...input, version: editor.version })
      else await createRole(input)
      clearEditor()
    } else if (operation.kind === 'archive')
      await archiveRole(operation.role.id, { version: operation.role.version })
    else
      await restoreRole(operation.role.id, { version: operation.role.version })
    const title =
      operation.kind === 'archive'
        ? t('Role archived', 'Peran diarsipkan')
        : operation.kind === 'restore'
          ? t('Role restored', 'Peran dipulihkan')
          : editor?.mode === 'edit'
            ? t('Role updated', 'Peran diperbarui')
            : t('Role created', 'Peran dibuat')
    setOperation(null)
    setError(null)
    notifyPortal({
      operationId: 'roles.mutation',
      title,
      variant: 'success',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['roles', accountId] }),
      qc.invalidateQueries({ queryKey: ['users', accountId] }),
      refresh().catch(() => {}),
    ])
  }
  function onProofError(e: unknown) {
    if (e instanceof ApiHttpError && e.status === 409) {
      setError(e)
      setStale(true)
      setOperation(null)
      void query.refetch()
    } else if (
      e instanceof ApiHttpError &&
      (e.status === 401 || e.status === 403)
    ) {
      setError(e)
      setOperation(null)
      void refresh().catch(() => {})
    }
  }
  const badge = (role: AppRole) => (
    <Badge
      variant="outline"
      className={
        role.protected
          ? 'gap-1'
          : role.archived
            ? ''
            : 'bg-success-surface text-success'
      }
    >
      {role.protected ? (
        <>
          <Lock className="size-3 shrink-0" />
          {t('Protected', 'Dilindungi')}
        </>
      ) : role.archived ? (
        t('Archived', 'Diarsipkan')
      ) : (
        t('Active', 'Aktif')
      )}
    </Badge>
  )
  const identity = (role: AppRole) => (
    <button
      className="block min-w-0 max-w-[28rem] whitespace-normal text-left"
      type="button"
      onClick={() => void select(role, 'view')}
    >
      <span className="block break-words font-semibold">{role.name}</span>
      {role.description && (
        <span className="mt-0.5 block whitespace-normal break-words text-xs text-muted-foreground">
          {role.description}
        </span>
      )}
    </button>
  )
  const columns: DataColumn<AppRole>[] = [
    {
      id: 'name',
      label: t('Role', 'Peran'),
      sortable: true,
      required: true,
      cell: identity,
    },
    {
      id: 'assigned_users',
      label: t('Assigned users', 'Pengguna ditetapkan'),
      sortable: true,
      cell: (r) =>
        canAssignments ? (
          <button
            type="button"
            className="min-h-11 tabular-nums font-medium underline-offset-4 hover:underline"
            onClick={() => openAssignments(r)}
            aria-label={
              t('View assignments for ', 'Lihat penetapan untuk ') + r.name
            }
          >
            {r.assigned_users}
          </button>
        ) : (
          <span className="tabular-nums">{r.assigned_users}</span>
        ),
    },
    { id: 'status', label: t('Status', 'Status'), cell: badge },
  ]
  const actions: DataRowAction<AppRole>[] = [
    {
      label: t('View details', 'Lihat detail'),
      onSelect: (r) => void select(r, 'view'),
    },
    {
      label: t('View assignments', 'Lihat penetapan'),
      available: () => canAssignments,
      onSelect: openAssignments,
    },
    {
      label: t('Edit role', 'Edit peran'),
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'edit'),
    },
    {
      label: t('Duplicate role', 'Duplikat peran'),
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'duplicate'),
    },
    {
      label: t('Restore role', 'Pulihkan peran'),
      available: (r) => mayChange(r) && r.archived,
      onSelect: (r) => void select(r, 'restore'),
    },
    {
      label: t('Archive role', 'Arsipkan peran'),
      destructive: true,
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'archive'),
    },
  ]
  if (query.error instanceof ApiHttpError && query.error.status === 403)
    return <SettingsError code={403} />
  const selectedOperation =
    operation?.kind === 'archive' || operation?.kind === 'restore'
      ? operation.role
      : null
  const proofTitle =
    operation?.kind === 'archive'
      ? t('Archive role?', 'Arsipkan peran?')
      : operation?.kind === 'restore'
        ? t('Restore role?', 'Pulihkan peran?')
        : t('Confirm role change', 'Konfirmasi perubahan peran')
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t('Roles', 'Peran')}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('Define application permissions.', 'Tentukan izin aplikasi.')}
          </p>
        </div>
        {canManage && (
          <Button className="min-h-11" onClick={openCreate}>
            <Plus />
            {t('Create role', 'Buat peran')}
          </Button>
        )}
      </header>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-[1_0_100%] sm:max-w-sm sm:flex-[1_1_240px]">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="min-h-11 pl-9"
            maxLength={120}
            value={filters.search}
            onChange={(e) => filter({ search: e.target.value })}
            placeholder={t('Search roles…', 'Cari peran…')}
            aria-label={t('Search roles', 'Cari peran')}
          />
        </div>
        <Select
          value={filters.status}
          onValueChange={(value) => {
            if (value === 'active' || value === 'archived')
              filter({ status: value })
          }}
        >
          <SelectTrigger
            className="min-h-11 w-full sm:w-auto"
            aria-label={t('Role status', 'Status peran')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">{t('Active', 'Aktif')}</SelectItem>
            <SelectItem value="archived">
              {t('Archived', 'Diarsipkan')}
            </SelectItem>
          </SelectContent>
        </Select>
        {filters.search && (
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => filter({ search: '' })}
          >
            {t('Clear', 'Bersihkan')}
          </Button>
        )}
      </div>
      {error != null && !editor && <AuthError error={error} />}
      <DataTable
        rows={query.data?.items ?? []}
        rowId={(r) => r.id}
        rowLabel={(r) => r.name}
        locale={locale}
        columns={columns}
        hiddenColumns={[]}
        actions={actions}
        compactMobile={{
          identity: (role) => (
            <span className="block min-w-0 whitespace-normal">
              <span className="block break-words font-semibold">
                {role.name}
              </span>
              {role.description && (
                <span className="mt-0.5 block break-words text-xs text-muted-foreground">
                  {role.description}
                </span>
              )}
            </span>
          ),
          sortLabel: t('Sort roles', 'Urutkan peran'),
          ascendingLabel: t('Ascending', 'Naik'),
          descendingLabel: t('Descending', 'Turun'),
        }}
        sort={{
          columnId: filters.sort,
          direction: filters.direction,
          onChange: (id) => {
            if (id === 'name' || id === 'assigned_users')
              filter({
                sort: id,
                direction:
                  filters.sort === id && filters.direction === 'asc'
                    ? 'desc'
                    : 'asc',
              })
          },
          onSelect: (id, direction) => {
            if (id === 'name' || id === 'assigned_users')
              filter({ sort: id, direction })
          },
        }}
        navigation={{
          mode: 'pagination',
          page: query.data?.page ?? 1,
          pageSize: query.data?.per_page ?? 20,
          total: query.data?.total ?? 0,
          onPageChange: (page) => filter({ page }),
        }}
        loading={query.isLoading}
        error={query.isError && !query.data}
        onRetry={() => void query.refetch()}
        emptyTitle={t('No matching roles', 'Tidak ada peran yang cocok')}
      />
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Lock className="size-4 shrink-0" />
        {t(
          'Protected roles are maintained by the application.',
          'Peran dilindungi dikelola aplikasi.',
        )}
      </p>
      {editor && (
        <RoleEditorDialog
          editor={editor}
          groups={groups}
          busy={!!operation || detailBusy}
          conflict={!!conflict}
          error={error}
          onChange={(draft) => {
            setEditor({ ...editor, draft })
            setError(null)
          }}
          onClose={closeEditor}
          onSave={() => {
            if (canManage && !conflict) setOperation({ kind: 'save' })
          }}
          onReload={() => setConfirm('reload')}
        />
      )}
      {view && (
        <RoleReadDialog
          role={view}
          groups={groups}
          onClose={() => setView(null)}
          onAssignments={
            canAssignments ? () => openAssignments(view) : undefined
          }
        />
      )}
      {assigned && canAssignments && (
        <RoleAssignmentsDialog
          name={assigned.name}
          protectedRole={assigned.protected}
          data={assignmentQuery.data}
          loading={assignmentQuery.isLoading}
          error={assignmentQuery.error}
          search={assignmentSearch}
          onSearch={(value) => {
            setAssignmentSearch(value.slice(0, 120))
            setAssignmentPage(1)
          }}
          onPage={setAssignmentPage}
          onRetry={() => void assignmentQuery.refetch()}
          onClose={() => setAssigned(null)}
        />
      )}
      {operation && (
        <RoleProofDialog
          accountId={accountId}
          title={proofTitle}
          description={selectedOperation?.name ?? editor?.draft.name ?? ''}
          destructive={operation.kind === 'archive'}
          actionLabel={
            operation.kind === 'archive'
              ? t('Verify and archive role', 'Verifikasi dan arsipkan')
              : operation.kind === 'restore'
                ? t('Verify and restore role', 'Verifikasi dan pulihkan')
                : t('Verify and save', 'Verifikasi dan simpan')
          }
          summary={
            operation.kind === 'archive' ? (
              <>
                <p>
                  {t(
                    'The role will no longer be available for assignment. ',
                    'Peran tidak lagi tersedia untuk penetapan. ',
                  )}
                  <strong>
                    {operation.role.assigned_users}{' '}
                    {t('assigned users', 'pengguna ditetapkan')}
                  </strong>{' '}
                  {t(
                    'lose permissions from this role; unrelated grants stay unchanged.',
                    'kehilangan izin dari peran ini; penetapan lain tetap.',
                  )}
                </p>
                <p>
                  {t(
                    'Restoring its definition will not restore previous assignments automatically.',
                    'Memulihkan definisi tidak memulihkan penetapan sebelumnya secara otomatis.',
                  )}
                </p>
              </>
            ) : operation.kind === 'restore' ? (
              <p>
                {t(
                  'The definition becomes available for assignment again. Previous user assignments will not be restored.',
                  'Definisi tersedia kembali untuk penetapan. Penetapan pengguna sebelumnya tidak dipulihkan.',
                )}
              </p>
            ) : (
              <p>
                {editor?.draft.permissions.length ?? 0}{' '}
                {t(
                  'application permissions selected.',
                  'izin aplikasi dipilih.',
                )}
              </p>
            )
          }
          onClose={() => setOperation(null)}
          onCommit={commit}
          onError={onProofError}
        />
      )}
      <AlertDialog
        open={!!confirm || blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null)
            if (blocker.status === 'blocked') blocker.reset()
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === 'reload'
                ? t(
                    'Discard and reload latest?',
                    'Buang dan muat versi terbaru?',
                  )
                : t(
                    'Discard unsaved changes?',
                    'Buang perubahan yang belum disimpan?',
                  )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Changes in this draft will not be saved.',
                'Perubahan dalam draf ini tidak akan disimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="min-h-11"
              onClick={() => {
                setConfirm(null)
                if (blocker.status === 'blocked') blocker.reset()
              }}
            >
              {t('Keep editing', 'Lanjut mengedit')}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => {
                if (blocker.status === 'blocked') {
                  clearEditor()
                  blocker.proceed()
                } else if (confirm === 'reload') void reloadEditor()
                else clearEditor()
              }}
            >
              {confirm === 'reload'
                ? t('Reload', 'Muat ulang')
                : t('Discard', 'Buang')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
