import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useState } from 'react'
import { DataTable, type DataColumn } from '@/components/shared/data-table'
import { AccessLoadState } from '@/features/access-management/components/access-presentation'
import { useAccessDate } from '@/features/access-management/components/access-date'
import { useAuthLanguage } from '@/features/auth'
import {
  getTeamHistory,
  teamQueryPrefix,
  type TeamApiScope,
  type TeamEvent,
} from '../api/teams-client'
export function TeamHistoryPanel({
  accountId,
  teamId,
  kind,
  scope = 'console',
}: {
  accountId: string
  teamId: string
  kind: 'activity' | 'audit'
  scope?: TeamApiScope
}) {
  const { t, language } = useAuthLanguage(),
    format = useAccessDate(),
    [page, setPage] = useState(1)
  const query = useFilteredQuery({
    filterScope: [accountId, teamId, scope, kind, 'team-history'],
    queryKey: [teamQueryPrefix(scope), accountId, teamId, kind, page],
    queryFn: ({ signal }) => getTeamHistory(teamId, kind, page, signal, scope),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const labels: Record<string, [string, string]> = {
    'team.created': ['Team created', 'Tim dibuat'],
    'team.updated': ['Team updated', 'Tim diperbarui'],
    'team.archived': ['Team archived', 'Tim diarsipkan'],
    'team.restored': ['Team restored', 'Tim dipulihkan'],
    'member.assigned': ['Member assigned', 'Anggota ditetapkan'],
    'member.updated': ['Member access updated', 'Akses anggota diperbarui'],
    'member.removed': ['Member removed', 'Anggota dihapus'],
    'role.created': ['Role created', 'Peran dibuat'],
    'role.updated': ['Role updated', 'Peran diperbarui'],
    'role.archived': ['Role archived', 'Peran diarsipkan'],
    'role.restored': ['Role restored', 'Peran dipulihkan'],
  }
  const columns: DataColumn<TeamEvent>[] = [
    {
      id: 'action',
      skeleton: 'title',
      label: t('Action', 'Tindakan'),
      required: true,
      cell: (row) =>
        labels[row.action] ? t(...labels[row.action]) : row.action,
    },
    {
      id: 'created',
      skeleton: 'date',
      label: t('Time', 'Waktu'),
      cell: (row) => (
        <time dateTime={row.created_at ?? undefined}>
          {format(row.created_at)}
        </time>
      ),
    },
    {
      id: 'version',
      skeleton: 'count',
      label: t('Revision', 'Revisi'),
      cell: (row) => row.version,
    },
    ...(kind === 'audit'
      ? [
          {
            id: 'actor',
            label: t('Actor ID', 'ID pelaku'),
            cell: (row: TeamEvent) => row.actor_user_id ?? '—',
          },
        ]
      : []),
  ]
  return (
    <AccessLoadState
      loading={query.isPending}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {query.data && (
        <DataTable
          rows={query.data.items}
          emptyTitle={t('No events yet', 'Belum ada peristiwa')}
          emptyDescription={t(
            'Recorded team events will appear here.',
            'Peristiwa tim yang tercatat akan muncul di sini.',
          )}
          rowId={(row) => row.id}
          columns={columns}
          hiddenColumns={[]}
          locale={language}
          navigation={{
            mode: 'pagination',
            page: query.data.page,
            pageSize: query.data.per_page,
            total: query.data.total,
            onPageChange: setPage,
          }}
        />
      )}
    </AccessLoadState>
  )
}
