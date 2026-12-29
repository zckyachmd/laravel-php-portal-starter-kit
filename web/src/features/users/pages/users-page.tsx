import { Eye, Plus, LogOut, UserRoundCheck, UserRoundX } from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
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
import { Badge } from '@/components/ui/badge'
import {
  AccessIdentity,
  AccessLoadState,
  AccessPageHeader,
  AccessStats,
  AccessToolbar,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import { getUsers, type UserSummary, type UserQuery } from '../api/users-client'
import { UserDetailDrawer } from '../components/user-detail-drawer'
import {
  type UserShortcutAction,
  canAssignUserAccess,
} from '../user-action-availability'
import type { UsersTab } from '@/features/access-management/route-state'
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
}: {
  requestedTab?: UsersTab
  onTabChange?: (tab: UsersTab, replace: boolean) => void
  selectedUserId?: string
  onSelectUser?: (id: string | null) => void
  onOpenTeam?: (id: string) => void
  renderInvitations?: () => ReactNode
  renderRequests?: () => ReactNode
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity(),
    accountId = session.user?.id ?? '',
    format = useAccessDate()
  const returnFocusLabel = useRef<string | null>(null)
  const seenShortcut = useRef<string | null>(null)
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
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState<UserQuery['status']>('all'),
    [roleFilter, setRoleFilter] = useState(''),
    [sort, setSort] = useState<UserQuery['sort']>('name'),
    [direction, setDirection] = useState<UserQuery['direction']>('asc'),
    [page, setPage] = useState(1),
    [size, setSize] = useState(20),
    [selected, setSelected] = useState<string | null>(null),
    [hiddenColumns, setHiddenColumns] = useState<string[]>([]),
    [localTab, setLocalTab] = useState<UsersTab>('users'),
    [shortcut, setShortcut] = useState<{
      id: string
      action: UserShortcutAction
    } | null>(null)
  const activeId = onSelectUser ? selectedUserId : selected
  useEffect(() => {
    if (!shortcut) {
      seenShortcut.current = null
      return
    }
    if (activeId === shortcut.id) seenShortcut.current = shortcut.id
    else if (seenShortcut.current === shortcut.id) setShortcut(null)
  }, [activeId, shortcut])
  const tab = onTabChange ? (requestedTab ?? 'users') : localTab
  const debounced = useDebouncedSearch(search)
  const input = {
    q: debounced,
    status,
    sort,
    direction,
    page,
    per_page: size,
    role_id: roleFilter || undefined,
  }
  const query = useQuery({
    queryKey: ['user-admin', accountId, 'directory', input],
    queryFn: ({ signal }) => getUsers(input, signal),
    enabled: canView,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === accountId ? previous : undefined,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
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
  if (!canView || denied) return <SettingsError code={403} />
  const pick = (id: string | null, action?: UserShortcutAction) => {
    setShortcut(id && action ? { id, action } : null)
    if (id) {
      const row = query.data?.items.find((row) => row.id === id)
      returnFocusLabel.current = row
        ? t('Actions for ', 'Tindakan untuk ') + row.name
        : null
    }
    if (onSelectUser) onSelectUser(id)
    else setSelected(id)
  }
  const columns: DataColumn<UserSummary>[] = [
    {
      id: 'name',
      label: t('User', 'Pengguna'),
      sortable: true,
      required: true,
      cell: (row) => (
        <AccessIdentity
          name={row.name}
          secondary={row.email}
          verified={row.email_verified}
          presence={{ state: row.presence }}
        />
      ),
    },
    {
      id: 'roles',
      label: t('App roles', 'Peran aplikasi'),
      cell: (row) => (
        <div className="flex max-w-56 flex-wrap gap-1">
          {row.app_roles.map((role) => (
            <Badge key={role.id} variant="outline" className="font-normal">
              {role.name}
            </Badge>
          ))}
          {row.app_roles.length === 0 && '—'}
        </div>
      ),
    },
    ...(query.data?.teams_enabled === true
      ? [
          {
            id: 'teams',
            label: t('Teams', 'Tim'),
            cell: (row: UserSummary) => row.team_count ?? '—',
          },
        ]
      : []),
    {
      id: 'last_sign_in',
      label: t('Last sign-in', 'Terakhir masuk'),
      sortable: true,
      cell: (row) => (
        <time dateTime={row.last_sign_in_at ?? undefined}>
          {format(row.last_sign_in_at)}
        </time>
      ),
    },
    {
      id: 'status',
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
      onSelect: (row) => pick(row.id, 'roles'),
    },
    {
      label: t('Activate account', 'Aktifkan akun'),
      icon: UserRoundCheck,
      available: (row) =>
        row.can_manage &&
        session.capabilities.includes('users.manage') &&
        row.status === 'inactive',
      onSelect: (row) => pick(row.id, 'activate'),
    },
    {
      label: t('Deactivate account', 'Nonaktifkan akun'),
      icon: UserRoundX,
      destructive: true,
      available: (row) =>
        row.can_manage &&
        session.capabilities.includes('users.manage') &&
        row.status === 'active',
      onSelect: (row) => pick(row.id, 'deactivate'),
    },
    {
      label: t('Revoke sessions', 'Cabut sesi'),
      icon: LogOut,
      destructive: true,
      available: (row) =>
        row.can_manage && session.capabilities.includes('users.manage'),
      onSelect: (row) => pick(row.id, 'revoke'),
    },
  ]
  function sortBy(id: string, next: 'asc' | 'desc') {
    if (id !== 'name' && id !== 'last_sign_in') return
    setSort(id)
    setDirection(next)
    setPage(1)
  }
  return (
    <main className="min-w-0 space-y-5">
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
              setSearch(v)
              setPage(1)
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
                    setStatus(v)
                    setPage(1)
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
                        setRoleFilter(value)
                        setPage(1)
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
                direction={direction}
                label={t('Sort users', 'Urutkan pengguna')}
                ascendingLabel={t('Ascending', 'Menaik')}
                descendingLabel={t('Descending', 'Menurun')}
                compact
                disabled={
                  query.isFetching ||
                  query.isPending ||
                  query.isPlaceholderData ||
                  search !== debounced
                }
                onSelect={sortBy}
              />
            }
            canClear={search !== '' || status !== 'all' || roleFilter !== ''}
            onClear={() => {
              setSearch('')
              setStatus('all')
              setRoleFilter('')
              setPage(1)
            }}
            actions={
              <div className="flex min-w-0 basis-full flex-wrap gap-2 sm:basis-auto sm:flex-nowrap sm:shrink-0">
                <div className="flex-[1_1_7.25rem]">
                  <DataTableColumnsMenu
                    columns={columns}
                    hiddenColumns={hiddenColumns}
                    onColumnsChange={(value) => {
                      setHiddenColumns(value)
                      if (value.includes(sort)) {
                        setSort('name')
                        setDirection('asc')
                        setPage(1)
                      }
                    }}
                    locale={language}
                  />
                </div>
                {session.capabilities.includes('users.export') && (
                  <div className="flex-[1_1_7.25rem]">
                    <UserDirectoryExportMenu
                      key={accountId}
                      query={input}
                      hiddenColumns={hiddenColumns}
                      teamsEnabled={query.data?.teams_enabled === true}
                      rowCount={
                        query.isSuccess &&
                        !query.isPlaceholderData &&
                        search === debounced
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
                loading={
                  query.isPending ||
                  query.isPlaceholderData ||
                  search !== debounced
                }
                refreshing={query.isFetching}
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
                      presence={{ state: row.presence }}
                      compact
                      wrap
                    />
                  ),
                  summary: (row) => (
                    <>
                      {!hiddenColumns.includes('roles') && (
                        <span className="min-w-0 break-words">
                          {row.app_roles.length
                            ? row.app_roles.map((r) => r.name).join(', ')
                            : t('No app role', 'Tanpa peran aplikasi')}
                        </span>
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
                  onPageChange: setPage,
                  onPageSizeChange: (value) => {
                    setSize(value)
                    setPage(1)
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
                issueRequested={requestIssue}
                onIssueRequestHandled={clearIssueRequest}
                onOpenTeam={onOpenTeam}
                allowTeamScope={
                  query.data?.teams_enabled === true &&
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
      {activeId && !accessDenied(query.error) && (
        <UserDetailDrawer
          userId={activeId}
          shortcutAction={
            shortcut?.id === activeId ? shortcut.action : undefined
          }
          accountId={accountId}
          onShortcutHandled={() => setShortcut(null)}
          onClose={() => pick(null)}
          onRestoreFocus={() => {
            const label = returnFocusLabel.current
            const target = Array.from(
              document.querySelectorAll<HTMLButtonElement>(
                'button[aria-label]',
              ),
            ).find(
              (e) =>
                e.getAttribute('aria-label') === label &&
                e.getClientRects().length > 0 &&
                !e.disabled,
            )
            ;(
              target ??
              document.querySelector<HTMLInputElement>(
                'input[aria-label="' +
                  t('Search users…', 'Cari pengguna…') +
                  '"]',
              )
            )?.focus({ preventScroll: true })
          }}
          onOpenTeam={onOpenTeam}
        />
      )}
    </main>
  )
}
