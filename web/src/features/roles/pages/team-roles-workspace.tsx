import { TeamIcon } from '@/components/shared/team-icon'
import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { DirectoryLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { validateRolesSearch } from '@/features/access-management/route-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker, useNavigate } from '@tanstack/react-router'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Copy,
  Eye,
  Lock,
  Pencil,
  UsersRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import {
  DataTable,
  DataTableOrder,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  AccessToolbar,
  AccessLoadState,
} from '@/features/access-management/components/access-presentation'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { AuthError, useAuthLanguage, useSessionRefresh } from '@/features/auth'
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { SettingsError } from '@/features/settings/components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import {
  changeTeamRoleState,
  getTeam,
  getTeamRoles,
  getAllTeamRoles,
  getTeamMembers,
  type DirectoryTeamRole,
  getTeamRole,
  getTeams,
  saveTeamRole,
  type TeamDetail,
  type TeamRole,
} from '@/features/teams/api/teams-client'
import { TeamStatus } from '@/features/teams/pages/teams-page'
import { TeamStateFlow } from '@/features/teams/components/team-state-flow'
import {
  RoleEditorPage,
  RoleEditorSkeleton,
  type RoleDraft,
  type RoleEditorState,
} from '../components/role-editor-page'
import { RoleAssignmentsDialog } from '../components/role-assignments-dialog'
import { RoleReadDialog } from '../components/role-read-dialog'
import { RoleChangeSummary } from '../components/role-change-summary'
import { RoleProofDialog } from '../components/role-proof-dialog'
import { RolesDirectoryHeader } from '../components/roles-directory-header'
import {
  permissionMap,
  roleDraftSame,
  type PermissionGroup,
  type RolePermission,
} from '../permission-draft'

const emptyDraft: RoleDraft = { name: '', description: '', permissions: [] }
const groupNames = {
  administration: ['Team administration', 'Administrasi tim'],
  activity: ['Activity', 'Aktivitas'],
  audit: ['Audit', 'Audit'],
  analytics: ['Analytics', 'Analitik'],
  chat: ['Chat', 'Chat'],
  announcements: ['Announcements', 'Pengumuman'],
  other: ['Team permissions', 'Izin tim'],
} as const
function teamGroups(catalog: readonly RolePermission[]): PermissionGroup[] {
  const groups = new Map<string, PermissionGroup>()
  for (const permission of catalog) {
    const key = permission.key.split('.')[1]
    const groupKey =
      key === 'members' || key === 'join_codes'
        ? 'administration'
        : key === 'activity' ||
            key === 'audit' ||
            key === 'analytics' ||
            key === 'chat' ||
            key === 'announcements'
          ? key
          : 'other'
    let group = groups.get(groupKey)
    if (!group) {
      const labels = groupNames[groupKey]
      group = {
        key: groupKey,
        label_en: labels[0],
        label_id: labels[1],
        permissions: [],
      }
      groups.set(groupKey, group)
    }
    group.permissions.push(permission)
  }
  return Array.from(groups.values())
}
function TeamPicker({
  accountId,
  team,
  teamId,
  pendingLabel,
  activeOnly,
  disabled,
  compact = false,
  onChange,
}: {
  accountId: string
  team?: TeamDetail
  teamId: string
  pendingLabel?: string
  activeOnly: boolean
  disabled?: boolean
  compact?: boolean
  onChange: (value: string, label?: string) => void
}) {
  const { t } = useAuthLanguage()
  const [search, setSearch] = useState('')
  const query = useFilteredQuery({
    filterScope: [accountId, 'team-role-picker'],
    queryKey: ['team-admin', accountId, 'role-team-picker', activeOnly, search],
    queryFn: ({ signal }) =>
      getTeams(
        {
          search,
          page: 1,
          status: activeOnly ? 'active' : 'all',
          sort: 'name',
          direction: 'asc',
        },
        signal,
      ),
    enabled: !disabled,
    retry: false,
    staleTime: 0,
  })
  const allTeams = compact && !activeOnly
  const options = [
    ...(allTeams ? [{ value: 'all', label: t('All teams', 'Semua tim') }] : []),
    ...(query.isSuccess && !query.isFetching
      ? query.data.items
          .filter((item) => !activeOnly || item.active)
          .map((item) => ({
            value: item.id,
            label:
              item.name +
              (item.active ? '' : ' · ' + t('Archived', 'Diarsipkan')),
          }))
      : []),
  ]
  return (
    <div
      className={
        compact
          ? 'min-w-0 max-w-full flex-[1_1_10rem] max-[359px]:basis-full sm:max-w-72 sm:flex-initial'
          : 'min-w-0 space-y-2'
      }
    >
      <SearchableOptionSelect
        label={t('Team', 'Tim')}
        hideLabel={compact}
        compact={compact}
        value={allTeams && !teamId ? 'all' : teamId}
        options={options}
        disabled={disabled}
        searchable
        responsiveSheet
        allowClear={!activeOnly && (!allTeams || !!teamId)}
        remoteSearch={{
          onQueryChange: (value) => setSearch(value.slice(0, 100)),
          pending: query.isFetching || query.isPending,
          selectedOption: team
            ? {
                value: team.id,
                label:
                  team.name +
                  (team.active ? '' : ' · ' + t('Archived', 'Diarsipkan')),
              }
            : teamId
              ? {
                  value: teamId,
                  label: pendingLabel ?? t('Loading team…', 'Memuat tim…'),
                }
              : undefined,
          loadingLabel: t('Finding teams…', 'Mencari tim…'),
        }}
        messages={{
          select: compact
            ? t('All teams', 'Semua tim')
            : t('Select team', 'Pilih tim'),
          search: t('Search eligible teams…', 'Cari tim yang memenuhi syarat…'),
          clear: t('Clear', 'Hapus'),
          clearSearch: t('Clear search', 'Hapus pencarian'),
          current: t('Current selection', 'Pilihan saat ini'),
          empty: t(
            'No eligible teams found. Refine your search.',
            'Tidak ada tim yang memenuhi syarat. Persempit pencarian.',
          ),
          count: (count) =>
            Math.max(0, count - (allTeams ? 1 : 0)) + ' ' + t('teams', 'tim'),
          close: t('Close', 'Tutup'),
          expand: t('Expand options', 'Perluas opsi'),
          collapse: t('Collapse options', 'Perkecil opsi'),
        }}
        onChange={(value) => {
          if (allTeams && value === 'all') return onChange('')
          const option = options.find((item) => item.value === value)
          if (!value || option) onChange(value, option?.label)
        }}
      />
      {query.isError && <AuthError error={query.error} />}
    </div>
  )
}

type Action = {
  teamId: string
  roleId: string
  kind: 'view' | 'assignments' | 'duplicate' | 'archive' | 'restore'
  version: number
}
export function TeamRolesWorkspace({
  accountId,
  appVisible,
  appManage,
}: {
  accountId: string
  appVisible: boolean
  appManage: boolean
}) {
  const { t, language } = useAuthLanguage()
  const { value: route, update } = usePageRouteState(validateRolesSearch)
  const navigate = useNavigate(),
    qc = useQueryClient(),
    refresh = useSessionRefresh()
  const teamId = route.team ?? ''
  const routeKey = route.editor
    ? [teamId, route.editor, route.role ?? ''].join(':')
    : ''
  const filters = {
    search: route.search ?? '',
    status: route.status ?? 'all',
    direction: route.direction ?? 'asc',
    page: route.page ?? 1,
  }
  const [returnTeam, setReturnTeam] = useState<{ team: string } | null>(null)
  const [pickedTeam, setPickedTeam] = useState<{
    id: string
    label: string
  } | null>(null)
  const [draftState, setDraftState] = useState<{
    key: string
    editor: RoleEditorState
  } | null>(null)
  const readOpener = useRef<HTMLElement | null>(null)
  const restoreReadFocus = useRef(false)
  const [action, setAction] = useState<Action | null>(null),
    [proof, setProof] = useState(false)
  const [error, setError] = useState<unknown>(null),
    [stale, setStale] = useState(false),
    [discard, setDiscard] = useState<'close' | 'reload' | null>(null)
  const scopeTeamId = teamId || action?.teamId || ''
  const [assignmentSearch, setAssignmentSearch] = useState('')
  const [assignmentPage, setAssignmentPage] = useState(1)
  const teamQuery = useQuery({
    queryKey: ['team-admin', accountId, scopeTeamId, 'detail'],
    queryFn: ({ signal }) => getTeam(scopeTeamId, signal),
    enabled: !!scopeTeamId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const team =
    teamQuery.isSuccess &&
    teamQuery.data.id === scopeTeamId &&
    teamQuery.data.capabilities.view_roles
      ? teamQuery.data
      : undefined
  const teamFresh = !!team && !teamQuery.isFetching
  const manage = teamFresh && team.active && team.capabilities.manage_roles
  const listQuery = useFilteredQuery({
    filterScope: [accountId, scopeTeamId, 'team-role-directory'],
    queryKey: [
      'team-admin',
      accountId,
      scopeTeamId,
      'roles',
      filters.page,
      filters.search,
      filters.status,
      filters.direction,
    ],
    queryFn: ({ signal }) =>
      getTeamRoles(
        scopeTeamId,
        { ...filters, search: filters.search, sort: 'name' },
        signal,
      ),
    enabled: !!team,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const allQuery = useFilteredQuery({
    filterScope: [accountId, 'all-team-role-directory'],
    queryKey: [
      'team-admin',
      accountId,
      'all-roles',
      filters.page,
      filters.search,
      filters.status,
      filters.direction,
    ],
    queryFn: ({ signal }) =>
      getAllTeamRoles(
        { ...filters, search: filters.search, sort: 'name' },
        signal,
      ),
    enabled: !teamId && !route.editor,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const fresh = teamFresh && listQuery.isSuccess && !listQuery.isFetching
  const detailId =
    route.editor !== 'create' && route.editor
      ? route.role
      : action?.teamId === scopeTeamId
        ? action.roleId
        : undefined
  const detailQuery = useQuery({
    queryKey: ['team-admin', accountId, scopeTeamId, 'role-detail', detailId],
    queryFn: ({ signal }) => getTeamRole(scopeTeamId, detailId!, signal),
    enabled: !!team && !!detailId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const detail =
    detailQuery.isSuccess &&
    detailQuery.data.team_id === scopeTeamId &&
    detailQuery.data.role.id === detailId
      ? detailQuery.data
      : undefined
  const detailFresh =
    teamFresh &&
    !!detail &&
    !detailQuery.isFetching &&
    detail.team_version === team.version
  const groups = useMemo(
    () =>
      teamGroups(
        (route.editor && route.editor !== 'create') || action
          ? (detail?.permission_catalog ?? [])
          : (listQuery.data?.permission_catalog ?? []),
      ),
    [
      route.editor,
      action,
      detail?.permission_catalog,
      listQuery.data?.permission_catalog,
    ],
  )
  const listCatalog = useMemo(
    () => permissionMap(teamGroups(listQuery.data?.permission_catalog ?? [])),
    [listQuery.data?.permission_catalog],
  )
  const catalog = useMemo(() => permissionMap(groups), [groups])
  const eligible = (
    role: Pick<TeamRole, 'permissions'>,
    source = listCatalog,
  ) => role.permissions.every((key) => source.get(key)?.grantable === true)
  const denied =
    accessDenied(teamQuery.error) ||
    accessDenied(listQuery.error) ||
    (!teamId && accessDenied(allQuery.error)) ||
    (!!teamId && teamQuery.isSuccess && !team)
  const lostAuthority =
    denied || (!!team && (!team.active || !team.capabilities.manage_roles))
  const unavailable =
    detail && (!detail.role.active || !eligible(detail.role, catalog))
  const editor = draftState?.key === routeKey ? draftState.editor : null
  // A new create scope keeps the form shell mounted, never the previous team's draft.
  const displayEditor =
    editor ??
    (route.editor === 'create'
      ? {
          mode: 'create' as const,
          id: null,
          version: null,
          assignedUsers: 0,
          original: emptyDraft,
          draft: emptyDraft,
        }
      : null)
  const pendingTeamLabel =
    pickedTeam?.id === teamId ? pickedTeam.label : undefined
  const scopeReady = !!editor && !!manage && fresh && editor.version !== null
  const dirty = !!editor && !roleDraftSame(editor.original, editor.draft)
  const conflict =
    stale ||
    !!(
      editor &&
      editor.version !== null &&
      team &&
      editor.version !== team.version
    )
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(dirty, current.pathname, next.pathname) ||
      (dirty &&
        current.pathname === next.pathname &&
        JSON.stringify(current.search) !== JSON.stringify(next.search)),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      if (!routeKey || lostAuthority) {
        setDraftState(null)
        setProof(false)
        setStale(false)
        setDiscard(null)
        return
      }
      if (draftState?.key === routeKey) {
        // For new team selection (no scope) the next exact team version is pinned once available.
        if (draftState.editor.version === null && manage && fresh)
          setDraftState((old) =>
            old?.key === routeKey
              ? { ...old, editor: { ...old.editor, version: team!.version } }
              : old,
          )
        return
      }
      if (route.editor === 'create') {
        if (teamId && (!manage || !fresh)) return
        setDraftState({
          key: routeKey,
          editor: {
            mode: 'create',
            id: null,
            version: team?.version ?? null,
            assignedUsers: 0,
            original: emptyDraft,
            draft: { ...emptyDraft, permissions: [] },
          },
        })
      } else {
        if (!manage || !detailFresh || !detail || unavailable) return
        const source = detail.role
        const original = {
          name: source.name,
          description: source.description ?? '',
          permissions: [...source.permissions],
        }
        setDraftState({
          key: routeKey,
          editor:
            route.editor === 'duplicate'
              ? {
                  mode: 'duplicate',
                  id: null,
                  version: detail.team_version,
                  assignedUsers: 0,
                  original: emptyDraft,
                  draft: {
                    ...original,
                    name:
                      source.name.slice(
                        0,
                        120 - t(' copy', ' salinan').length,
                      ) + t(' copy', ' salinan'),
                  },
                }
              : {
                  mode: 'edit',
                  id: source.id,
                  version: detail.team_version,
                  assignedUsers: source.members,
                  original,
                  draft: { ...original },
                },
        })
      }
      setError(null)
      setStale(false)
      setProof(false)
    })
    return () => {
      cancelled = true
    }
  }, [
    routeKey,
    route.editor,
    teamId,
    team?.version,
    manage,
    fresh,
    detailFresh,
    detail,
    unavailable,
    lostAuthority,
    draftState,
    t,
  ])
  useEffect(() => {
    if (
      action &&
      ((!!teamId && action.teamId !== teamId) ||
        denied ||
        accessDenied(detailQuery.error) ||
        (action.kind !== 'view' &&
          action.kind !== 'assignments' &&
          lostAuthority))
    )
      queueMicrotask(() => setAction(null))
  }, [action, teamId, denied, detailQuery.error, lostAuthority])
  function filter(next: Partial<typeof filters>) {
    const value = { ...filters, ...next }
    update(
      {
        tab: 'team',
        search: value.search || undefined,
        status: value.status === 'all' ? undefined : value.status,
        sort: undefined,
        direction: value.direction === 'asc' ? undefined : value.direction,
        page: (next.page ?? 1) > 1 ? next.page : undefined,
      },
      { replace: Object.keys(next).length === 1 && 'search' in next },
    )
  }
  function directory() {
    setDraftState(null)
    setReturnTeam(null)
    setProof(false)
    setDiscard(null)
    setError(null)
    setStale(false)
    void navigate({
      to: '/roles',
      search: {
        ...route,
        tab: 'team',
        team: returnTeam ? returnTeam.team || undefined : route.team,
        editor: undefined,
        role: undefined,
      },
      replace: true,
      ignoreBlocker: true,
    })
  }
  function closeEditor() {
    if (dirty) setDiscard('close')
    else directory()
  }
  function pickTeam(id: string, label?: string) {
    if (id === teamId) return
    if (label) setPickedTeam({ id, label })
    update(
      { tab: 'team', team: id || undefined, page: undefined },
      { resetScroll: route.editor !== 'create' },
    )
  }
  const directoryFresh = teamId
    ? fresh
    : allQuery.isSuccess && !allQuery.isFetching
  const toDirectoryRole = (role: TeamRole): DirectoryTeamRole => ({
    ...role,
    team_id: team!.id,
    team_name: team!.name,
    team_icon: team!.icon,
    team_active: team!.active,
    team_version: team!.version,
    can_manage: !!manage && eligible(role),
  })
  const assignmentQuery = useFilteredQuery({
    filterScope: [accountId, scopeTeamId, detailId, 'team-role-assignments'],
    queryKey: [
      'team-admin',
      accountId,
      scopeTeamId,
      'role-assignments',
      detailId,
      assignmentSearch,
      assignmentPage,
    ],
    queryFn: ({ signal }) =>
      getTeamMembers(
        scopeTeamId,
        {
          search: assignmentSearch,
          status: 'all',
          page: assignmentPage,
          role_id: detailId,
        },
        signal,
      ),
    enabled:
      action?.kind === 'assignments' &&
      detailFresh &&
      !!team?.capabilities.view_members,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  function select(role: DirectoryTeamRole, kind: Action['kind'] | 'edit') {
    if (!directoryFresh) return
    if (kind !== 'view' && kind !== 'assignments' && !role.can_manage) return
    if (kind === 'view') {
      restoreReadFocus.current = false
      readOpener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
    }
    if (kind === 'assignments') {
      setAssignmentSearch('')
      setAssignmentPage(1)
    }
    if (kind === 'edit') {
      if (!role.active) return
      setReturnTeam({ team: teamId })
      setAction(null)
      void navigate({
        to: '/roles',
        search: {
          ...route,
          tab: 'team',
          team: role.team_id,
          editor: 'edit',
          role: role.id,
        },
      })
    } else
      setAction({
        teamId: role.team_id,
        roleId: role.id,
        kind,
        version: role.team_version,
      })
  }
  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['team-admin', accountId] }),
      qc.invalidateQueries({ queryKey: ['team-workspace', accountId] }),
      refresh().catch(() => {}),
    ])
  }
  async function save() {
    if (
      !manage ||
      !fresh ||
      !team ||
      !editor ||
      conflict ||
      editor.version === null ||
      editor.version !== team.version ||
      (route.editor !== 'create' && !detailFresh) ||
      !editor.draft.permissions.every(
        (key) =>
          catalog.get(key)?.grantable === true &&
          catalog
            .get(key)!
            .requires.every((required) =>
              editor.draft.permissions.includes(required),
            ),
      )
    )
      throw new ApiHttpError(409)
    await saveTeamRole(team.id, editor.id, {
      version: editor.version,
      name: editor.draft.name.trim(),
      description: editor.draft.description.trim(),
      permissions: editor.draft.permissions,
    })
    notifyPortal({
      operationId: 'team-role.saved',
      title: t('Team role saved', 'Peran tim disimpan'),
      variant: 'success',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
    directory()
    await refreshAll()
  }
  function proofError(cause: unknown) {
    if (cause instanceof ApiHttpError && cause.status === 409) {
      setProof(false)
      setStale(true)
      setError(cause)
      void teamQuery.refetch()
      void detailQuery.refetch()
    } else setError(cause)
  }
  const roleIdentity = (role: DirectoryTeamRole) => (
    <div className="min-w-0 whitespace-normal">
      <p className="break-words font-semibold [overflow-wrap:anywhere]">
        {role.name}
      </p>
      {role.description && (
        <p className="break-words text-xs text-muted-foreground">
          {role.description}
        </p>
      )}
    </div>
  )
  const columns: DataColumn<DirectoryTeamRole>[] = [
    {
      id: 'name',
      skeleton: 'title',
      label: t('Role', 'Peran'),
      required: true,
      sortable: true,
      cell: roleIdentity,
    },
    {
      id: 'team',
      skeleton: 'title',
      label: t('Team', 'Tim'),
      required: true,
      cell: (role) => (
        <div className="flex min-w-0 max-w-64 items-center gap-2 whitespace-normal">
          <TeamIcon
            name={role.team_name}
            icon={role.team_icon}
            className="size-8"
          />
          <div className="min-w-0">
            <p className="font-medium [overflow-wrap:anywhere]">
              {role.team_name}
            </p>
            {!role.team_active && (
              <p className="text-xs text-muted-foreground">
                {t('Archived team', 'Tim diarsipkan')}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'members',
      skeleton: 'count',
      label: t('Members', 'Anggota'),
      cell: (role) =>
        directoryFresh ? (
          <button
            type="button"
            className="min-h-11 tabular-nums font-medium underline-offset-4 hover:underline"
            aria-label={
              t('View assignments for ', 'Lihat penetapan untuk ') +
              role.name +
              ' · ' +
              role.team_name
            }
            onClick={() => select(role, 'assignments')}
          >
            {role.members ?? '—'}
          </button>
        ) : (
          (role.members ?? '—')
        ),
    },
    {
      id: 'permissions',
      skeleton: 'count',
      label: t('Permissions', 'Izin'),
      cell: (role) => role.permissions.length,
    },
    {
      id: 'status',
      skeleton: 'badge',
      label: t('Status', 'Status'),
      cell: (role) => <TeamStatus active={role.active} />,
    },
  ]
  const actions: DataRowAction<DirectoryTeamRole>[] = [
    {
      label: t('View details', 'Lihat detail'),
      icon: Eye,
      available: () => directoryFresh,
      onSelect: (role) => select(role, 'view'),
    },
    {
      label: t('View assignments', 'Lihat penetapan'),
      icon: UsersRound,
      available: () => directoryFresh,
      onSelect: (role) => select(role, 'assignments'),
    },
    {
      label: t('Edit role', 'Edit peran'),
      icon: Pencil,
      available: (role) => directoryFresh && role.can_manage && role.active,
      onSelect: (role) => select(role, 'edit'),
    },
    {
      label: t('Duplicate role', 'Duplikat peran'),
      icon: Copy,
      available: (role) => directoryFresh && role.can_manage && role.active,
      onSelect: (role) => select(role, 'duplicate'),
    },
    {
      label: t('Restore role', 'Pulihkan peran'),
      icon: ArchiveRestore,
      available: (role) => directoryFresh && role.can_manage && !role.active,
      onSelect: (role) => select(role, 'restore'),
    },
    {
      label: t('Archive role', 'Arsipkan peran'),
      icon: Archive,
      destructive: true,
      available: (role) => directoryFresh && role.can_manage && role.active,
      onSelect: (role) => select(role, 'archive'),
    },
  ]
  const exactAction =
    action &&
    action.teamId === scopeTeamId &&
    detailFresh &&
    detail &&
    detail.role.id === action.roleId
      ? action
      : null
  const canAction = !!(
    exactAction &&
    manage &&
    detail &&
    detail.team_version === exactAction.version &&
    eligible(detail.role, catalog)
  )
  const teamPicker = (
    <TeamPicker
      accountId={accountId}
      team={team}
      teamId={teamId}
      pendingLabel={pendingTeamLabel}
      activeOnly={route.editor === 'create'}
      disabled={proof}
      onChange={pickTeam}
    />
  )
  return (
    <div className="min-w-0 space-y-5">
      {!route.editor && (
        <>
          <RolesDirectoryHeader
            tab="team"
            appVisible={appVisible}
            teamVisible
            appCreate={appManage}
            teamCreate
            onTabChange={(tab) =>
              update({ tab }, { reset: true, resetScroll: true })
            }
            onCreate={(kind) => {
              setReturnTeam({ team: teamId })
              void navigate({
                to: '/roles',
                search:
                  kind === 'application'
                    ? { tab: kind, editor: 'create' }
                    : {
                        tab: kind,
                        editor: 'create',
                        ...(team?.active ? { team: team.id } : {}),
                      },
              })
            }}
          />
          <AccessToolbar
            search={filters.search}
            onSearch={(search) => filter({ search: search.slice(0, 100) })}
            placeholder={t('Search roles…', 'Cari peran…')}
            filters={[
              {
                label: t('Role status', 'Status peran'),
                value: filters.status,
                options: [
                  {
                    value: 'all',
                    label: t('All statuses', 'Semua status'),
                  },
                  { value: 'active', label: t('Active', 'Aktif') },
                  {
                    value: 'archived',
                    label: t('Archived', 'Diarsipkan'),
                  },
                ],
                onChange: (status) => {
                  if (
                    status === 'all' ||
                    status === 'active' ||
                    status === 'archived'
                  )
                    filter({ status })
                },
              },
            ]}
            facets={
              <TeamPicker
                accountId={accountId}
                team={teamId ? team : undefined}
                teamId={teamId}
                pendingLabel={pendingTeamLabel}
                activeOnly={false}
                compact
                onChange={pickTeam}
              />
            }
            order={
              <DataTableOrder
                locale={language}
                columns={columns}
                columnId="name"
                direction={filters.direction}
                label={t('Sort roles', 'Urutkan peran')}
                ascendingLabel={t('Ascending', 'Naik')}
                descendingLabel={t('Descending', 'Turun')}
                compact
                onSelect={(_, direction) => filter({ direction })}
              />
            }
            canClear={!!filters.search || filters.status !== 'all'}
            onClear={() => filter({ search: '', status: 'all' })}
          />
          {denied ? (
            <SettingsError code={403} />
          ) : (
            <AccessLoadState
              loading={!!teamId && teamQuery.isPending}
              fallback={
                <DirectoryLoadingSkeleton
                  label={t('Loading roles', 'Memuat peran')}
                  variant="team-roles"
                />
              }
              error={teamId ? teamQuery.error : null}
              onRetry={() => void teamQuery.refetch()}
            >
              {(!teamId || team) && (
                <>
                  <DataTable
                    rows={
                      teamId
                        ? (listQuery.data?.items ?? []).map(toDirectoryRole)
                        : (allQuery.data?.items ?? [])
                    }
                    rowId={(role) => role.id}
                    rowLabel={(role) => role.name + ' · ' + role.team_name}
                    columns={columns}
                    hiddenColumns={[]}
                    actions={actions}
                    getRowAction={() => actions[0]}
                    locale={language}
                    compactMobile={{
                      skeletonSummary: ['text', 'badge'],
                      identity: roleIdentity,
                      summary: (role) => (
                        <div className="grid w-full min-w-0 gap-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <TeamIcon
                              name={role.team_name}
                              icon={role.team_icon}
                              className="size-7"
                            />
                            <p className="min-w-0 [overflow-wrap:anywhere]">
                              <span className="font-medium">
                                {t('Team', 'Tim')}:{' '}
                              </span>
                              <span>{role.team_name}</span>
                              {!role.team_active && (
                                <span>
                                  {' · '}
                                  {t('Archived team', 'Tim diarsipkan')}
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="sr-only">
                              {t('Role status', 'Status peran')}
                            </span>
                            <TeamStatus active={role.active} />
                          </div>
                        </div>
                      ),
                      summaryColumnIds: ['team', 'status'],
                      orderInToolbar: true,
                      sortLabel: t('Sort roles', 'Urutkan peran'),
                      ascendingLabel: t('Ascending', 'Naik'),
                      descendingLabel: t('Descending', 'Turun'),
                    }}
                    sort={{
                      columnId: 'name',
                      direction: filters.direction,
                      onChange: () =>
                        filter({
                          direction:
                            filters.direction === 'asc' ? 'desc' : 'asc',
                        }),
                      onSelect: (_, direction) => filter({ direction }),
                    }}
                    navigation={{
                      mode: 'pagination',
                      page:
                        (teamId ? listQuery.data : allQuery.data)?.page ?? 1,
                      pageSize:
                        (teamId ? listQuery.data : allQuery.data)?.per_page ??
                        20,
                      total:
                        (teamId ? listQuery.data : allQuery.data)?.total ?? 0,
                      onPageChange: (page) => filter({ page }),
                    }}
                    loading={teamId ? listQuery.isPending : allQuery.isPending}
                    refreshing={
                      teamId ? listQuery.isFetching : allQuery.isFetching
                    }
                    error={teamId ? listQuery.isError : allQuery.isError}
                    onRetry={() =>
                      void (teamId ? listQuery.refetch() : allQuery.refetch())
                    }
                    emptyTitle={t(
                      'No matching roles',
                      'Tidak ada peran yang cocok',
                    )}
                  />
                  <p className="flex items-start gap-2 text-xs text-muted-foreground">
                    <Lock className="size-4 shrink-0" />
                    {t(
                      'Team Admin is a protected membership grant, not an editable team role.',
                      'Admin Tim adalah penetapan keanggotaan dilindungi, bukan peran tim yang dapat diedit.',
                    )}
                  </p>
                </>
              )}
            </AccessLoadState>
          )}
        </>
      )}
      {route.editor &&
        (lostAuthority || unavailable ? (
          <>
            <Button variant="text" onClick={directory}>
              <ArrowLeft />
              {t('Back to Roles', 'Kembali ke Peran')}
            </Button>
            <SettingsError code={403} />
          </>
        ) : teamQuery.isError || detailQuery.isError || listQuery.isError ? (
          <>
            <Button variant="text" onClick={directory}>
              <ArrowLeft />
              {t('Back to Roles', 'Kembali ke Peran')}
            </Button>
            <AuthError
              error={teamQuery.error ?? detailQuery.error ?? listQuery.error}
            />
          </>
        ) : !displayEditor ? (
          <RoleEditorSkeleton mode={route.editor} teamRole />
        ) : (
          <RoleEditorPage
            editor={displayEditor}
            groups={groups}
            busy={proof}
            readOnly={
              !!teamId &&
              (!scopeReady || (route.editor !== 'create' && !detailFresh))
            }
            conflict={conflict}
            error={error}
            scope={{
              kind: 'team',
              teamId,
              teamName:
                team?.name ??
                pendingTeamLabel ??
                (teamId ? t('Loading team…', 'Memuat tim…') : null),
              ready: scopeReady,
              picker: route.editor === 'create' ? teamPicker : undefined,
            }}
            onChange={(draft) => {
              setDraftState({
                key: routeKey,
                editor: { ...displayEditor, draft },
              })
              setError(null)
            }}
            onClose={closeEditor}
            onSave={() => {
              if (scopeReady && !conflict) setProof(true)
            }}
            onReload={() => setDiscard('reload')}
          />
        ))}
      {proof && editor && team && !lostAuthority && (
        <RoleProofDialog
          accountId={accountId}
          title={t('Review role changes', 'Tinjau perubahan peran')}
          description={t(
            'Confirm the exact role and team before saving.',
            'Konfirmasi peran dan tim yang tepat sebelum menyimpan.',
          )}
          summary={
            <RoleChangeSummary
              editor={editor}
              groups={groups}
              teamName={team.name}
            />
          }
          actionLabel={t('Verify and save', 'Verifikasi dan simpan')}
          wide
          authorityReady={
            manage &&
            fresh &&
            !conflict &&
            (route.editor === 'create' || detailFresh)
          }
          onClose={() => setProof(false)}
          onCommit={save}
          onError={proofError}
        />
      )}
      {action &&
        !exactAction &&
        !accessDenied(detailQuery.error) &&
        (action.kind !== 'view' || detailQuery.isError) && (
          <div className="text-sm text-muted-foreground" role="status">
            {detailQuery.isError ? (
              <AuthError error={detailQuery.error} />
            ) : (
              t('Loading role details…', 'Memuat detail peran…')
            )}
            <Button variant="text" onClick={() => setAction(null)}>
              {t('Cancel', 'Batal')}
            </Button>
          </div>
        )}
      {action?.kind === 'view' &&
        !denied &&
        !detailQuery.isError &&
        !(teamId && action.teamId !== teamId) && (
          <RoleReadDialog
            role={
              exactAction && detail && team
                ? {
                    ...detail.role,
                    protected: false,
                    archived: !detail.role.active,
                    assigned_users: detail.role.members,
                  }
                : null
            }
            groups={groups}
            teamName={exactAction && team ? team.name : undefined}
            onClose={() => {
              restoreReadFocus.current = true
              setAction(null)
            }}
            onRestoreFocus={() => {
              if (!restoreReadFocus.current) return
              restoreReadFocus.current = false
              if (readOpener.current?.isConnected)
                readOpener.current.focus({ preventScroll: true })
            }}
            onAssignments={
              exactAction && detail && team?.capabilities.view_members
                ? () => select(toDirectoryRole(detail.role), 'assignments')
                : undefined
            }
            onEdit={
              canAction && detail && detail.role.active
                ? () => select(toDirectoryRole(detail.role), 'edit')
                : undefined
            }
            onDuplicate={
              canAction && detail && detail.role.active
                ? () => select(toDirectoryRole(detail.role), 'duplicate')
                : undefined
            }
            onArchive={
              canAction && detail && detail.role.active
                ? () => select(toDirectoryRole(detail.role), 'archive')
                : undefined
            }
            onRestore={
              canAction && detail && !detail.role.active
                ? () => select(toDirectoryRole(detail.role), 'restore')
                : undefined
            }
          />
        )}
      {exactAction?.kind === 'assignments' &&
        detail &&
        team &&
        team.capabilities.view_members && (
          <RoleAssignmentsDialog
            name={detail.role.name}
            teamName={team.name}
            protectedRole={false}
            data={
              assignmentQuery.isSuccess && !assignmentQuery.isFetching
                ? {
                    ...assignmentQuery.data,
                    role_id: detail.role.id,
                    items: assignmentQuery.data.items.map((member) => ({
                      id: member.id,
                      name: member.name,
                      username: member.username,
                      status: member.effective ? 'active' : 'inactive',
                    })),
                  }
                : undefined
            }
            loading={assignmentQuery.isPending || assignmentQuery.isFetching}
            error={assignmentQuery.error}
            search={assignmentSearch}
            onSearch={(value) => {
              setAssignmentSearch(value.slice(0, 100))
              setAssignmentPage(1)
            }}
            onPage={setAssignmentPage}
            onRetry={() => void assignmentQuery.refetch()}
            onClose={() => setAction(null)}
          />
        )}
      {exactAction?.kind === 'duplicate' && detail && team && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setAction(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('Duplicate role?', 'Duplikat peran?')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {team.name} · {detail.role.name}.{' '}
                {t(
                  'Permissions and description are copied into a new draft; member assignments are not.',
                  'Izin dan deskripsi disalin ke draf baru; penetapan anggota tidak.',
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter layout="adaptive">
              <AlertDialogCancel>{t('Cancel', 'Batal')}</AlertDialogCancel>
              <AlertDialogAction
                disabled={!canAction || !detail.role.active}
                onClick={() => {
                  setReturnTeam({ team: teamId })
                  setAction(null)
                  notifyPortal({
                    operationId: 'team-role.duplicate-draft',
                    title: t('Duplicate draft ready', 'Draf duplikat siap'),
                    variant: 'info',
                    dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
                  })
                  void navigate({
                    to: '/roles',
                    search: {
                      ...route,
                      tab: 'team',
                      team: team.id,
                      editor: 'duplicate',
                      role: detail.role.id,
                    },
                  })
                }}
              >
                {t('Duplicate role', 'Duplikat peran')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {action &&
        (action.kind === 'archive' || action.kind === 'restore') &&
        detail &&
        team &&
        detail.role.id === action.roleId && (
          <TeamStateFlow
            accountId={accountId}
            title={
              action.kind === 'archive'
                ? t('Archive role', 'Arsipkan peran')
                : t('Restore role', 'Pulihkan peran')
            }
            target={{
              label: t('Target role', 'Peran target'),
              name: detail.role.name,
              facts: [{ label: t('Team', 'Tim'), value: team.name }],
            }}
            description={
              action.kind === 'archive'
                ? t(
                    'Archiving removes existing grants to this role.',
                    'Pengarsipan menghapus pemberian peran ini yang sudah ada.',
                  )
                : t(
                    'Restoring makes the role available without restoring prior grants.',
                    'Pemulihan menyediakan kembali peran tanpa memulihkan izin sebelumnya.',
                  )
            }
            destructive={action.kind === 'archive'}
            authorityReady={
              canAction && detail.role.active === (action.kind === 'archive')
            }
            onClose={() => setAction(null)}
            onCommit={(reason) =>
              changeTeamRoleState(
                team.id,
                detail.role.id,
                action.kind as 'archive' | 'restore',
                { version: action.version, reason },
              )
            }
            onSaved={async () => {
              setAction(null)
              await refreshAll()
            }}
          />
        )}
      <AlertDialog
        open={!!discard || blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) {
            setDiscard(null)
            if (blocker.status === 'blocked') blocker.reset()
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {discard === 'reload'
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
              onClick={() => {
                setDiscard(null)
                if (blocker.status === 'blocked') blocker.reset()
              }}
            >
              {t('Cancel', 'Batal')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (blocker.status === 'blocked') {
                  blocker.proceed()
                } else if (discard === 'reload') {
                  setDraftState(null)
                  setStale(false)
                  setError(null)
                  void teamQuery.refetch()
                  if (detailId) void detailQuery.refetch()
                  void listQuery.refetch()
                } else directory()
                setDiscard(null)
              }}
            >
              {t('Discard changes', 'Buang perubahan')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
