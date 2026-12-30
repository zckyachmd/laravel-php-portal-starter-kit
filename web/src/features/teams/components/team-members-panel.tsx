import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { validateTeamTabSearch } from '../team-tab-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useNavigate } from '@tanstack/react-router'
import { validateTeamMemberSearch } from '@/features/access-management/directory-filter-state'
import { Eye, Mail, Pencil, UserMinus } from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AssignedRoleChips } from '@/features/access-management/components/assigned-role-chips'
import { useAccessDate } from '@/features/access-management/components/access-date'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import {
  AccessLoadState,
  AccessToolbar,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  getTeamMembers,
  getTeamRoleOptions,
  teamQueryPrefix,
  type TeamApiScope,
  removeTeamMember,
  requestTeamMemberResetEmail,
  type TeamDetail,
  type TeamMember,
} from '../api/teams-client'
import { TeamMemberFlow } from './team-member-flow'
import { TeamMemberDrawer, TeamMemberIdentity } from './team-member-inspector'
import { TeamStateFlow } from './team-state-flow'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { AccessTargetSummary } from '@/features/access-management/components/offer-summary'
import { notifyPortal } from '@/components/shared/notify-portal'
export function TeamMembersPanel({
  accountId,
  team,
  onSaved,
  scope = 'console',
}: {
  accountId: string
  team: TeamDetail
  onSaved: () => void | Promise<void>
  scope?: TeamApiScope
}) {
  const { t, language } = useAuthLanguage()
  const format = useAccessDate()
  const session = useSessionIdentity()
  const panel = useRef<HTMLElement>(null)
  const focusMember = useRef<string | null>(null)
  const [localSelectedMember, setSelectedMember] = useState<string | null>(null)
  const navigate = useNavigate()
  const { value: routeSearch, update } = usePageRouteState(
    validateTeamTabSearch,
  )
  const linkedMember =
    routeSearch.tab === 'members' ? routeSearch.member : undefined
  const selectedMember = linkedMember ?? localSelectedMember
  const closeMember = useCallback(() => {
    setSelectedMember(null)
    if (linkedMember)
      void navigate({
        to: scope === 'console' ? '/teams/$teamId' : '/workspace/$teamId',
        params: { teamId: team.id },
        search: (previous) => ({
          ...previous,
          tab: 'members',
          member: undefined,
        }),
        replace: true,
        resetScroll: false,
      })
  }, [linkedMember, navigate, scope, team.id])
  const restoreFocus = useCallback(() => {
    const rows = Array.from(
      panel.current?.querySelectorAll<HTMLElement>('[data-row-id]') ?? [],
    )
    const row = rows.find(
      (element) =>
        element.dataset.rowId === focusMember.current &&
        element.getClientRects().length > 0,
    )
    const target =
      row?.tagName === 'TR'
        ? row
        : row?.querySelector<HTMLButtonElement>('button[aria-label]')
    if (target && !target.matches(':disabled'))
      target.focus({ preventScroll: true })
    else
      panel.current
        ?.querySelector<HTMLInputElement>('input[aria-label]')
        ?.focus({ preventScroll: true })
  }, [])
  function inspectMember(row: TeamMember) {
    focusMember.current = row.id
    if (linkedMember)
      void navigate({
        to: scope === 'console' ? '/teams/$teamId' : '/workspace/$teamId',
        params: { teamId: team.id },
        search: (previous) => ({ ...previous, tab: 'members', member: row.id }),
        resetScroll: false,
      })
    else setSelectedMember(row.id)
  }
  const memberFilters = validateTeamMemberSearch(routeSearch)
  const search = memberFilters.memberSearch ?? ''
  const status = memberFilters.memberStatus ?? 'all'
  const roleId = memberFilters.memberRole ?? 'all'
  const page = memberFilters.memberPage ?? 1
  const updateFilters = useCallback(
    (patch: Record<string, unknown>, replace = false) =>
      update({ ...patch, tab: 'members' }, { replace }),
    [update],
  )
  const [action, setAction] = useState<{
    kind: 'assign' | 'edit' | 'remove' | 'reset-email'
    member?: TeamMember
  } | null>(null)
  const canFilterRole =
    team.capabilities.manage_members ||
    (scope === 'console' && session.capabilities.includes('teams.view'))
  const roleChoices = useQuery({
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team.id,
      'member-filter-roles',
    ],
    queryFn: async ({ signal }) => {
      const first = await getTeamRoleOptions(team.id, 1, signal, scope)
      const roles = [...first.items]
      for (
        let page = 2;
        page <= Math.ceil(first.total / first.per_page);
        page++
      ) {
        if (page > 50) throw new Error('Too many roles to safely load')
        roles.push(
          ...(await getTeamRoleOptions(team.id, page, signal, scope)).items,
        )
      }
      return roles
    },
    enabled: canFilterRole,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const filterRole = canFilterRole && roleId !== 'all' ? roleId : undefined
  const query = useFilteredQuery({
    filterScope: [accountId, team.id, scope, 'members'],
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team.id,
      'members',
      { search, status, page, role_id: filterRole },
    ],
    queryFn: ({ signal }) =>
      getTeamMembers(
        team.id,
        { search, status, page, role_id: filterRole },
        signal,
        scope,
      ),
    enabled: team.capabilities.view_members,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  useEffect(() => {
    if (
      roleId !== 'all' &&
      (!canFilterRole ||
        roleChoices.isError ||
        (roleChoices.isSuccess &&
          !roleChoices.data.some((role) => role.id === roleId)))
    ) {
      queueMicrotask(() => {
        updateFilters({ memberRole: undefined, memberPage: undefined }, true)
      })
    }
  }, [
    canFilterRole,
    roleChoices.isError,
    roleChoices.isSuccess,
    roleChoices.data,
    roleId,
    updateFilters,
  ])
  const denied = accessDenied(query.error) || !team.capabilities.view_members
  useEffect(() => {
    if (denied) queueMicrotask(closeMember)
  }, [denied, closeMember])
  const fresh = query.isSuccess && !query.isFetching
  const manage = team.active && team.capabilities.manage_members
  const lostAction =
    denied ||
    (action?.kind === 'reset-email'
      ? !team.capabilities.request_reset_email
      : !manage)
  useEffect(() => {
    if (lostAction) queueMicrotask(() => setAction(null))
  }, [lostAction])
  const change = (row: TeamMember) =>
    !!(
      manage &&
      row.active &&
      (!row.team_admin || team.capabilities.manage_admins)
    )
  const remove = (row: TeamMember) =>
    change(row) &&
    !(row.team_admin && row.effective && (team.effective_admins ?? 0) <= 1)
  const canReset = (row: TeamMember) =>
    scope === 'console' &&
    team.active &&
    team.capabilities.request_reset_email &&
    row.can_reset_email === true &&
    row.user_id !== accountId
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
    await query.refetch()
  }
  const columns: DataColumn<TeamMember>[] = [
    {
      id: 'name',
      skeleton: 'person',
      label: t('Member', 'Anggota'),
      required: true,
      cell: (row) => <TeamMemberIdentity member={row} format={format} wrap />,
    },
    {
      id: 'roles',
      skeleton: 'badge',
      label: t('Roles', 'Peran'),
      cell: (row) => (
        <AssignedRoleChips
          roles={row.roles}
          emptyLabel={t('No team roles', 'Tanpa peran tim')}
        />
      ),
    },
    {
      id: 'status',
      skeleton: 'badge',
      label: t('Membership', 'Keanggotaan'),
      cell: (row) => <AccountState active={row.active} />,
    },
    {
      id: 'created_at',
      skeleton: 'date',
      label: t('Joined at', 'Bergabung pada'),
      cell: (row) => (
        <time dateTime={row.created_at ?? undefined}>
          {format(row.created_at)}
        </time>
      ),
    },
  ]
  const actions: DataRowAction<TeamMember>[] = [
    {
      label: t('View account', 'Lihat akun'),
      icon: Eye,
      available: () => fresh && team.capabilities.view_members,
      onSelect: inspectMember,
    },
    {
      label: t('Edit access', 'Edit akses'),
      icon: Pencil,
      available: change,
      onSelect: (member) => setAction({ kind: 'edit', member }),
    },
    {
      label: t(
        'Request password reset email',
        'Minta email pengaturan ulang kata sandi',
      ),
      icon: Mail,
      available: canReset,
      onSelect: (member) => setAction({ kind: 'reset-email', member }),
    },
    {
      label: t('Remove member', 'Hapus anggota'),
      icon: UserMinus,
      destructive: true,
      available: remove,
      onSelect: (member) => setAction({ kind: 'remove', member }),
    },
  ]
  return (
    <section ref={panel} className="min-w-0 space-y-3">
      <AccessToolbar
        search={search}
        onSearch={(v) => {
          updateFilters(
            { memberSearch: v.slice(0, 100), memberPage: undefined },
            true,
          )
        }}
        placeholder={t('Search members…', 'Cari anggota…')}
        filters={[
          {
            label: t('Membership', 'Keanggotaan'),
            value: status,
            options: [
              {
                value: 'all',
                label: t('All memberships', 'Semua keanggotaan'),
              },
              { value: 'active', label: t('Active', 'Aktif') },
              { value: 'inactive', label: t('Inactive', 'Nonaktif') },
            ],
            onChange: (v) => {
              updateFilters({ memberStatus: v, memberPage: undefined })
            },
          },
          ...(canFilterRole
            ? [
                {
                  label: t('Role', 'Peran'),
                  value: roleId,
                  options: [
                    { value: 'all', label: t('All roles', 'Semua peran') },
                    ...(roleChoices.isSuccess ? roleChoices.data : []).map(
                      (role) => ({ value: role.id, label: role.name }),
                    ),
                  ],
                  onChange: (value: string) => {
                    updateFilters({ memberRole: value, memberPage: undefined })
                  },
                },
              ]
            : []),
        ]}
        canClear={search !== '' || status !== 'all' || roleId !== 'all'}
        onClear={() => {
          updateFilters({
            memberSearch: undefined,
            memberStatus: undefined,
            memberRole: undefined,
            memberPage: undefined,
          })
        }}
        actions={
          manage && (
            <Button
              size="sm"
              className="min-h-(--portal-control-height-sm) w-full whitespace-nowrap sm:w-auto"
              disabled={!fresh}
              onClick={() => setAction({ kind: 'assign' })}
            >
              <UserPlus aria-hidden />
              {t('Assign member', 'Tetapkan anggota')}
            </Button>
          )
        }
      />
      {canFilterRole &&
        roleChoices.isError &&
        !accessDenied(roleChoices.error) && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {t(
              'Could not load role filters.',
              'Filter peran tidak dapat dimuat.',
            )}
            <Button
              variant="link"
              className="min-h-11"
              onClick={() => void roleChoices.refetch()}
            >
              {t('Retry', 'Coba lagi')}
            </Button>
          </div>
        )}
      <AccessLoadState
        loading={false}
        error={accessDenied(query.error) ? query.error : null}
        onRetry={() => void query.refetch()}
      >
        {
          <DataTable
            rows={denied ? [] : (query.data?.items ?? [])}
            loading={query.isPending}
            refreshing={query.isFetching}
            error={query.isError}
            onRetry={() => void query.refetch()}
            rowId={(row) => row.id}
            rowLabel={(row) => row.name}
            columns={columns}
            hiddenColumns={[]}
            actions={actions}
            getRowAction={() => actions[0]}
            compactMobile={{
              identity: (row) => (
                <TeamMemberIdentity member={row} format={format} compact wrap />
              ),
              summary: (row) => (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {row.team_admin && (
                    <span className="sr-only">
                      {t('Team Admin', 'Admin tim')}
                    </span>
                  )}
                  <AssignedRoleChips
                    roles={row.roles}
                    emptyLabel={t('No team roles', 'Tanpa peran tim')}
                    hideEmpty
                  />
                  <AccountState active={row.active} />
                </div>
              ),
              summaryColumnIds: ['roles', 'status'],
              skeletonSummary: ['badge', 'badge'],
              sortLabel: t('Order', 'Urutan'),
              ascendingLabel: t('Ascending', 'Menaik'),
              descendingLabel: t('Descending', 'Menurun'),
            }}
            locale={language}
            navigation={{
              mode: 'pagination',
              page: query.data?.page ?? page,
              pageSize: query.data?.per_page ?? 20,
              total: query.data?.total ?? 0,
              onPageChange: (memberPage) => updateFilters({ memberPage }),
            }}
          />
        }
      </AccessLoadState>
      {selectedMember && !denied && (
        <TeamMemberDrawer
          key={team.id + ':' + selectedMember}
          team={team}
          accountId={accountId}
          membershipId={selectedMember}
          scope={scope}
          onClose={closeMember}
          onRestoreFocus={restoreFocus}
        />
      )}
      {!lostAction &&
        (action?.kind === 'assign' || action?.kind === 'edit') &&
        manage && (
          <TeamMemberFlow
            accountId={accountId}
            authorityReady={fresh}
            team={team}
            member={action.member}
            onClose={close}
            onSaved={saved}
            scope={scope}
            globalDirectory={
              scope === 'console' &&
              session.capabilities.includes('teams.members.manage')
            }
          />
        )}
      {!lostAction &&
        action?.kind === 'reset-email' &&
        action.member &&
        canReset(action.member) &&
        query.data?.items.some(
          (row) => row.id === action.member!.id && canReset(row),
        ) && (
          <AccessProofDialog
            accountId={accountId}
            authorityReady={fresh}
            title={t(
              'Request password reset email',
              'Minta email pengaturan ulang kata sandi',
            )}
            description={t(
              'Request a recovery email for this exact team member. The account holder remains in control of their password.',
              'Minta email pemulihan untuk anggota tim ini. Pemilik akun tetap mengendalikan kata sandinya.',
            )}
            summary={
              <AccessTargetSummary
                target={{
                  label: t('Target account', 'Akun target'),
                  name: action.member.name,
                  account: {
                    secondary: action.member.username
                      ? '@' + action.member.username
                      : undefined,
                    verified: action.member.email_verified,
                  },
                  facts: [{ label: t('Team', 'Tim'), value: team.name }],
                }}
              />
            }
            actionLabel={t('Queue reset email', 'Antrekan email pemulihan')}
            onClose={close}
            onCommit={async () => {
              await requestTeamMemberResetEmail(team.id, action.member!.user_id)
              notifyPortal({
                title: t(
                  'Reset email request queued',
                  'Permintaan email pemulihan masuk antrean',
                ),
                description: t(
                  'Delivery has not yet been confirmed.',
                  'Pengiriman belum dikonfirmasi.',
                ),
                variant: 'success',
                operationId: 'team-reset-email',
              })
              await saved()
            }}
            onError={() => undefined}
          />
        )}
      {!lostAction &&
        action?.kind === 'remove' &&
        action.member &&
        remove(action.member) && (
          <TeamStateFlow
            accountId={accountId}
            authorityReady={fresh}
            title={t('Remove member', 'Hapus anggota')}
            description={t(
              'Remove only the membership in this team. The account itself remains.',
              'Hapus hanya keanggotaan di tim ini. Akun tetap ada.',
            )}
            target={{
              label: t('Target account', 'Akun target'),
              name: action.member.name,
              account: {
                secondary: action.member.username
                  ? '@' + action.member.username
                  : undefined,
                verified: action.member.email_verified,
              },
              facts: [{ label: t('Team', 'Tim'), value: team.name }],
            }}
            destructive
            onClose={close}
            onCommit={(reason) =>
              removeTeamMember(
                team.id,
                action.member!.id,
                {
                  version: team.version,
                  reason,
                },
                scope,
              )
            }
            onSaved={saved}
          />
        )}
    </section>
  )
}
