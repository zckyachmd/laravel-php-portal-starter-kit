import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { validateRolesSearch } from '@/features/access-management/route-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import {
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  Pencil,
  UsersRound,
} from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
  DataTableOrder,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { AccessToolbar } from '@/features/access-management/components/access-presentation'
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
  RoleEditorPage,
  RoleEditorSkeleton,
  type RoleDraft,
  type RoleEditorState,
} from '../components/role-editor-page'
import { RoleProofDialog } from '../components/role-proof-dialog'
import { AccessTargetSummary } from '@/features/access-management/components/offer-summary'
import { RoleReadDialog } from '../components/role-read-dialog'
import { RoleAssignmentsDialog } from '../components/role-assignments-dialog'
import { permissionMap, roleDraftSame } from '../permission-draft'
import { canViewTeamRoles } from '@/features/access-management/route-state'
import { RolesDirectoryHeader } from '../components/roles-directory-header'
import { RoleChangeSummary } from '../components/role-change-summary'
import { TeamRolesWorkspace } from './team-roles-workspace'

const initialFilters: RoleFilters = {
  status: 'all',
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
  const route = useSearch({ from: '/auth-flow/roles' })
  const appVisible = session.capabilities.includes('roles.view')
  const appManage = appVisible && session.capabilities.includes('roles.manage')
  const teamVisible = canViewTeamRoles(session.capabilities)
  if (session.state !== 'authenticated' || (!appVisible && !teamVisible))
    return <SettingsError code={403} />
  const tab = route.tab ?? (appVisible ? 'application' : 'team')
  if (tab === 'team') {
    if (!teamVisible) return <SettingsError code={403} />
    return (
      <TeamRolesWorkspace
        key={session.user?.id ?? ''}
        accountId={session.user?.id ?? ''}
        appVisible={appVisible}
        appManage={appManage}
      />
    )
  }
  if (!appVisible) return <SettingsError code={403} />
  return (
    <RolesWorkspace
      key={session.user?.id ?? ''}
      accountId={session.user?.id ?? ''}
      manageCapability={appManage}
      assignmentsCapability={session.capabilities.includes('users.view')}
      teamVisible={teamVisible}
    />
  )
}
function RolesWorkspace({
  accountId,
  manageCapability,
  assignmentsCapability,
  teamVisible,
}: {
  accountId: string
  manageCapability: boolean
  assignmentsCapability: boolean
  teamVisible: boolean
}) {
  const { t } = useAuthLanguage(),
    qc = useQueryClient(),
    refresh = useSessionRefresh(),
    locale = t('en', 'id') as 'en' | 'id'
  const navigate = useNavigate()
  const { value: route, update } = usePageRouteState(validateRolesSearch)
  const routeKey = route.editor ? route.editor + ':' + (route.role ?? '') : ''
  const focusAfterEditor = useRef(false)
  const directoryScroll = useRef(0)
  const duplicateNotice = useRef<string | null>(null)
  const detailRequest = useRef<AbortController | null>(null)
  const viewOpener = useRef<HTMLElement | null>(null)
  const restoreViewFocus = useRef(false)
  const [editorKey, setEditorKey] = useState('')
  const filters: RoleFilters = {
    ...initialFilters,
    search: route.search ?? '',
    status: route.status ?? initialFilters.status,
    sort: route.sort ?? initialFilters.sort,
    direction: route.direction ?? initialFilters.direction,
    page: route.page ?? 1,
  }
  const [editor, setEditor] = useState<RoleEditorState | null>(null),
    [view, setView] = useState<AppRole | null>(null),
    [viewPending, setViewPending] = useState(false),
    [assigned, setAssigned] = useState<AppRole | null>(null),
    [assignmentSearch, setAssignmentSearch] = useState(''),
    [assignmentPage, setAssignmentPage] = useState(1),
    [operation, setOperation] = useState<Operation | null>(null),
    [duplicateRequest, setDuplicateRequest] = useState<{
      role: AppRole
      fromDetails: boolean
    } | null>(null),
    [error, setError] = useState<unknown>(null),
    [detailBusy, setDetailBusy] = useState(false),
    [stale, setStale] = useState(false),
    [confirm, setConfirm] = useState<'discard' | 'reload' | null>(null)
  const queryFilters = filters
  const query = useFilteredQuery({
    filterScope: [accountId, 'application-roles'],
    queryKey: ['roles', accountId, 'list', queryFilters],
    queryFn: ({ signal }) => getRoles(queryFilters, signal),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === accountId ? previous : undefined,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const groups = useMemo(
    () => query.data?.permission_groups ?? [],
    [query.data?.permission_groups],
  )
  const denied = accessDenied(query.error)
  const fresh = query.isSuccess && !query.isFetching && !query.isPlaceholderData
  const canManage = manageCapability && fresh && query.data?.can_manage === true
  const canAssignments =
    assignmentsCapability && fresh && query.data?.can_view_assignments === true
  const lostManage =
    denied || !manageCapability || (fresh && query.data?.can_manage !== true)
  const lostAssignments =
    denied ||
    !assignmentsCapability ||
    (fresh && query.data?.can_view_assignments !== true)
  useEffect(() => {
    if (lostManage || lostAssignments || denied)
      queueMicrotask(() => {
        if (lostManage) {
          setEditor(null)
          setEditorKey('')
          setOperation(null)
          setDuplicateRequest(null)
          duplicateNotice.current = null
          setConfirm(null)
          setStale(false)
        }
        if (lostAssignments) setAssigned(null)
        if (denied) {
          restoreViewFocus.current = true
          detailRequest.current?.abort()
          detailRequest.current = null
          setViewPending(false)
          setDetailBusy(false)
          setView(null)
        }
      })
  }, [lostManage, lostAssignments, denied])
  useEffect(
    () => () => {
      detailRequest.current?.abort()
      detailRequest.current = null
    },
    [accountId],
  )
  function closeView() {
    restoreViewFocus.current = true
    detailRequest.current?.abort()
    detailRequest.current = null
    setViewPending(false)
    setDetailBusy(false)
    setView(null)
  }
  const catalog = useMemo(() => permissionMap(groups), [groups])
  const selectedRole = useQuery({
    queryKey: ['roles', accountId, 'editor', route.role],
    queryFn: ({ signal }) => getRole(route.role!, signal),
    enabled:
      !!route.role &&
      canManage &&
      (route.editor === 'edit' || route.editor === 'duplicate'),
    retry: false,
    staleTime: 0,
  })
  const editorUnavailable =
    accessDenied(selectedRole.error) ||
    (!!route.role &&
      selectedRole.isSuccess &&
      (selectedRole.data.protected ||
        selectedRole.data.archived ||
        !selectedRole.data.permissions.every(
          (k) => catalog.get(k)?.grantable === true,
        )))
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      if (!routeKey) {
        setEditor(null)
        setEditorKey('')
        setStale(false)
        setConfirm(null)
        if (focusAfterEditor.current) {
          focusAfterEditor.current = false
          window.scrollTo({ top: directoryScroll.current, behavior: 'instant' })
          document
            .querySelector<HTMLInputElement>(
              'input[aria-label="' + t('Search roles…', 'Cari peran…') + '"]',
            )
            ?.focus({ preventScroll: true })
        }
        return
      }
      if (
        !canManage ||
        editorKey === routeKey ||
        !route.editor ||
        editorUnavailable
      )
        return
      if (route.editor === 'create') {
        setEditor({
          mode: 'create',
          id: null,
          version: null,
          assignedUsers: 0,
          original: emptyDraft,
          draft: { ...emptyDraft, permissions: [] },
        })
      } else {
        if (!selectedRole.isSuccess || selectedRole.isFetching) return
        const actual = selectedRole.data
        const original = {
          name: actual.name,
          description: actual.description ?? '',
          permissions: [...actual.permissions],
        }
        setEditor(
          route.editor === 'duplicate'
            ? {
                mode: 'duplicate',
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
                mode: 'edit',
                id: actual.id,
                version: actual.version,
                assignedUsers: actual.assigned_users,
                original,
                draft: { ...original },
              },
        )
      }
      setError(null)
      setStale(false)
      setEditorKey(routeKey)
      if (
        route.editor === 'duplicate' &&
        duplicateNotice.current !== null &&
        duplicateNotice.current === route.role
      ) {
        duplicateNotice.current = null
        notifyPortal({
          operationId: 'roles.duplicate-draft',
          title: t('Duplicate draft ready', 'Draf duplikat siap'),
          description: t(
            'Review the new role and save when ready. The original role is unchanged.',
            'Tinjau peran baru dan simpan jika siap. Peran asli tidak berubah.',
          ),
          variant: 'info',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
      }
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
    return () => {
      cancelled = true
    }
  }, [
    routeKey,
    route.editor,
    route.role,
    canManage,
    editorKey,
    editorUnavailable,
    selectedRole.isSuccess,
    selectedRole.isFetching,
    selectedRole.data,
    t,
  ])
  const assignmentQuery = useFilteredQuery({
    filterScope: [accountId, 'application-role-assignments', assigned?.id],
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
  const dirty =
    !!editor &&
    editorKey === routeKey &&
    !roleDraftSame(editor.draft, editor.original)
  const conflict =
    stale ||
    (!!editor?.id &&
      ((selectedRole.data?.id === editor.id &&
        selectedRole.data.version !== editor.version) ||
        query.data?.items.some(
          (r) => r.id === editor.id && r.version !== editor.version,
        ) === true))
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(dirty, current.pathname, next.pathname) ||
      (dirty &&
        current.pathname === next.pathname &&
        JSON.stringify(current.search) !== JSON.stringify(next.search)),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })
  const mayChange = (role: AppRole) =>
    canManage &&
    !role.protected &&
    role.permissions.every((key) => catalog.get(key)?.grantable === true)
  function filter(next: Partial<RoleFilters>) {
    const value = { ...filters, ...next }
    update(
      {
        tab: 'application',
        search: value.search || undefined,
        status: value.status === 'all' ? undefined : value.status,
        sort: value.sort === 'name' ? undefined : value.sort,
        direction: value.direction === 'asc' ? undefined : value.direction,
        page: (next.page ?? 1) > 1 ? next.page : undefined,
      },
      { replace: Object.keys(next).length === 1 && 'search' in next },
    )
    setError(null)
  }
  function closeEditor() {
    if (operation) return
    if (dirty) setConfirm('discard')
    else clearEditor()
  }
  function clearEditor(navigateBack = true) {
    setStale(false)
    setError(null)
    setConfirm(null)
    if (navigateBack) {
      focusAfterEditor.current = true
      void navigate({
        to: '/roles',
        search: {
          ...route,
          tab: 'application',
          editor: undefined,
          role: undefined,
        },
        replace: true,
        resetScroll: false,
        ignoreBlocker: true,
      })
    } else {
      setEditor(null)
      setEditorKey('')
    }
  }
  function openCreate() {
    if (!canManage) return
    directoryScroll.current = window.scrollY
    focusAfterEditor.current = true
    void navigate({
      to: '/roles',
      search: {
        ...route,
        tab: 'application',
        editor: 'create',
        role: undefined,
      },
      resetScroll: false,
    })
  }
  async function select(
    role: AppRole,
    mode: 'view' | 'edit' | 'duplicate' | 'archive' | 'restore',
  ) {
    if (detailBusy || detailRequest.current || !fresh) return
    if (mode === 'edit') {
      if (!mayChange(role) || role.archived) return
      directoryScroll.current = window.scrollY
      focusAfterEditor.current = true
      setView(null)
      void navigate({
        to: '/roles',
        search: { ...route, tab: 'application', editor: mode, role: role.id },
        resetScroll: false,
      })
      return
    }
    const fromDetails = view?.id === role.id
    const request = new AbortController()
    detailRequest.current = request
    if (mode === 'view') {
      restoreViewFocus.current = false
      viewOpener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      setView(null)
      setViewPending(true)
    }
    setDetailBusy(true)
    setError(null)
    try {
      const actual = await getRole(role.id, request.signal)
      if (request.signal.aborted || detailRequest.current !== request) return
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
      if (mode === 'duplicate') {
        setView(null)
        setDuplicateRequest({ role: actual, fromDetails })
        return
      }
      if (mode === 'archive' || mode === 'restore') {
        setView(null)
        setOperation({ kind: mode, role: actual })
        return
      }
    } catch (e) {
      if (!request.signal.aborted && detailRequest.current === request) {
        if (mode === 'view') restoreViewFocus.current = true
        setError(e)
      }
    } finally {
      if (detailRequest.current === request) {
        detailRequest.current = null
        setViewPending(false)
        setDetailBusy(false)
      }
    }
  }
  function cancelDuplicate() {
    if (duplicateRequest?.fromDetails) setView(duplicateRequest.role)
    setDuplicateRequest(null)
  }
  function confirmDuplicate() {
    const role = duplicateRequest?.role
    if (!role || !mayChange(role) || role.archived) return
    setDuplicateRequest(null)
    duplicateNotice.current = role.id
    directoryScroll.current = window.scrollY
    focusAfterEditor.current = true
    void navigate({
      to: '/roles',
      search: {
        ...route,
        tab: 'application',
        editor: 'duplicate',
        role: role.id,
      },
      resetScroll: false,
    }).catch(() => {
      duplicateNotice.current = null
    })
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
      qc.setQueryData(['roles', accountId, 'editor', editor.id], latest)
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
      skeleton: 'title',
      label: t('Role', 'Peran'),
      sortable: true,
      required: true,
      cell: identity,
    },
    {
      id: 'assigned_users',
      skeleton: 'count',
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
    {
      id: 'status',
      skeleton: 'badge',
      label: t('Status', 'Status'),
      cell: badge,
    },
  ]
  const actions: DataRowAction<AppRole>[] = [
    {
      label: t('View details', 'Lihat detail'),
      icon: Eye,
      onSelect: (r) => void select(r, 'view'),
    },
    {
      label: t('View assignments', 'Lihat penetapan'),
      icon: UsersRound,
      available: () => canAssignments,
      onSelect: openAssignments,
    },
    {
      label: t('Edit role', 'Edit peran'),
      icon: Pencil,
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'edit'),
    },
    {
      label: t('Duplicate role', 'Duplikat peran'),
      icon: Copy,
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'duplicate'),
    },
    {
      label: t('Restore role', 'Pulihkan peran'),
      icon: ArchiveRestore,
      available: (r) => mayChange(r) && r.archived,
      onSelect: (r) => void select(r, 'restore'),
    },
    {
      label: t('Archive role', 'Arsipkan peran'),
      icon: Archive,
      destructive: true,
      available: (r) => mayChange(r) && !r.archived,
      onSelect: (r) => void select(r, 'archive'),
    },
  ]
  if (denied) return <SettingsError code={403} />
  const proofTitle =
    operation?.kind === 'archive'
      ? t('Archive role?', 'Arsipkan peran?')
      : operation?.kind === 'restore'
        ? t('Restore role?', 'Pulihkan peran?')
        : t('Review role changes', 'Tinjau perubahan peran')
  return (
    <div className="min-w-0 space-y-4">
      {!routeKey && (
        <>
          <RolesDirectoryHeader
            tab="application"
            appVisible
            teamVisible={teamVisible}
            appCreate={canManage}
            appCreatePending={
              manageCapability &&
              !denied &&
              (query.isPending || query.isFetching)
            }
            teamCreate={teamVisible}
            onTabChange={(tab) =>
              update({ tab }, { reset: true, resetScroll: true })
            }
            onCreate={(kind) => {
              if (kind === 'application') openCreate()
              else if (teamVisible)
                void navigate({
                  to: '/roles',
                  search: { tab: 'team', editor: 'create' },
                })
            }}
          />
          <AccessToolbar
            search={filters.search}
            onSearch={(value) => filter({ search: value.slice(0, 120) })}
            placeholder={t('Search roles…', 'Cari peran…')}
            filters={[
              {
                label: t('Role status', 'Status peran'),
                value: filters.status,
                options: [
                  { value: 'all', label: t('All statuses', 'Semua status') },
                  { value: 'active', label: t('Active', 'Aktif') },
                  { value: 'archived', label: t('Archived', 'Diarsipkan') },
                ],
                onChange: (value) => {
                  if (
                    value === 'all' ||
                    value === 'active' ||
                    value === 'archived'
                  )
                    filter({ status: value })
                },
              },
            ]}
            order={
              <DataTableOrder
                locale={locale}
                columns={columns}
                columnId={filters.sort}
                direction={filters.direction}
                label={t('Sort roles', 'Urutkan peran')}
                ascendingLabel={t('Ascending', 'Naik')}
                descendingLabel={t('Descending', 'Turun')}
                compact
                onSelect={(id, direction) => {
                  if (id === 'name' || id === 'assigned_users')
                    filter({ sort: id, direction })
                }}
              />
            }
            canClear={!!filters.search || filters.status !== 'all'}
            onClear={() => filter({ search: '', status: 'all' })}
          />
          {error != null && !editor && <AuthError error={error} />}
          <DataTable
            rows={query.data?.items ?? []}
            rowId={(r) => r.id}
            rowLabel={(r) => r.name}
            locale={locale}
            columns={columns}
            hiddenColumns={[]}
            actions={actions}
            getRowAction={() => actions[0]}
            compactMobile={{
              skeletonSummary: ['badge'],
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
              summary: badge,
              summaryColumnIds: ['status'],
              orderInToolbar: true,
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
            loading={query.isPending || query.isPlaceholderData}
            refreshing={query.isFetching}
            error={query.isError}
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
        </>
      )}
      {routeKey &&
        (!editor ||
          editorKey !== routeKey ||
          lostManage ||
          editorUnavailable) && (
          <div className="space-y-4">
            <Button
              variant="text"
              className="min-h-11 px-0"
              onClick={() => clearEditor()}
            >
              <ArrowLeft aria-hidden />
              {t('Back to Roles', 'Kembali ke Peran')}
            </Button>
            {lostManage || editorUnavailable ? (
              <SettingsError code={403} />
            ) : selectedRole.isError ? (
              <AuthError error={selectedRole.error} />
            ) : (
              <RoleEditorSkeleton mode={route.editor} />
            )}
          </div>
        )}
      {routeKey &&
        editor &&
        editorKey === routeKey &&
        !lostManage &&
        !editorUnavailable && (
          <RoleEditorPage
            editor={editor}
            groups={groups}
            busy={!!operation || detailBusy}
            readOnly={
              !fresh ||
              (!!route.role &&
                (selectedRole.isFetching || selectedRole.isError))
            }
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
      {(viewPending || view) && !denied && (
        <RoleReadDialog
          role={view}
          groups={groups}
          onClose={closeView}
          onRestoreFocus={() => {
            if (!restoreViewFocus.current) return
            restoreViewFocus.current = false
            if (viewOpener.current?.isConnected)
              viewOpener.current.focus({ preventScroll: true })
          }}
          onAssignments={
            view && canAssignments ? () => openAssignments(view) : undefined
          }
          busy={detailBusy}
          onEdit={
            view && mayChange(view) && !view.archived
              ? () => void select(view, 'edit')
              : undefined
          }
          onDuplicate={
            view && mayChange(view) && !view.archived
              ? () => void select(view, 'duplicate')
              : undefined
          }
          onArchive={
            view && mayChange(view) && !view.archived
              ? () => void select(view, 'archive')
              : undefined
          }
          onRestore={
            view && mayChange(view) && view.archived
              ? () => void select(view, 'restore')
              : undefined
          }
        />
      )}
      {assigned && !lostAssignments && (
        <RoleAssignmentsDialog
          name={assigned.name}
          protectedRole={assigned.protected}
          data={
            assignmentQuery.isSuccess && !assignmentQuery.isFetching
              ? assignmentQuery.data
              : undefined
          }
          loading={assignmentQuery.isPending || assignmentQuery.isFetching}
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
      {operation &&
        !lostManage &&
        !(operation.kind === 'save' && editorUnavailable) && (
          <RoleProofDialog
            accountId={accountId}
            authorityReady={fresh && !conflict}
            wide={operation.kind === 'save'}
            title={proofTitle}
            description={
              operation.kind === 'save'
                ? t(
                    'Confirm the permissions and scope before saving.',
                    'Konfirmasi izin dan lingkup sebelum menyimpan.',
                  )
                : t(
                    'Review the selected role and its access impact.',
                    'Tinjau peran yang dipilih dan dampak aksesnya.',
                  )
            }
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
                <AccessTargetSummary
                  target={{
                    label: t(
                      'Target application role',
                      'Peran aplikasi target',
                    ),
                    name: operation.role.name,
                  }}
                >
                  <div className="space-y-2">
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
                  </div>
                </AccessTargetSummary>
              ) : operation.kind === 'restore' ? (
                <AccessTargetSummary
                  target={{
                    label: t(
                      'Target application role',
                      'Peran aplikasi target',
                    ),
                    name: operation.role.name,
                  }}
                >
                  <p>
                    {t(
                      'The definition becomes available for assignment again. Previous user assignments will not be restored.',
                      'Definisi tersedia kembali untuk penetapan. Penetapan pengguna sebelumnya tidak dipulihkan.',
                    )}
                  </p>
                </AccessTargetSummary>
              ) : editor ? (
                <RoleChangeSummary editor={editor} groups={groups} />
              ) : null
            }
            onClose={() => setOperation(null)}
            onCommit={async () => {
              if (!fresh)
                throw new Error(
                  t(
                    'Refresh role access before continuing.',
                    'Perbarui akses peran sebelum melanjutkan.',
                  ),
                )
              await commit()
            }}
            onError={onProofError}
          />
        )}
      <AlertDialog
        open={!!duplicateRequest && !lostManage}
        onOpenChange={(open) => {
          if (!open) cancelDuplicate()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Duplicate role?', 'Duplikat peran?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('Create a new draft from ', 'Buat draf baru dari ')}
              <strong>{duplicateRequest?.role.name}</strong>
              {t(
                '. Permissions and description are copied, but user assignments are not. No new role is saved yet.',
                '. Izin dan deskripsi disalin, tetapi penetapan pengguna tidak. Peran baru belum disimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter layout="adaptive">
            <AlertDialogCancel className="min-h-11" onClick={cancelDuplicate}>
              {t('Cancel', 'Batal')}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={
                !duplicateRequest ||
                !mayChange(duplicateRequest.role) ||
                duplicateRequest.role.archived
              }
              onClick={(event) => {
                event.preventDefault()
                confirmDuplicate()
              }}
            >
              {t('Duplicate role', 'Duplikat peran')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
          <AlertDialogFooter layout="adaptive">
            <AlertDialogCancel
              className="min-h-11"
              onClick={() => {
                setConfirm(null)
                if (blocker.status === 'blocked') blocker.reset()
              }}
            >
              {t('Keep editing', 'Lanjutkan edit')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="min-h-11"
              onClick={() => {
                if (blocker.status === 'blocked') {
                  clearEditor(false)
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
