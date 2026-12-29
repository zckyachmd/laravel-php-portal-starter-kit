import { Archive, ArchiveRestore, Eye, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  DataTable,
  type DataColumn,
  type DataRowAction,
} from '@/components/shared/data-table'
import {
  AccessLoadState,
  AccessToolbar,
} from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { useAuthLanguage } from '@/features/auth'
import { RolePermissionEditor } from '@/features/roles/components/role-permission-editor'
import {
  type PermissionGroup,
  permissionMap,
} from '@/features/roles/permission-draft'
import { TeamStatus } from '../pages/teams-page'
import {
  changeTeamRoleState,
  getTeamRoles,
  teamQueryPrefix,
  saveTeamRole,
  type TeamDetail,
  type TeamRole,
} from '../api/teams-client'
import { TeamStateFlow } from './team-state-flow'
export function TeamRolesPanel({
  accountId,
  team,
  onSaved,
}: {
  accountId: string
  team: TeamDetail
  onSaved: () => void | Promise<void>
}) {
  const { t, language } = useAuthLanguage(),
    [page, setPage] = useState(1),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState('all'),
    [action, setAction] = useState<{
      kind: 'create' | 'edit' | 'view' | 'archive' | 'restore'
      role?: TeamRole
    } | null>(null)
  const debounced = useDebouncedSearch(search)
  const query = useQuery({
    queryKey: [
      teamQueryPrefix('console'),
      accountId,
      team.id,
      'roles',
      page,
      debounced,
      status,
    ],
    queryFn: ({ signal }) =>
      getTeamRoles(team.id, { page, search: debounced, status }, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const catalog = query.data?.permission_catalog ?? []
  const groups: PermissionGroup[] = [
    {
      key: 'team',
      label_en: 'Team permissions',
      label_id: 'Izin tim',
      permissions: catalog,
    },
  ]
  const manage = team.active && team.capabilities.manage_roles
  const canChange = (row: TeamRole) =>
    !!(
      manage &&
      query.isSuccess &&
      row.permissions.every((key) =>
        catalog.some(
          (permission) => permission.key === key && permission.grantable,
        ),
      )
    )
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
    await query.refetch()
  }
  const columns: DataColumn<TeamRole>[] = [
    {
      id: 'name',
      label: t('Role', 'Peran'),
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-medium break-words">{row.name}</p>
          {row.description && (
            <p className="text-xs text-muted-foreground break-words">
              {row.description}
            </p>
          )}
        </div>
      ),
      required: true,
    },
    {
      id: 'permissions',
      label: t('Permissions', 'Izin'),
      cell: (row) => row.permissions.length,
    },
    {
      id: 'members',
      label: t('Members', 'Anggota'),
      cell: (row) => row.members ?? '—',
    },
    {
      id: 'status',
      label: t('Status', 'Status'),
      cell: (row) => <TeamStatus active={row.active} />,
    },
  ]
  const actions: DataRowAction<TeamRole>[] = [
    {
      label: t('View role', 'Lihat peran'),
      icon: Eye,
      onSelect: (role) => setAction({ kind: 'view', role }),
    },
    {
      label: t('Edit role', 'Edit peran'),
      icon: Pencil,
      available: (role) => canChange(role) && role.active,
      onSelect: (role) => setAction({ kind: 'edit', role }),
    },
    {
      label: t('Restore role', 'Pulihkan peran'),
      icon: ArchiveRestore,
      available: (role) => canChange(role) && !role.active,
      onSelect: (role) => setAction({ kind: 'restore', role }),
    },
    {
      label: t('Archive role', 'Arsipkan peran'),
      icon: Archive,
      destructive: true,
      available: (role) => canChange(role) && role.active,
      onSelect: (role) => setAction({ kind: 'archive', role }),
    },
  ]
  return (
    <section className="min-w-0 space-y-3">
      <AccessToolbar
        search={search}
        placeholder={t('Search roles', 'Cari peran')}
        onSearch={(value) => {
          setSearch(value)
          setPage(1)
        }}
        filters={[
          {
            label: t('Status', 'Status'),
            value: status,
            options: [
              { value: 'all', label: t('All statuses', 'Semua status') },
              { value: 'active', label: t('Active', 'Aktif') },
              { value: 'archived', label: t('Archived', 'Diarsipkan') },
            ],
            onChange: (value) => {
              setStatus(value)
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
              disabled={
                !query.isSuccess || query.isFetching || search !== debounced
              }
              onClick={() => setAction({ kind: 'create' })}
            >
              <Plus aria-hidden />
              {t('Create team role', 'Buat peran tim')}
            </Button>
          )
        }
      />
      <AccessLoadState
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {query.data && (
          <DataTable
            rows={query.data.items}
            emptyTitle={
              search.trim() || status !== 'all'
                ? t('No matching roles', 'Tidak ada peran yang cocok')
                : t('No custom team roles', 'Belum ada peran tim khusus')
            }
            emptyDescription={t(
              'Available team roles will appear here.',
              'Peran tim yang tersedia akan muncul di sini.',
            )}
            rowId={(row) => row.id}
            rowLabel={(row) => row.name}
            columns={columns}
            hiddenColumns={[]}
            actions={actions}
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
      {action?.kind === 'view' && action.role && (
        <AccessActionDialog
          title={action.role.name}
          description={t('Team role permissions', 'Izin peran tim')}
          submitLabel={t('Close', 'Tutup')}
          busy={false}
          error={null}
          onClose={close}
          onSubmit={close}
        >
          <ul className="space-y-2 text-sm">
            {action.role.permissions.map((key) => (
              <li key={key} className="rounded-lg border px-3 py-2 break-all">
                {catalog.find((p) => p.key === key)
                  ? t(
                      catalog.find((p) => p.key === key)!.label_en,
                      catalog.find((p) => p.key === key)!.label_id,
                    )
                  : key}
              </li>
            ))}
          </ul>
        </AccessActionDialog>
      )}
      {(action?.kind === 'create' || action?.kind === 'edit') && manage && (
        <TeamRoleEditFlow
          accountId={accountId}
          team={team}
          role={action.role}
          groups={groups}
          onClose={close}
          onSaved={saved}
        />
      )}
      {(action?.kind === 'archive' || action?.kind === 'restore') &&
        action.role &&
        canChange(action.role) && (
          <TeamStateFlow
            accountId={accountId}
            title={
              action.kind === 'archive'
                ? t('Archive role', 'Arsipkan peran')
                : t('Restore role', 'Pulihkan peran')
            }
            description={
              action.kind === 'archive'
                ? t(
                    'Archiving removes existing grants to this role.',
                    'Pengarsipan menghapus pemberian peran ini yang sudah ada.',
                  )
                : t(
                    'Restoring makes the role available; previous grants are not restored.',
                    'Pemulihan menyediakan kembali peran, tetapi tidak mengembalikan pemberian sebelumnya.',
                  )
            }
            target={action.role.name}
            destructive={action.kind === 'archive'}
            onClose={close}
            onCommit={(reason) =>
              changeTeamRoleState(
                team.id,
                action.role!.id,
                action.kind as 'archive' | 'restore',
                { version: team.version, reason },
              )
            }
            onSaved={saved}
          />
        )}
    </section>
  )
}
function TeamRoleEditFlow({
  accountId,
  team,
  role,
  groups,
  onClose,
  onSaved,
}: {
  accountId: string
  team: TeamDetail
  role?: TeamRole
  groups: PermissionGroup[]
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [version] = useState(team.version),
    [name, setName] = useState(role?.name ?? ''),
    [description, setDescription] = useState(role?.description ?? ''),
    [permissions, setPermissions] = useState<string[]>(role?.permissions ?? []),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const catalog = permissionMap(groups),
    valid =
      !!name.trim() &&
      permissions.every(
        (key) =>
          catalog.get(key)?.grantable &&
          catalog
            .get(key)!
            .requires.every((required) => permissions.includes(required)),
      )
  const title = role
    ? t('Edit team role', 'Edit peran tim')
    : t('Create team role', 'Buat peran tim')
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        title={title}
        description={t(
          'Confirm the exact team role definition.',
          'Konfirmasi definisi peran tim yang tepat.',
        )}
        summary={
          <p className="break-words font-medium">
            {team.name} · {name} · {permissions.length}{' '}
            {t('permissions', 'izin')}
          </p>
        }
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          await saveTeamRole(team.id, role?.id ?? null, {
            version,
            name: name.trim(),
            description: description.trim(),
            permissions,
          })
          await onSaved()
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={team.name}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error}
      disabled={!valid}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="team-role-name">{t('Role name', 'Nama peran')}</Label>
        <Input
          className="min-h-11"
          id="team-role-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="team-role-description">
          {t('Description', 'Deskripsi')}
        </Label>
        <Textarea
          id="team-role-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
        />
      </div>
      <RolePermissionEditor
        groups={groups}
        selected={permissions}
        onChange={setPermissions}
      />
    </AccessActionDialog>
  )
}
