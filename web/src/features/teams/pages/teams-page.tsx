import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Pencil,
  Plus,
} from 'lucide-react'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { useEffect, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { validateTeamDirectorySearch } from '@/features/access-management/directory-filter-state'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  DataTable,
  DataTableOrder,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import {
  AccessLoadState,
  AccessPageHeader,
  AccessStats,
  AccessToolbar,
  TeamIdentity,
} from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import { Badge } from '@/components/ui/badge'
import { useAccessDate } from '@/features/access-management/components/access-date'
import {
  getTeams,
  setTeamState,
  type TeamSummary,
  type TeamQuery,
} from '../api/teams-client'
import { TeamEditFlow } from '../components/team-edit-flow'
import { TeamStateFlow } from '../components/team-state-flow'
export function TeamStatus({ active }: { active: boolean }) {
  const { t } = useAuthLanguage()
  return (
    <Badge
      variant="outline"
      className={
        active
          ? 'font-normal gap-1 border-emerald-600/35 text-emerald-700 dark:text-emerald-300'
          : 'font-normal text-muted-foreground'
      }
    >
      {active ? t('Active', 'Aktif') : t('Archived', 'Diarsipkan')}
    </Badge>
  )
}
export function TeamsPage({
  onOpenTeam,
}: {
  onOpenTeam: (id: string) => void
}) {
  const { t, language } = useAuthLanguage(),
    session = useSessionIdentity(),
    client = useQueryClient(),
    format = useAccessDate()
  const accountId = session.user?.id ?? ''
  const view =
    session.capabilities.includes('teams.view') &&
    session.capabilities.includes('admin.console.enter')
  const manageTeam = view && session.capabilities.includes('teams.manage')
  const manage =
    manageTeam &&
    session.capabilities.includes('teams.admins.manage') &&
    session.capabilities.includes('teams.members.manage')
  const route = useSearch({ from: '/auth-flow/teams' })
  const navigate = useNavigate()
  const search = route.search ?? ''
  const status: TeamQuery['status'] = route.status ?? 'all'
  const sort = route.sort ?? 'name'
  const direction = route.direction ?? 'asc'
  const page = route.page ?? 1
  function updateFilters(patch: Record<string, unknown>, replace = false) {
    void navigate({
      to: '/teams',
      search: (previous) =>
        validateTeamDirectorySearch({ ...previous, ...patch }),
      replace,
      resetScroll: false,
    })
  }
  const [create, setCreate] = useState(false),
    [rowMutation, setRowMutation] = useState<{
      accountId: string
      team: TeamSummary
      kind: 'edit' | 'archive' | 'restore'
    } | null>(null)
  const debounced = useDebouncedSearch(search)
  const input = { search: debounced, status, sort, direction, page }
  const query = useQuery({
    queryKey: ['team-admin', accountId, 'directory', input],
    queryFn: ({ signal }) => getTeams(input, signal),
    enabled: view,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === accountId ? previous : undefined,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  })
  const denied = accessDenied(query.error)
  const rowMutationAvailable =
    !!rowMutation &&
    manageTeam &&
    !denied &&
    rowMutation.accountId === accountId &&
    !query.data?.items.some(
      (row) =>
        row.id === rowMutation.team.id &&
        row.active !== rowMutation.team.active,
    )
  const authorityReady =
    query.isSuccess &&
    !query.isFetching &&
    !query.isPlaceholderData &&
    search === debounced
  useEffect(() => {
    if (denied || !manage) queueMicrotask(() => setCreate(false))
  }, [denied, manage])
  useEffect(() => {
    if (rowMutation && !rowMutationAvailable)
      queueMicrotask(() => setRowMutation(null))
  }, [rowMutation, rowMutationAvailable])
  if (!view || denied) return <SettingsError code={403} />
  const columns: DataColumn<TeamSummary>[] = [
    {
      id: 'name',
      label: t('Team', 'Tim'),
      required: true,
      sortable: true,
      cell: (row) => (
        <TeamIdentity name={row.name} secondary={row.description} />
      ),
    },
    {
      id: 'members',
      label: t('Members', 'Anggota'),
      sortable: true,
      cell: (row) => <span className="tabular-nums">{row.members ?? '—'}</span>,
    },
    {
      id: 'effective_admins',
      label: t('Effective admins', 'Admin efektif'),
      sortable: true,
      cell: (row) => (
        <span className="tabular-nums">{row.effective_admins ?? '—'}</span>
      ),
    },
    {
      id: 'status',
      label: t('Status', 'Status'),
      cell: (row) => <TeamStatus active={row.active} />,
    },
    {
      id: 'created',
      label: t('Created', 'Dibuat'),
      sortable: true,
      cell: (row) => (
        <time
          dateTime={row.created_at ?? undefined}
          className="whitespace-nowrap tabular-nums"
        >
          {format(row.created_at)}
        </time>
      ),
    },
  ]
  const actions: DataRowAction<TeamSummary>[] = [
    {
      label: t('Open team', 'Buka tim'),
      icon: ArrowUpRight,
      onSelect: (row) => onOpenTeam(row.id),
    },
    {
      label: t('Edit team', 'Edit tim'),
      icon: Pencil,
      available: (row) => manageTeam && row.active,
      onSelect: (row) => openRowMutation(row, 'edit'),
    },
    {
      label: t('Archive team', 'Arsipkan tim'),
      icon: Archive,
      destructive: true,
      available: (row) => manageTeam && row.active,
      onSelect: (row) => openRowMutation(row, 'archive'),
    },
    {
      label: t('Restore team', 'Pulihkan tim'),
      icon: ArchiveRestore,
      available: (row) => manageTeam && !row.active,
      onSelect: (row) => openRowMutation(row, 'restore'),
    },
  ]
  function openRowMutation(
    team: TeamSummary,
    kind: 'edit' | 'archive' | 'restore',
  ) {
    if (!manageTeam || !authorityReady || team.active !== (kind !== 'restore'))
      return
    setCreate(false)
    setRowMutation({ accountId, team, kind })
  }
  async function afterRowMutation() {
    setRowMutation(null)
    await client.invalidateQueries({ queryKey: ['team-admin', accountId] })
  }
  function selectSort(id: string, next: 'asc' | 'desc') {
    if (!['name', 'members', 'effective_admins', 'created'].includes(id)) return
    updateFilters({ sort: id, direction: next, page: undefined })
  }
  return (
    <main className="min-w-0 space-y-5">
      <AccessPageHeader
        summary
        title={t('Teams', 'Tim')}
        description={t(
          'Manage workspaces and their memberships.',
          'Kelola ruang kerja dan keanggotaannya.',
        )}
        stats={
          <AccessStats
            layout="summary"
            pending={query.isPending}
            items={[
              {
                count: query.isError
                  ? null
                  : (query.data?.counts.total ?? null),
                label: t('Total teams', 'Total tim'),
              },
              {
                count: query.isError
                  ? null
                  : (query.data?.counts.active ?? null),
                label: t('Active', 'Aktif'),
                tone: 'active',
              },
              {
                count: query.isError
                  ? null
                  : (query.data?.counts.archived ?? null),
                label: t('Archived', 'Diarsipkan'),
              },
            ]}
          />
        }
        actions={
          manage && (
            <Button
              className="min-h-11 whitespace-nowrap"
              disabled={
                !query.isSuccess ||
                query.isFetching ||
                query.isPlaceholderData ||
                search !== debounced
              }
              onClick={() => setCreate(true)}
            >
              <Plus aria-hidden />
              {t('Create team', 'Buat tim')}
            </Button>
          )
        }
      />
      <section className="space-y-3">
        <AccessToolbar
          search={search}
          onSearch={(value) => {
            updateFilters(
              { search: value.slice(0, 100), page: undefined },
              true,
            )
          }}
          placeholder={t('Search teams…', 'Cari tim…')}
          filters={[
            {
              label: t('Status', 'Status'),
              value: status,
              options: [
                { value: 'all', label: t('All statuses', 'Semua status') },
                { value: 'active', label: t('Active', 'Aktif') },
                { value: 'archived', label: t('Archived', 'Diarsipkan') },
              ],
              onChange(value) {
                if (
                  value === 'all' ||
                  value === 'active' ||
                  value === 'archived'
                ) {
                  updateFilters({ status: value, page: undefined })
                }
              },
            },
          ]}
          order={
            <DataTableOrder
              locale={language}
              columns={columns}
              columnId={sort}
              direction={direction}
              label={t('Sort teams', 'Urutkan tim')}
              ascendingLabel={t('Ascending', 'Menaik')}
              descendingLabel={t('Descending', 'Menurun')}
              compact
              disabled={
                query.isFetching ||
                query.isPending ||
                query.isPlaceholderData ||
                search !== debounced
              }
              onSelect={selectSort}
            />
          }
          canClear={search !== '' || status !== 'all'}
          onClear={() => {
            updateFilters({
              search: undefined,
              status: undefined,
              page: undefined,
            })
          }}
        />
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
              hiddenColumns={[]}
              actions={actions}
              getRowAction={() => actions[0]}
              locale={language}
              compactMobile={{
                identity: (row) => (
                  <TeamIdentity
                    name={row.name}
                    secondary={
                      row.members === null
                        ? t('Archived', 'Diarsipkan')
                        : `${row.members} ${t(row.members === 1 ? 'member' : 'members', 'anggota')} · ${row.effective_admins ?? '—'} ${t(row.effective_admins === 1 ? 'admin' : 'admins', 'admin')}`
                    }
                  />
                ),
                summary: (row) => <TeamStatus active={row.active} />,
                summaryColumnIds: ['members', 'effective_admins', 'status'],
                orderInToolbar: true,
                sortLabel: t('Sort teams', 'Urutkan tim'),
                ascendingLabel: t('Ascending', 'Menaik'),
                descendingLabel: t('Descending', 'Menurun'),
              }}
              sort={{
                columnId: sort,
                direction,
                onChange: (id) =>
                  selectSort(
                    id,
                    sort === id && direction === 'asc' ? 'desc' : 'asc',
                  ),
                onSelect: selectSort,
              }}
              navigation={{
                mode: 'pagination',
                page: query.data?.page ?? page,
                pageSize: query.data?.per_page ?? 20,
                total: query.data?.total ?? 0,
                onPageChange: (page) => updateFilters({ page }),
              }}
            />
          }
        </AccessLoadState>
      </section>
      {rowMutation?.kind === 'edit' && rowMutationAvailable && (
        <TeamEditFlow
          key={rowMutation.team.id}
          accountId={accountId}
          team={rowMutation.team}
          onClose={() => setRowMutation(null)}
          onSaved={afterRowMutation}
        />
      )}
      {rowMutation && rowMutation.kind !== 'edit' && rowMutationAvailable && (
        <TeamStateFlow
          key={rowMutation.team.id + ':' + rowMutation.kind}
          accountId={accountId}
          authorityReady={authorityReady}
          title={
            rowMutation.kind === 'archive'
              ? t('Archive team', 'Arsipkan tim')
              : t('Restore team', 'Pulihkan tim')
          }
          description={
            rowMutation.kind === 'archive'
              ? t(
                  'Team members lose access to this workspace while it is archived.',
                  'Anggota kehilangan akses ke ruang kerja ini selama diarsipkan.',
                )
              : t(
                  'Restore the workspace if its membership is still eligible.',
                  'Pulihkan ruang kerja jika keanggotaannya masih memenuhi syarat.',
                )
          }
          target={rowMutation.team.name}
          destructive={rowMutation.kind === 'archive'}
          onClose={() => setRowMutation(null)}
          onCommit={(reason) =>
            setTeamState(
              rowMutation.team.id,
              rowMutation.kind === 'archive' ? 'archive' : 'restore',
              { version: rowMutation.team.version, reason },
            )
          }
          onSaved={afterRowMutation}
        />
      )}
      {create && manage && !accessDenied(query.error) && (
        <TeamEditFlow
          accountId={accountId}
          onClose={() => setCreate(false)}
          onSaved={async (team) => {
            setCreate(false)
            await client.invalidateQueries({
              queryKey: ['team-admin', accountId],
            })
            onOpenTeam(team.id)
          }}
        />
      )}
    </main>
  )
}
