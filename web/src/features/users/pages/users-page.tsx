import { useFilteredQuery } from '@/hooks/use-filtered-query'
import {
  Eye,
  Plus,
  LogOut,
  UserRoundCheck,
  UserRoundX,
  ShieldAlert,
  KeyRound,
} from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { MailPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getInvitations } from '@/features/access-management/api/invitations-client'
import { useQuery } from '@tanstack/react-query'
import {
  DataTable,
  DataTableOrder,
  DataTableColumnsMenu,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import { AssignedRoleChips } from '@/features/access-management/components/assigned-role-chips'
import { presencePresentation } from '@/features/realtime/presence-state'
import {
  AccessIdentity,
  AccessLoadState,
  AccessPageHeader,
  AccessStats,
  AccessToolbar,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { sameRetainedListAuthority } from '@/features/access-management/api/retained-list-authority'
import { SettingsError } from '@/features/settings/components/settings-error'
import { getUsers, type UserSummary } from '../api/users-client'
import { UserDetailDrawer } from '../components/user-detail-drawer'
import { UserShortcutDialog } from '../components/user-shortcut-dialog'
import {
  type UserShortcutAction,
  canAssignUserAccess,
  canRecoverUserFactor,
} from '../user-action-availability'
import { safeUserColumns } from '@/features/access-management/route-state'
import type {
  UsersTab,
  UserInvitationTableSettings,
  UserDirectoryTableSettings,
} from '@/features/access-management/route-state'
import { UserDirectoryExportMenu } from '../components/user-directory-export-menu'
import { AccessRequestsPanel } from '@/features/access-management/components/access-requests-panel'
import { InvitationsPanel } from '@/features/access-management/components/invitations-panel'
import { getRequestRoles } from '@/features/access-management/api/admission-client'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
export function UsersPage({
  requestedTab,
  onTabChange,
  selectedUserId,
  onSelectUser,
  onOpenTeam,
  renderInvitations,
  renderRequests,
  invitationSettings,
  onInvitationSettingsChange,
  directorySettings,
  onDirectorySettingsChange,
}: {
  requestedTab?: UsersTab
  onTabChange?: (tab: UsersTab, replace: boolean) => void
  selectedUserId?: string
  onSelectUser?: (id: string | null) => void
  onOpenTeam?: (id: string) => void
  renderInvitations?: () => ReactNode
  renderRequests?: () => ReactNode
  invitationSettings?: UserInvitationTableSettings
  onInvitationSettingsChange?: (
    settings: UserInvitationTableSettings,
    replace?: boolean,
  ) => void
  directorySettings?: UserDirectoryTableSettings
  onDirectorySettingsChange?: (
    settings: UserDirectoryTableSettings,
    replace?: boolean,
  ) => void
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity(),
    accountId = session.user?.id ?? '',
    format = useAccessDate()
  const authority = authBoundaryIdentity(session)
  const returnFocusRowId = useRef<string | null>(null)
  const canView = session.capabilities.includes('users.view')
  const inviteAllowed = session.capabilities.includes(
    'users.invitations.manage',
  )
  const [requestIssue, setRequestIssue] = useState(false)
  const clearIssueRequest = useCallback(() => setRequestIssue(false), [])
  const invitationAvailability = useQuery({
    queryKey: [
      'access-invitations',
      accountId,
      null,
      'list',
      { search: '', state: 'all', sort: 'expires', direction: 'desc', page: 1 },
      authority,
    ],
    queryFn: ({ signal }) =>
      getInvitations(
        null,
        {
          search: '',
          state: 'all',
          sort: 'expires',
          direction: 'desc',
          page: 1,
        },
        signal,
      ),
    enabled: canView && inviteAllowed && !renderInvitations,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const [localDirectory, setLocalDirectory] =
    useState<UserDirectoryTableSettings>({})
  const directory = onDirectorySettingsChange
    ? (directorySettings ?? {})
    : localDirectory
  const updateDirectory = (
    patch: UserDirectoryTableSettings,
    replace = false,
  ) => {
    if (onDirectorySettingsChange) onDirectorySettingsChange(patch, replace)
    else setLocalDirectory((current) => ({ ...current, ...patch }))
  }
  const search = directory.userQ ?? '',
    status = directory.userStatus ?? 'all',
    roleFilter = directory.userRole ?? '',
    sort = directory.userSort ?? 'name',
    direction = directory.userDirection ?? 'asc',
    page = directory.userPage ?? 1,
    size = directory.userSize ?? 20,
    hiddenColumns = safeUserColumns(directory.userColumns)
  const [selected, setSelected] = useState<string | null>(null),
    [localTab, setLocalTab] = useState<UsersTab>('users'),
    [shortcut, setShortcut] = useState<{
      id: string
      accountId: string
      action: UserShortcutAction
    } | null>(null)
  const currentShortcut = useRef(shortcut)
  useLayoutEffect(() => {
    currentShortcut.current = shortcut
  }, [shortcut])
  const activeId = onSelectUser ? selectedUserId : selected
  const tab = onTabChange ? (requestedTab ?? 'users') : localTab
  const input = {
    q: search,
    status,
    sort,
    direction,
    page,
    per_page: size,
    role_id: roleFilter || undefined,
  }
  const directoryKey = [
    'user-admin',
    accountId,
    'directory',
    input,
    authority,
  ] as const
  const query = useFilteredQuery({
    filterScope: [accountId, 'users-directory'],
    queryKey: directoryKey,
    queryFn: ({ signal }) => getUsers(input, signal),
    enabled: canView,
    placeholderData: (previous, previousQuery) =>
      canView &&
      sameRetainedListAuthority(previousQuery?.queryKey, directoryKey, 3)
        ? previous
        : undefined,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  useEffect(() => {
    if (
      query.isSuccess &&
      !query.isFetching &&
      !query.isPlaceholderData &&
      query.data.page !== page
    ) {
      const corrected = query.data.page
      if (onDirectorySettingsChange)
        onDirectorySettingsChange(
          { userPage: corrected === 1 ? undefined : corrected },
          true,
        )
      else {
        // The server-clamped response may become stale before the next turn.
        let active = true
        queueMicrotask(() => {
          if (!active) return
          setLocalDirectory((current) =>
            (current.userPage ?? 1) === page
              ? {
                  ...current,
                  userPage: corrected === 1 ? undefined : corrected,
                }
              : current,
          )
        })
        return () => {
          active = false
        }
      }
    }
  }, [
    query.isSuccess,
    query.isFetching,
    query.isPlaceholderData,
    query.data?.page,
    search,
    page,
    onDirectorySettingsChange,
  ])
  const retainingResults = !!query.data && query.isPlaceholderData
  const denied = accessDenied(query.error)
  useEffect(() => {
    if (denied || !canView)
      queueMicrotask(() => {
        setSelected(null)
        if (selectedUserId) onSelectUser?.(null)
      })
  }, [denied, canView, onSelectUser, selectedUserId])
  const requestAllowed =
    session.capabilities.includes('users.requests.manage') &&
    query.data?.teams_enabled === false
  const requested = selectedUserId ? 'users' : tab
  const activeTab =
    (requested === 'invitations' && !inviteAllowed) ||
    (requested === 'requests' && !requestAllowed)
      ? 'users'
      : requested
  useEffect(() => {
    if (
      onTabChange &&
      requestedTab !== activeTab &&
      !selectedUserId &&
      (requestedTab !== 'requests' || !query.isPending)
    )
      onTabChange(activeTab, true)
  }, [onTabChange, requestedTab, activeTab, selectedUserId, query.isPending])
  const restoreRowFocus = useCallback(() => {
    const id = returnFocusRowId.current
    const row = Array.from(
      document.querySelectorAll<HTMLElement>('[data-row-id]'),
    ).find(
      (element) =>
        element.dataset.rowId === id && element.getClientRects().length > 0,
    )
    const prefix = t('Actions for ', 'Tindakan untuk ')
    const target =
      row &&
      Array.from(
        row.querySelectorAll<HTMLButtonElement>('button[aria-label]'),
      ).find(
        (button) =>
          button.getAttribute('aria-label')?.startsWith(prefix) &&
          button.getClientRects().length > 0 &&
          !button.disabled,
      )
    ;(
      target ??
      document.querySelector<HTMLInputElement>(
        'input[aria-label="' + t('Search users…', 'Cari pengguna…') + '"]',
      )
    )?.focus({ preventScroll: true })
  }, [t])
  const closeShortcut = useCallback(() => {
    if (currentShortcut.current !== shortcut) return
    currentShortcut.current = null
    setShortcut((current) => (current === shortcut ? null : current))
    requestAnimationFrame(() => {
      if (!currentShortcut.current) restoreRowFocus()
    })
  }, [restoreRowFocus, shortcut])
  useEffect(() => {
    if (
      shortcut &&
      (activeId ||
        activeTab !== 'users' ||
        !canView ||
        denied ||
        shortcut.accountId !== accountId)
    )
      queueMicrotask(() =>
        setShortcut((current) => (current === shortcut ? null : current)),
      )
  }, [shortcut, activeId, activeTab, canView, denied, accountId])
  if (!canView || denied) return <SettingsError code={403} />
  const pick = (id: string | null) => {
    currentShortcut.current = null
    setShortcut(null)
    if (id) returnFocusRowId.current = id
    if (onSelectUser) onSelectUser(id)
    else setSelected(id)
  }
  const shortcutFor = (id: string, action: UserShortcutAction) => {
    returnFocusRowId.current = id
    const next = { id, action, accountId }
    currentShortcut.current = next
    setShortcut(next)
  }
  const columns: DataColumn<UserSummary>[] = [
    {
      id: 'name',
      skeleton: 'person' as const,
      label: t('User', 'Pengguna'),
      sortable: true,
      required: true,
      cell: (row) => (
        <AccessIdentity
          name={row.name}
          secondary={row.email}
          verified={row.email_verified}
          presence={presencePresentation(
            row.presence,
            row.presence_last_seen_at,
            format,
            t,
          )}
        />
      ),
    },
    {
      id: 'roles',
      skeleton: 'badge' as const,
      label: t('App roles', 'Peran aplikasi'),
      cell: (row) => (
        <AssignedRoleChips
          roles={row.app_roles}
          emptyLabel={t('No app role', 'Tanpa peran aplikasi')}
        />
      ),
    },
    ...(query.data?.teams_enabled === true
      ? [
          {
            id: 'teams',
            skeleton: 'count' as const,
            label: t('Teams', 'Tim'),
            cell: (row: UserSummary) => row.team_count ?? '—',
          },
        ]
      : []),
    {
      id: 'created_at',
      skeleton: 'date' as const,
      label: t('Joined at', 'Bergabung pada'),
      sortable: true,
      cell: (row) => (
        <time dateTime={row.created_at ?? undefined}>
          {format(row.created_at)}
        </time>
      ),
    },
    {
      id: 'status',
      skeleton: 'badge' as const,
      label: t('Status', 'Status'),
      cell: (row) => <AccountState active={row.status === 'active'} />,
    },
  ]
  const actions: DataRowAction<UserSummary>[] = [
    {
      label: t('View account', 'Lihat akun'),
      icon: Eye,
      onSelect: (row) => pick(row.id),
    },
    {
      label: t('Assign access', 'Tetapkan akses'),
      icon: Plus,
      available: (row) =>
        canAssignUserAccess(
          row,
          row.can_assign,
          accountId,
          session.capabilities,
        ),
      onSelect: (row) => shortcutFor(row.id, 'roles'),
    },
    {
      label: t('Activate account', 'Aktifkan akun'),
      icon: UserRoundCheck,
      available: (row) =>
        row.can_manage &&
        session.capabilities.includes('users.manage') &&
        row.status === 'inactive',
      onSelect: (row) => shortcutFor(row.id, 'activate'),
    },
    {
      label: t('Deactivate account', 'Nonaktifkan akun'),
      icon: UserRoundX,
      destructive: true,
      available: (row) =>
        row.can_manage &&
        session.capabilities.includes('users.manage') &&
        row.status === 'active',
      onSelect: (row) => shortcutFor(row.id, 'deactivate'),
    },
    {
      label: t('Reset authenticator', 'Reset autentikator'),
      icon: ShieldAlert,
      destructive: true,
      available: (row) =>
        canRecoverUserFactor(
          'reset-totp',
          row,
          accountId,
          session.capabilities,
        ),
      onSelect: (row) => shortcutFor(row.id, 'reset-totp'),
    },
    {
      label: t('Remove passkeys', 'Hapus passkey'),
      icon: KeyRound,
      destructive: true,
      available: (row) =>
        canRecoverUserFactor(
          'remove-passkeys',
          row,
          accountId,
          session.capabilities,
        ),
      onSelect: (row) => shortcutFor(row.id, 'remove-passkeys'),
    },
    {
      label: t('Revoke sessions', 'Cabut sesi'),
      icon: LogOut,
      destructive: true,
      available: (row) =>
        row.can_manage && session.capabilities.includes('users.manage'),
      onSelect: (row) => shortcutFor(row.id, 'revoke'),
    },
  ]
  function sortBy(id: string, next: 'asc' | 'desc') {
    if (id !== 'name' && id !== 'created_at') return
    updateDirectory({ userSort: id, userDirection: next, userPage: undefined })
  }
  return (
    <main className="min-w-0 space-y-4">
      <AccessPageHeader
        summary
        title={t('Users', 'Pengguna')}
        description={t(
          'Manage registered accounts and application access.',
          'Kelola akun terdaftar dan akses aplikasi.',
        )}
        actions={
          inviteAllowed &&
          !renderInvitations &&
          invitationAvailability.isSuccess &&
          invitationAvailability.data.can_issue && (
            <Button
              className="min-h-11 whitespace-nowrap"
              disabled={invitationAvailability.isFetching}
              onClick={() => {
                setRequestIssue(true)
              }}
            >
              <MailPlus aria-hidden />
              {t('Invite user', 'Undang pengguna')}
            </Button>
          )
        }
        stats={
          <AccessStats
            layout="summary"
            pending={query.isPending}
            items={[
              {
                count: query.isError ? null : (query.data?.stats.total ?? null),
                label: t('Total users', 'Total pengguna'),
              },
              {
                count: query.isError
                  ? null
                  : (query.data?.stats.active ?? null),
                label: t('Active', 'Aktif'),
                tone: 'active',
              },
              {
                count: query.isError
                  ? null
                  : (query.data?.stats.inactive ?? null),
                label: t('Inactive', 'Nonaktif'),
              },
            ]}
          />
        }
      />
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (
            value !== 'users' &&
            value !== 'invitations' &&
            value !== 'requests'
          )
            return
          if (onTabChange) onTabChange(value, false)
          else setLocalTab(value)
        }}
      >
        <div className="min-w-0 overflow-x-auto border-b">
          <TabsList variant="line" className="min-h-11 justify-start">
            <TabsTrigger value="users" className="min-h-11 px-3">
              {t('Directory', 'Direktori')}
            </TabsTrigger>
            {inviteAllowed && (
              <TabsTrigger value="invitations" className="min-h-11 px-3">
                {t('Invitations', 'Undangan')}
              </TabsTrigger>
            )}
            {requestAllowed && (
              <TabsTrigger value="requests" className="min-h-11 px-3">
                {t('Access requests', 'Permintaan akses')}
              </TabsTrigger>
            )}
          </TabsList>
        </div>
        <TabsContent value="users" className="mt-3 min-w-0 space-y-3">
          <AccessToolbar
            groupMobileFilters
            search={search}
            onSearch={(v) => {
              updateDirectory(
                { userQ: v.slice(0, 100) || undefined, userPage: undefined },
                true,
              )
            }}
            placeholder={t('Search users…', 'Cari pengguna…')}
            filters={[
              {
                label: t('Status', 'Status'),
                value: status,
                options: [
                  { value: 'all', label: t('All statuses', 'Semua status') },
                  { value: 'active', label: t('Active', 'Aktif') },
                  { value: 'inactive', label: t('Inactive', 'Nonaktif') },
                ],
                onChange: (v) => {
                  if (v === 'all' || v === 'active' || v === 'inactive') {
                    updateDirectory({
                      userStatus: v === 'all' ? undefined : v,
                      userPage: undefined,
                    })
                  }
                },
              },
              ...(query.data
                ? [
                    {
                      label: t('Application role', 'Peran aplikasi'),
                      value: roleFilter,
                      options: [
                        {
                          value: '',
                          label: t(
                            'All application roles',
                            'Semua peran aplikasi',
                          ),
                        },
                        ...query.data.role_filters.map((role) => ({
                          value: role.id,
                          label: role.name,
                        })),
                      ],
                      onChange: (value: string) => {
                        updateDirectory({
                          userRole: value || undefined,
                          userPage: undefined,
                        })
                      },
                    },
                  ]
                : []),
            ]}
            order={
              <DataTableOrder
                locale={language}
                columns={columns.filter((c) => !hiddenColumns.includes(c.id))}
                columnId={sort}
                updating={retainingResults}
                direction={direction}
                label={t('Sort users', 'Urutkan pengguna')}
                ascendingLabel={t('Ascending', 'Menaik')}
                descendingLabel={t('Descending', 'Menurun')}
                compact
                onSelect={sortBy}
              />
            }
            canClear={search !== '' || status !== 'all' || roleFilter !== ''}
            onClear={() => {
              updateDirectory({
                userQ: undefined,
                userStatus: undefined,
                userRole: undefined,
                userPage: undefined,
              })
            }}
            actions={
              <div className="flex min-w-0 basis-full flex-wrap gap-2 sm:basis-auto sm:flex-nowrap sm:shrink-0">
                <div className="flex-[1_1_7.25rem]">
                  <DataTableColumnsMenu
                    columns={columns}
                    hiddenColumns={hiddenColumns}
                    onColumnsChange={(value) => {
                      updateDirectory(
                        {
                          userColumns: safeUserColumns(value),
                          ...(value.includes(sort)
                            ? {
                                userSort: 'name',
                                userDirection: 'asc',
                                userPage: undefined,
                              }
                            : {}),
                        },
                        true,
                      )
                    }}
                    locale={language}
                  />
                </div>
                {session.capabilities.includes('users.export') && (
                  <div className="flex-[1_1_7.25rem]">
                    <UserDirectoryExportMenu
                      key={authority}
                      query={input}
                      hiddenColumns={hiddenColumns}
                      teamsEnabled={query.data?.teams_enabled === true}
                      rowCount={
                        query.isSuccess &&
                        !query.isFetching &&
                        !query.isPlaceholderData
                          ? query.data.total
                          : null
                      }
                    />
                  </div>
                )}
              </div>
            }
          />
          {query.data?.role_filters_truncated && (
            <p className="text-xs text-muted-foreground">
              {t(
                'The role filter lists the first 100 active roles.',
                'Filter peran menampilkan 100 peran aktif pertama.',
              )}
            </p>
          )}
          <AccessLoadState
            loading={false}
            error={accessDenied(query.error) ? query.error : null}
            onRetry={() => void query.refetch()}
          >
            {
              <DataTable
                rows={query.data?.items ?? []}
                loading={query.isPending && !query.data}
                refreshing={query.isFetching || retainingResults}
                retainingResults={retainingResults}
                error={query.isError}
                onRetry={() => void query.refetch()}
                rowId={(row) => row.id}
                rowLabel={(row) => row.name}
                columns={columns}
                hiddenColumns={hiddenColumns}
                actions={actions}
                getRowAction={() => actions[0]}
                locale={language}
                compactMobile={{
                  identity: (row) => (
                    <AccessIdentity
                      name={row.name}
                      secondary={row.email}
                      verified={row.email_verified}
                      presence={presencePresentation(
                        row.presence,
                        row.presence_last_seen_at,
                        format,
                        t,
                      )}
                      compact
                      wrap
                    />
                  ),
                  summary: (row) => (
                    <>
                      {!hiddenColumns.includes('roles') && (
                        <AssignedRoleChips
                          roles={row.app_roles}
                          emptyLabel={t('No app role', 'Tanpa peran aplikasi')}
                        />
                      )}
                      {query.data?.teams_enabled &&
                        !hiddenColumns.includes('teams') && (
                          <span>
                            {!hiddenColumns.includes('roles') && (
                              <span aria-hidden>· </span>
                            )}
                            {row.team_count ?? '—'}{' '}
                            {t(row.team_count === 1 ? 'team' : 'teams', 'tim')}
                          </span>
                        )}
                    </>
                  ),
                  summaryColumnIds: ['roles', 'teams'],
                  skeletonSummary: ['badge', 'text'],
                  orderInToolbar: true,
                  sortLabel: t('Sort users', 'Urutkan pengguna'),
                  ascendingLabel: t('Ascending', 'Menaik'),
                  descendingLabel: t('Descending', 'Menurun'),
                }}
                sort={{
                  columnId: sort,
                  direction,
                  onChange: (id) =>
                    sortBy(
                      id,
                      sort === id && direction === 'asc' ? 'desc' : 'asc',
                    ),
                  onSelect: sortBy,
                }}
                navigation={{
                  mode: 'pagination',
                  page: query.data?.page ?? page,
                  pageSize: query.data?.per_page ?? size,
                  total: query.data?.total ?? 0,
                  onPageChange: (value) =>
                    updateDirectory({
                      userPage: value === 1 ? undefined : value,
                    }),
                  onPageSizeChange: (value) => {
                    updateDirectory({
                      userSize: value === 20 ? undefined : value,
                      userPage: undefined,
                    })
                  },
                }}
              />
            }
          </AccessLoadState>
        </TabsContent>
        {inviteAllowed && (
          <TabsContent
            value="invitations"
            forceMount
            className={activeTab === 'invitations' ? 'mt-3 min-w-0' : 'hidden'}
          >
            {renderInvitations ? (
              renderInvitations()
            ) : (
              <InvitationsPanel
                teamId={null}
                externalIssueAction
                usersTableSettings={invitationSettings ?? {}}
                onUsersTableSettingsChange={onInvitationSettingsChange}
                issueRequested={requestIssue}
                onIssueRequestHandled={clearIssueRequest}
                onOpenTeam={onOpenTeam}
                allowTeamScope={
                  query.data?.teams_enabled !== false &&
                  session.capabilities.includes('teams.view') &&
                  session.capabilities.includes('teams.invitations.manage') &&
                  session.capabilities.includes('admin.console.enter')
                }
              />
            )}
          </TabsContent>
        )}
        {requestAllowed && (
          <TabsContent value="requests" className="mt-3 min-w-0">
            {renderRequests ? (
              renderRequests()
            ) : (
              <AccessRequestsPanel loadRoles={getRequestRoles} />
            )}
          </TabsContent>
        )}
      </Tabs>
      {shortcut &&
        !activeId &&
        activeTab === 'users' &&
        shortcut.accountId === accountId && (
          <UserShortcutDialog
            key={accountId + ':' + shortcut.id + ':' + shortcut.action}
            accountId={accountId}
            userId={shortcut.id}
            action={shortcut.action}
            onClose={closeShortcut}
          />
        )}
      {activeId && !accessDenied(query.error) && (
        <UserDetailDrawer
          userId={activeId}
          accountId={accountId}
          onClose={() => pick(null)}
          onRestoreFocus={restoreRowFocus}
          onOpenTeam={onOpenTeam}
        />
      )}
    </main>
  )
}
