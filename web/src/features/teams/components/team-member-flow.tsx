import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessSelect } from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  assignTeamMember,
  getTeamCandidates,
  getTeamRoleOptions,
  teamQueryPrefix,
  type TeamApiScope,
  updateTeamMember,
  type TeamDetail,
  type TeamMember,
} from '../api/teams-client'
export function TeamMemberFlow({
  accountId,
  team,
  member,
  recipient,
  onClose,
  onSaved,
  globalDirectory,
  scope = 'console',
  authorityReady = true,
}: {
  accountId: string
  team: TeamDetail
  member?: TeamMember
  recipient?: { id: string; name: string; username: string }
  onClose: () => void
  onSaved: () => void | Promise<void>
  globalDirectory: boolean
  scope?: TeamApiScope
  authorityReady?: boolean
}) {
  const { t } = useAuthLanguage(),
    [version] = useState(team.version),
    [search, setSearch] = useState(recipient?.username ?? ''),
    [user, setUser] = useState(member?.user_id ?? recipient?.id ?? ''),
    [roles, setRoles] = useState<string[]>(
      member?.roles.map((role) => role.id) ?? [],
    ),
    [admin, setAdmin] = useState(member?.team_admin ?? false),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const debounced = useDebouncedSearch(search)
  const candidates = useQuery({
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team.id,
      'member-candidate',
      debounced,
    ],
    queryFn: ({ signal }) =>
      getTeamCandidates(team.id, { search: debounced, page: 1 }, signal, scope),
    enabled: !member && (globalDirectory || !!debounced.trim()),
    retry: false,
    staleTime: 0,
  })
  const roleQuery = useQuery({
    queryKey: [teamQueryPrefix(scope), accountId, team.id, 'assignable-roles'],
    queryFn: async ({ signal }) => {
      const first = await getTeamRoleOptions(team.id, 1, signal, scope)
      const all = [...first.items]
      for (
        let page = 2;
        page <= Math.ceil(first.total / first.per_page);
        page++
      ) {
        if (page > 50) throw new Error('Too many roles to safely load')
        all.push(
          ...(await getTeamRoleOptions(team.id, page, signal, scope)).items,
        )
      }
      return all
    },
    retry: false,
    staleTime: 0,
  })
  const allowed = roleQuery.data?.filter((role) => role.can_assign) ?? []
  const validUser = member
    ? member.active
    : !candidates.isError &&
      search === debounced &&
      candidates.data?.items.some((item) => item.id === user)
  const validRoleGrants =
    roleQuery.isSuccess &&
    roles.every((id) => allowed.some((role) => role.id === id))
  const validRoles = validRoleGrants && (admin || roles.length > 0)
  const lastAdmin = !!(
    member?.team_admin &&
    member.effective &&
    (team.effective_admins ?? 0) <= 1
  )
  const workspaceEligible =
    member?.workspace_eligible ??
    candidates.data?.items.find((item) => item.id === user)
      ?.workspace_eligible === true
  const valid = !!(
    validUser &&
    validRoles &&
    (!lastAdmin || admin) &&
    (!admin || workspaceEligible)
  )
  const title = member
    ? t('Edit member access', 'Edit akses anggota')
    : t('Assign member', 'Tetapkan anggota')
  const who =
    member?.name ??
    recipient?.name ??
    candidates.data?.items.find((c) => c.id === user)?.name ??
    ''
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        authorityReady={
          authorityReady &&
          valid &&
          !roleQuery.isFetching &&
          !candidates.isFetching
        }
        title={title}
        description={t(
          'Confirm the exact membership and roles.',
          'Konfirmasi keanggotaan dan peran yang tepat.',
        )}
        summary={
          <div className="space-y-1 break-words">
            <p className="font-medium">
              {team.name} · {who}
            </p>
            <p>
              {[
                ...(admin ? [t('Team Admin', 'Admin Tim')] : []),
                ...allowed
                  .filter((role) => roles.includes(role.id))
                  .map((role) => role.name),
              ].join(', ') ||
                t(
                  'Member without additional roles',
                  'Anggota tanpa peran tambahan',
                )}
            </p>
          </div>
        }
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          const input = {
            version,
            role_ids: roles,
            ...(team.capabilities.manage_admins ? { team_admin: admin } : {}),
          }
          if (member) await updateTeamMember(team.id, member.id, input, scope)
          else {
            const selected = candidates.data?.items.find((c) => c.id === user)
            await assignTeamMember(
              team.id,
              {
                ...input,
                user_id: user,
                ...(scope === 'workspace'
                  ? { recipient_username: selected?.username }
                  : {}),
              },
              scope,
            )
          }
          await onSaved()
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={t(
        'Assign an existing verified account directly. This is not an invitation.',
        'Tetapkan akun terverifikasi yang sudah terdaftar secara langsung. Ini bukan undangan.',
      )}
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error ?? roleQuery.error ?? candidates.error}
      disabled={
        !valid ||
        !authorityReady ||
        roleQuery.isFetching ||
        candidates.isFetching
      }
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
        <p className="text-xs text-muted-foreground">{t('Team', 'Tim')}</p>
        <p className="break-words font-medium">{team.name}</p>
      </div>
      {member ? (
        <p className="break-words font-medium">
          {member.name} · @{member.username}
        </p>
      ) : recipient ? (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            {t('Recipient', 'Penerima')}
          </p>
          <p className="break-words font-medium">
            {recipient.name} · @{recipient.username}
          </p>
          {candidates.isSuccess && !validUser && (
            <p className="text-sm text-muted-foreground">
              {t(
                'This account is already a member or no longer eligible. Open the team to manage existing membership.',
                'Akun ini sudah menjadi anggota atau tidak lagi memenuhi syarat. Buka tim untuk mengelola keanggotaan yang ada.',
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="team-recipient-search">
            {t('Find registered account', 'Cari akun terdaftar')}
          </Label>
          <Input
            id="team-recipient-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setUser('')
            }}
            className="min-h-11"
            placeholder={
              globalDirectory
                ? t('Search name or username', 'Cari nama atau username')
                : t('Exact username', 'Username yang persis')
            }
          />
          <AccessSelect
            id="team-recipient"
            label={t('Recipient', 'Penerima')}
            value={user}
            choices={(candidates.data?.items ?? []).map((item) => ({
              id: item.id,
              label: item.name + ' · @' + item.username,
            }))}
            onChange={setUser}
            disabled={!candidates.isSuccess || search !== debounced}
          />
        </div>
      )}
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">
          {t('Team roles', 'Peran tim')}
        </legend>
        {allowed.map((role) => (
          <label
            key={role.id}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 text-sm"
          >
            <Checkbox
              checked={roles.includes(role.id)}
              onCheckedChange={(checked) =>
                setRoles((value) =>
                  checked === true
                    ? [...new Set([...value, role.id])]
                    : value.filter((id) => id !== role.id),
                )
              }
            />
            <span className="min-w-0 break-words">{role.name}</span>
          </label>
        ))}
        {roleQuery.isSuccess && !allowed.length && (
          <p className="text-sm text-muted-foreground">
            {t(
              'No assignable team roles.',
              'Tidak ada peran tim yang dapat diberikan.',
            )}
          </p>
        )}
        {roleQuery.isSuccess && !admin && roles.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t(
              'Select at least one team role for a regular member.',
              'Pilih setidaknya satu peran tim untuk anggota biasa.',
            )}
          </p>
        )}
        {!validRoleGrants && member && roleQuery.isSuccess && (
          <p className="text-sm text-muted-foreground">
            {t(
              'Your account cannot change one or more existing grants.',
              'Akun Anda tidak dapat mengubah satu atau beberapa izin yang sudah diberikan.',
            )}
          </p>
        )}
      </fieldset>
      {team.capabilities.manage_admins && (
        <label className="flex min-h-11 items-center gap-3 rounded-md border px-3 text-sm">
          <Checkbox
            checked={admin}
            onCheckedChange={(v) => setAdmin(v === true)}
            disabled={lastAdmin || (!admin && !workspaceEligible)}
          />
          <span>
            {t('Team Admin', 'Admin Tim')}
            {lastAdmin && (
              <span className="block text-xs text-muted-foreground">
                {t(
                  'The last effective admin must remain.',
                  'Admin efektif terakhir harus dipertahankan.',
                )}
              </span>
            )}
          </span>
        </label>
      )}
    </AccessActionDialog>
  )
}
