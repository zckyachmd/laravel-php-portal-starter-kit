import { useFilteredQuery } from '@/hooks/use-filtered-query'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconPicker } from '@/components/shared/icon-picker'
import { TeamGlyph, TeamIcon } from '@/components/shared/team-icon'
import { teamIconKeys } from '@/components/shared/team-icon-state'
import { workspaceKey } from '@/features/team-workspace/workspace-state'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import {
  SearchableOptionSelect,
  type SelectOption,
} from '@/components/shared/option-select'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { AccessTargetSummary } from '@/features/access-management/components/offer-summary'
import {
  createTeam,
  getTeamCandidates,
  updateTeam,
  type TeamDetail,
  type TeamSummary,
} from '../api/teams-client'
export function TeamEditFlow({
  accountId,
  team,
  onClose,
  onSaved,
}: {
  accountId: string
  team?: TeamSummary
  onClose: () => void
  onSaved: (team: TeamDetail) => Promise<void> | void
}) {
  const client = useQueryClient()
  const { t } = useAuthLanguage(),
    [version] = useState(team?.version ?? 0),
    [name, setName] = useState(team?.name ?? ''),
    [description, setDescription] = useState(team?.description ?? ''),
    [icon, setIcon] = useState<string | null>(team?.icon ?? null),
    [requestsOpen, setRequestsOpen] = useState(
      team?.access_requests_open ?? false,
    ),
    [search, setSearch] = useState(''),
    [admin, setAdmin] = useState<SelectOption>(),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const candidate = useFilteredQuery({
    filterScope: [accountId, 'team-create-candidates'],
    queryKey: ['team-admin', accountId, 'create-candidates', search],
    queryFn: ({ signal }) =>
      getTeamCandidates(null, { search, page: 1 }, signal),
    enabled: !team,
    retry: false,
    staleTime: 0,
  })
  const title = team ? t('Edit team', 'Edit tim') : t('Create team', 'Buat tim')
  const settled = candidate.isSuccess && !candidate.isFetching
  const currentAdmin = candidate.data?.items.find(
    (item) => item.id === admin?.value,
  )
  // The retained choice was selected from an eligible server result. A later
  // search page may not contain it; creation still rechecks exact eligibility.
  const valid =
    name.trim().length > 0 &&
    (!!team ||
      (!!admin && settled && currentAdmin?.workspace_eligible !== false))
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        title={t('Confirm team change', 'Konfirmasi perubahan tim')}
        description={title}
        summary={
          <AccessTargetSummary
            target={{
              label: team
                ? t('Target team', 'Tim target')
                : t('New team', 'Tim baru'),
              name: team?.name ?? name.trim(),
            }}
            facts={[
              {
                label: t('Team icon', 'Ikon tim'),
                value: (
                  <span className="flex items-center gap-2">
                    <TeamIcon name={name} icon={icon} className="size-7" />
                    <span>
                      {icon
                        ? icon.slice('lucide:'.length)
                        : t('Team initials', 'Inisial tim')}
                    </span>
                  </span>
                ),
              },
              ...(team && name.trim() !== team.name
                ? [{ label: t('New name', 'Nama baru'), value: name.trim() }]
                : []),
              ...(!team && admin
                ? [
                    {
                      label: t('Initial administrator', 'Administrator awal'),
                      value: admin.label,
                    },
                  ]
                : []),
              {
                label: t('Description', 'Deskripsi'),
                value: description.trim() || '—',
              },
              {
                label: t('Access requests', 'Permintaan akses'),
                value: requestsOpen
                  ? t('Allowed', 'Diizinkan')
                  : t('Not allowed', 'Tidak diizinkan'),
              },
            ]}
          />
        }
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          const saved = team
            ? await updateTeam(team.id, {
                version,
                name: name.trim(),
                description: description.trim(),
                icon,
                access_requests_open: requestsOpen,
              })
            : await createTeam({
                name: name.trim(),
                description: description.trim(),
                icon,
                access_requests_open: requestsOpen,
                initial_admin_user_id: admin?.value ?? '',
              })
          await Promise.all([
            onSaved(saved),
            client.invalidateQueries({
              queryKey: workspaceKey(accountId),
              exact: true,
            }),
          ])
        }}
        onError={setError}
      />
    )
  return (
    <AccessActionDialog
      title={title}
      description={
        team
          ? t(
              'Update this team’s name, icon and description.',
              'Perbarui nama, ikon dan deskripsi tim ini.',
            )
          : t(
              'Choose a name and an eligible registered account as the first team admin.',
              'Pilih nama dan akun terdaftar yang memenuhi syarat sebagai admin tim pertama.',
            )
      }
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error ?? (team ? null : candidate.error)}
      disabled={!valid}
      onClose={onClose}
      onSubmit={() => {
        setError(null)
        setProof(true)
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="team-name">{t('Team name', 'Nama tim')}</Label>
        <Input
          id="team-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          required
          className="min-h-11"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="team-description">
          {t('Description', 'Deskripsi')}
        </Label>
        <Textarea
          id="team-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          rows={3}
        />
      </div>
      <div className="min-w-0 space-y-1.5">
        <Label htmlFor="team-icon-picker">{t('Team icon', 'Ikon tim')}</Label>
        <IconPicker
          id="team-icon-picker"
          icons={teamIconKeys}
          t={t}
          value={icon}
          onChange={setIcon}
          onClear={() => setIcon(null)}
          emptyLabel={t('Use team initials', 'Gunakan inisial tim')}
          emptyPreview={<TeamGlyph name={name} />}
          disabled={false}
        />
        <p className="text-xs text-muted-foreground">
          {t(
            'Optional. Choose a bundled icon or keep the team initials.',
            'Opsional. Pilih ikon yang tersedia atau gunakan inisial tim.',
          )}
        </p>
      </div>
      {!team && (
        <SearchableOptionSelect
          label={t('Initial team admin', 'Admin tim pertama')}
          value={admin?.value ?? ''}
          options={
            settled
              ? candidate.data.items
                  .filter((item) => item.workspace_eligible)
                  .map((item) => ({
                    value: item.id,
                    label: item.name + ' · @' + item.username,
                  }))
              : []
          }
          allowClear
          responsiveSheet
          remoteSearch={{
            selectedOption: admin,
            onQueryChange: setSearch,
            pending: candidate.isPending || candidate.isFetching,
            loadingLabel: t('Searching accounts…', 'Mencari akun…'),
          }}
          messages={{
            select: t(
              'Select an eligible account',
              'Pilih akun yang memenuhi syarat',
            ),
            search: t('Search name or username…', 'Cari nama atau username…'),
            clear: t('Clear', 'Hapus'),
            clearSearch: t('Clear search', 'Hapus pencarian'),
            current: t('Current selection', 'Pilihan saat ini'),
            empty: t(
              'No matching eligible accounts.',
              'Tidak ada akun yang memenuhi syarat.',
            ),
            count: (count) =>
              t(
                count + (count === 1 ? ' account' : ' accounts'),
                count + ' akun',
              ),
            close: t('Close', 'Tutup'),
            expand: t('Expand options', 'Perluas pilihan'),
            collapse: t('Collapse options', 'Ciutkan pilihan'),
          }}
          onChange={(id) => {
            if (!id) return setAdmin(undefined)
            if (!settled) return
            const item = candidate.data.items.find(
              (account) => account.id === id && account.workspace_eligible,
            )
            if (item)
              setAdmin({
                value: item.id,
                label: item.name + ' · @' + item.username,
              })
          }}
        />
      )}
      <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
        <div className="min-w-0 space-y-1">
          <Label htmlFor="open-team-requests">
            {t('Allow access requests', 'Izinkan permintaan akses')}
          </Label>
          <p className="text-sm text-muted-foreground">
            {t(
              'This team can be discovered by verified accounts requesting membership. No access is granted automatically.',
              'Tim ini dapat ditemukan oleh akun terverifikasi yang meminta keanggotaan. Akses tidak diberikan otomatis.',
            )}
          </p>
        </div>
        <Switch
          id="open-team-requests"
          checked={requestsOpen}
          onCheckedChange={setRequestsOpen}
        />
      </div>
    </AccessActionDialog>
  )
}
