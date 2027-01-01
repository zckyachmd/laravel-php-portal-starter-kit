import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useRef, useState, type ComponentProps } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Crown } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Checkbox } from '@/components/ui/checkbox'
import { useAuthLanguage } from '@/features/auth'
import type { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  AccessTargetSummary,
  ReviewedRoleSet,
  type AccessTarget,
} from '@/features/access-management/components/offer-summary'
import {
  assignTeamMember,
  getTeamCandidates,
  getTeamRoleOptions,
  teamQueryPrefix,
  type TeamApiScope,
  type TeamCandidate,
  updateTeamMember,
  type TeamDetail,
  type TeamMember,
} from '../api/teams-client'
export function useTeamMemberEditor({
  accountId,
  team,
  member,
  recipient,
  onClose,
  onSaved,
  globalDirectory,
  scope = 'console',
  authorityReady = true,
  inline = false,
}: {
  accountId: string
  team?: TeamDetail
  member?: TeamMember
  recipient?: { id: string; name: string; username: string }
  onClose: () => void
  onSaved: () => void | Promise<void>
  globalDirectory: boolean
  scope?: TeamApiScope
  authorityReady?: boolean
  inline?: boolean
}) {
  const { t } = useAuthLanguage(),
    [pinnedVersion, setPinnedVersion] = useState<number>(),
    [pinnedTeam, setPinnedTeam] = useState<string>(),
    [version] = useState(team?.version),
    [search, setSearch] = useState(recipient?.username ?? ''),
    [user, setUser] = useState(member?.user_id ?? recipient?.id ?? ''),
    [roles, setRoles] = useState<string[]>(
      member?.roles.map((role) => role.id) ?? [],
    ),
    [admin, setAdmin] = useState(member?.team_admin ?? false),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const pickedCandidate = useRef<TeamCandidate | null>(null)
  const [selectedCandidate, setSelectedCandidate] =
    useState<TeamCandidate | null>(null)
  const candidates = useFilteredQuery({
    filterScope: [accountId, team?.id ?? '', scope, 'member-candidates'],
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team?.id ?? '',
      'member-candidate',
      search,
    ],
    queryFn: ({ signal }) =>
      getTeamCandidates(team?.id ?? '', { search, page: 1 }, signal, scope),
    enabled: !!team && !member && (globalDirectory || !!search.trim()),
    retry: false,
    staleTime: 0,
  })
  const roleQuery = useQuery({
    queryKey: [
      teamQueryPrefix(scope),
      accountId,
      team?.id ?? '',
      'assignable-roles',
    ],
    queryFn: async ({ signal }) => {
      const first = await getTeamRoleOptions(team?.id ?? '', 1, signal, scope)
      const all = [...first.items]
      for (
        let page = 2;
        page <= Math.ceil(first.total / first.per_page);
        page++
      ) {
        if (page > 50) throw new Error('Too many roles to safely load')
        all.push(
          ...(await getTeamRoleOptions(team?.id ?? '', page, signal, scope))
            .items,
        )
      }
      return all
    },
    enabled: !!team,
    retry: false,
    staleTime: 0,
  })
  const allowed = roleQuery.data?.filter((role) => role.can_assign) ?? []
  const validUser = member
    ? member.active
    : !candidates.isError &&
      candidates.data?.items.some((item) => item.id === user)
  const validRoleGrants =
    roleQuery.isSuccess &&
    roles.every((id) => allowed.some((role) => role.id === id))
  const validRoles = validRoleGrants && (admin || roles.length > 0)
  const lastAdmin = !!(
    member?.team_admin &&
    member.effective &&
    (team?.effective_admins ?? 0) <= 1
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
  const selected = candidates.data?.items.find((c) => c.id === user)
  const targetUser =
    member ??
    recipient ??
    selected ??
    (selectedCandidate?.id === user ? selectedCandidate : undefined)
  const target: AccessTarget = {
    label: t('Target account', 'Akun target'),
    name: targetUser?.name ?? '',
    account: {
      secondary: targetUser?.username ? '@' + targetUser.username : undefined,
      verified: member?.email_verified,
    },
    facts: [{ label: t('Team', 'Tim'), value: team?.name ?? '' }],
  }
  const proposedRoles = allowed
    .filter((role) => roles.includes(role.id))
    .map((role) => role.name)
  const teamId = team?.id
  if (inline && teamId !== pinnedTeam) {
    setPinnedTeam(teamId)
    setPinnedVersion(undefined)
    setRoles([])
    setAdmin(false)
    setProof(false)
    setError(null)
  }
  function pinVersion() {
    if (inline && pinnedVersion === undefined) setPinnedVersion(team?.version)
  }
  const review =
    proof && team ? (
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
          <AccessTargetSummary
            target={target}
            facts={[
              {
                label: t('Membership', 'Keanggotaan'),
                value: admin
                  ? t('Team Admin', 'Admin Tim')
                  : t('Member', 'Anggota'),
              },
              {
                label: t('Team roles', 'Peran tim'),
                fullWidth: true,
                value: (
                  <ReviewedRoleSet
                    names={proposedRoles}
                    empty={t(
                      'Member without additional roles',
                      'Anggota tanpa peran tambahan',
                    )}
                  />
                ),
              },
            ]}
          />
        }
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          const input = {
            version: (inline ? pinnedVersion : version) ?? team.version,
            role_ids: roles,
            ...(team?.capabilities.manage_admins ? { team_admin: admin } : {}),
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
    ) : null
  const action: ComponentProps<typeof AccessActionDialog> = {
    title,
    description: member
      ? t(
          'Review and update this member’s team access.',
          'Tinjau dan perbarui akses tim anggota ini.',
        )
      : t(
          'Assign an existing verified account directly. This is not an invitation.',
          'Tetapkan akun terverifikasi yang sudah terdaftar secara langsung. Ini bukan undangan.',
        ),
    submitLabel: t('Continue', 'Lanjutkan'),
    busy: false,
    error: error ?? roleQuery.error ?? candidates.error,
    disabled:
      !valid ||
      !authorityReady ||
      roleQuery.isFetching ||
      candidates.isFetching,
    onClose,
    onSubmit: () => {
      pinVersion()
      setError(null)
      setProof(true)
    },
    children: (
      <>
        {member || recipient ? (
          <div className="space-y-2">
            {!inline && <AccessTargetSummary target={target} />}
            {!member && recipient && candidates.isSuccess && !validUser && (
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
            <AccessTargetSummary
              target={{ label: t('Team', 'Tim'), name: team?.name ?? '' }}
            />
            <SearchableOptionSelect
              label={t('Recipient', 'Penerima')}
              value={user}
              options={
                candidates.isSuccess && !candidates.isFetching
                  ? candidates.data.items.map((item) => ({
                      value: item.id,
                      label:
                        item.name +
                        (item.username.trim() ? ' · @' + item.username : ''),
                    }))
                  : []
              }
              searchable
              responsiveSheet
              remoteSearch={{
                onQueryChange: (value) =>
                  setSearch(
                    (value || pickedCandidate.current?.username || '').slice(
                      0,
                      120,
                    ),
                  ),
                pending: candidates.isFetching,
                selectedOption:
                  selectedCandidate?.id === user
                    ? { value: user, label: selectedCandidate.name }
                    : undefined,
                loadingLabel: t('Finding accounts…', 'Mencari akun…'),
              }}
              messages={{
                select: t(
                  'Select eligible account',
                  'Pilih akun yang memenuhi syarat',
                ),
                search: globalDirectory
                  ? t('Search name or username', 'Cari nama atau username')
                  : t('Exact username', 'Username yang persis'),
                clear: t('Clear', 'Hapus'),
                clearSearch: t('Clear search', 'Hapus pencarian'),
                current: t('Current selection', 'Pilihan saat ini'),
                empty: t(
                  'Enter a username to find an eligible account.',
                  'Masukkan username untuk mencari akun yang memenuhi syarat.',
                ),
                count: (count) => count + ' ' + t('accounts', 'akun'),
                close: t('Close', 'Tutup'),
                expand: t('Expand options', 'Perluas opsi'),
                collapse: t('Collapse options', 'Perkecil opsi'),
              }}
              onChange={(id) => {
                const actual =
                  candidates.isSuccess && !candidates.isFetching
                    ? candidates.data.items.find((item) => item.id === id)
                    : undefined
                if (id && !actual) return
                pickedCandidate.current = actual ?? null
                setSelectedCandidate(actual ?? null)
                setUser(id)
                setSearch(actual?.username ?? '')
                if (!member) setAdmin(false)
              }}
            />
            <p className="text-xs text-muted-foreground">
              {globalDirectory
                ? t(
                    'Search registered accounts in the recipient picker.',
                    'Cari akun terdaftar dalam pemilih penerima.',
                  )
                : t(
                    'Find a registered account by exact username.',
                    'Cari akun terdaftar berdasarkan username yang persis.',
                  )}
            </p>
          </div>
        )}
        {roleQuery.isPending ||
        roleQuery.isFetching ||
        (inline && candidates.isFetching) ? (
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-medium">
              {t('Team roles', 'Peran tim')}
            </legend>
            <div role="status" aria-busy="true" className="space-y-2">
              <span className="sr-only">
                {t(
                  'Loading eligible roles…',
                  'Memuat peran yang memenuhi syarat…',
                )}
              </span>
              <Skeleton aria-hidden="true" className="h-11 w-full" />
            </div>
          </fieldset>
        ) : (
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
                  onCheckedChange={(checked) => {
                    pinVersion()
                    setRoles((value) =>
                      checked === true
                        ? [...new Set([...value, role.id])]
                        : value.filter((id) => id !== role.id),
                    )
                  }}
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
        )}
        {team?.capabilities.manage_admins && (
          <div className="space-y-2 rounded-xl border bg-muted/25 p-3">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-semibold">
                  <Crown
                    aria-hidden
                    className="size-4 shrink-0 text-amber-600 dark:text-amber-300"
                  />
                  {t('Team Admin', 'Admin Tim')}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t('Administrative membership', 'Keanggotaan administratif')}
                </span>
              </span>
              <Switch
                checked={admin}
                onCheckedChange={(checked) => {
                  pinVersion()
                  setAdmin(checked)
                }}
                disabled={
                  !authorityReady ||
                  lastAdmin ||
                  (!admin && (!workspaceEligible || !validUser))
                }
                aria-label={t('Team Admin', 'Admin Tim')}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {t(
                'Manage eligible team members and access. This grant is separate from team roles.',
                'Kelola anggota dan akses tim yang memenuhi syarat. Penetapan ini terpisah dari peran tim.',
              )}
            </p>
            <p className="border-t pt-2 text-xs text-muted-foreground">
              {lastAdmin
                ? t(
                    'The last effective admin must remain.',
                    'Admin efektif terakhir harus dipertahankan.',
                  )
                : t(
                    'Requires an eligible account and identity confirmation.',
                    'Memerlukan akun yang memenuhi syarat dan konfirmasi identitas.',
                  )}
            </p>
          </div>
        )}
      </>
    ),
  }
  return { review, action }
}
