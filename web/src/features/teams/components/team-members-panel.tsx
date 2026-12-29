import { Eye, Mail, Pencil, UserMinus } from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import {
  AccessIdentity,
  AccessLoadState,
  AccessToolbar,
  AccountState,
} from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  getTeamMembers,
  teamQueryPrefix,
  type TeamApiScope,
  removeTeamMember,
  requestTeamMemberResetEmail,
  type TeamDetail,
  type TeamMember,
} from '../api/teams-client'
import { TeamMemberFlow } from './team-member-flow'
import { TeamStateFlow } from './team-state-flow'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { notifyPortal } from '@/components/shared/notify-portal'
export function TeamMembersPanel({
  accountId,
  team,
  onSaved,
  onOpenUser,
  scope = 'console',
}: {
  accountId: string
  team: TeamDetail
  onSaved: () => void | Promise<void>
  onOpenUser?: (id: string) => void
  scope?: TeamApiScope
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity()
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('all'),
    [page, setPage] = useState(1),
    [action, setAction] = useState<{
      kind: 'assign' | 'edit' | 'remove' | 'reset-email'
      member?: TeamMember
    } | null>(null)
  const debounced = useDebouncedSearch(search)
  const query = useQuery({
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team.id,
      'members',
      { search: debounced, status, page },
    ],
    queryFn: ({ signal }) =>
      getTeamMembers(
        team.id,
        { search: debounced, status, page },
        signal,
        scope,
      ),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const denied = accessDenied(query.error)
  const fresh = query.isSuccess && !query.isFetching && search === debounced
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
      label: t('Member', 'Anggota'),
      required: true,
      cell: (row) => (
        <AccessIdentity name={row.name} secondary={'@' + row.username} />
      ),
    },
    {
      id: 'roles',
      label: t('Roles', 'Peran'),
      cell: (row) => (
        <div className="flex max-w-56 flex-wrap gap-1">
          {row.team_admin && (
            <Badge variant="secondary">{t('Team Admin', 'Admin Tim')}</Badge>
          )}
          {row.roles.map((role) => (
            <Badge variant="outline" key={role.id} className="font-normal">
              {role.name}
            </Badge>
          ))}
          {!row.team_admin && !row.roles.length && '—'}
        </div>
      ),
    },
    {
      id: 'status',
      label: t('Membership', 'Keanggotaan'),
      cell: (row) => <AccountState active={row.active} />,
    },
    {
      id: 'effective',
      label: t('Effective access', 'Akses efektif'),
      cell: (row) =>
        row.effective
          ? t('Available', 'Tersedia')
          : t('Unavailable', 'Tidak tersedia'),
    },
  ]
  const actions: DataRowAction<TeamMember>[] = [
    ...(onOpenUser && session.capabilities.includes('users.view')
      ? [
          {
            label: t('View account', 'Lihat akun'),
            icon: Eye,
            onSelect: (row: TeamMember) => onOpenUser(row.user_id),
          },
        ]
      : []),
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
    <section className="min-w-0 space-y-3">
      <AccessToolbar
        search={search}
        onSearch={(v) => {
          setSearch(v)
          setPage(1)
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
              setStatus(v)
              setPage(1)
            },
          },
        ]}
        canClear={search !== '' || status !== 'all'}
        onClear={() => {
          setSearch('')
          setStatus('all')
          setPage(1)
        }}
        actions={
          manage && (
            <Button
              className="min-h-11 whitespace-nowrap"
              disabled={!fresh}
              onClick={() => setAction({ kind: 'assign' })}
            >
              <UserPlus aria-hidden />
              {t('Assign member', 'Tetapkan anggota')}
            </Button>
          )
        }
      />
      <AccessLoadState
        loading={false}
        error={accessDenied(query.error) ? query.error : null}
        onRetry={() => void query.refetch()}
      >
        {
          <DataTable
            rows={query.data?.items ?? []}
            loading={query.isPending || search !== debounced}
            refreshing={query.isFetching}
            error={query.isError}
            onRetry={() => void query.refetch()}
            rowId={(row) => row.id}
            rowLabel={(row) => row.name}
            columns={columns}
            hiddenColumns={[]}
            actions={actions}
            compactMobile={{
              identity: (row) => (
                <AccessIdentity
                  name={row.name}
                  secondary={
                    '@' +
                    row.username +
                    (row.team_admin ? ' · ' + t('Team Admin', 'Admin Tim') : '')
                  }
                />
              ),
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
              onPageChange: setPage,
            }}
          />
        }
      </AccessLoadState>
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
              <div className="space-y-1 break-words">
                <p className="font-medium">
                  {action.member.name} · @{action.member.username}
                </p>
                <p className="text-muted-foreground">{team.name}</p>
              </div>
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
            target={action.member.name}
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
