import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuthLanguage } from '@/features/auth'
import { AccessActionDialog } from '@/features/access-management/components/access-action-dialog'
import { AccessSelect } from '@/features/access-management/components/access-presentation'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  createTeam,
  getTeamCandidates,
  updateTeam,
  type TeamDetail,
} from '../api/teams-client'
export function TeamEditFlow({
  accountId,
  team,
  onClose,
  onSaved,
}: {
  accountId: string
  team?: TeamDetail
  onClose: () => void
  onSaved: (team: TeamDetail) => Promise<void> | void
}) {
  const { t } = useAuthLanguage(),
    [version] = useState(team?.version ?? 0),
    [name, setName] = useState(team?.name ?? ''),
    [description, setDescription] = useState(team?.description ?? ''),
    [requestsOpen, setRequestsOpen] = useState(
      team?.access_requests_open ?? false,
    ),
    [search, setSearch] = useState(''),
    [user, setUser] = useState(''),
    [proof, setProof] = useState(false),
    [error, setError] = useState<unknown>(null)
  const debounced = useDebouncedSearch(search)
  const candidate = useQuery({
    queryKey: ['team-admin', accountId, 'create-candidates', debounced],
    queryFn: ({ signal }) =>
      getTeamCandidates(null, { search: debounced, page: 1 }, signal),
    enabled: !team,
    retry: false,
    staleTime: 0,
  })
  const title = team ? t('Edit team', 'Edit tim') : t('Create team', 'Buat tim')
  const valid =
    name.trim().length > 0 &&
    (!!team ||
      (!candidate.isError &&
        search === debounced &&
        candidate.data?.items.some(
          (item) => item.id === user && item.workspace_eligible,
        )))
  if (proof)
    return (
      <AccessProofDialog
        accountId={accountId}
        title={t('Confirm team change', 'Konfirmasi perubahan tim')}
        description={title}
        summary={<p className="break-words font-medium">{name}</p>}
        actionLabel={title}
        onClose={() => setProof(false)}
        onCommit={async () => {
          const saved = team
            ? await updateTeam(team.id, {
                version,
                name: name.trim(),
                description: description.trim(),
                access_requests_open: requestsOpen,
              })
            : await createTeam({
                name: name.trim(),
                description: description.trim(),
                access_requests_open: requestsOpen,
                initial_admin_user_id: user,
              })
          await onSaved(saved)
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
              'Update this team’s name and description.',
              'Perbarui nama dan deskripsi tim ini.',
            )
          : t(
              'Choose a name and an eligible registered account as the first team admin.',
              'Pilih nama dan akun terdaftar yang memenuhi syarat sebagai admin tim pertama.',
            )
      }
      submitLabel={t('Continue', 'Lanjutkan')}
      busy={false}
      error={error ?? candidate.error}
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
      {!team && (
        <div className="space-y-2">
          <Label htmlFor="initial-admin-search">
            {t('Find the initial team admin', 'Cari admin tim pertama')}
          </Label>
          <Input
            id="initial-admin-search"
            className="min-h-11"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setUser('')
            }}
            placeholder={t(
              'Search name or username',
              'Cari nama atau username',
            )}
          />
          <AccessSelect
            id="initial-admin"
            label={t('Initial team admin', 'Admin tim pertama')}
            value={user}
            onChange={setUser}
            choices={(candidate.data?.items ?? [])
              .filter((item) => item.workspace_eligible)
              .map((item) => ({
                id: item.id,
                label: item.name + ' · @' + item.username,
              }))}
            disabled={
              candidate.isPending || candidate.isError || search !== debounced
            }
          />
          {candidate.data && candidate.data.total > candidate.data.per_page && (
            <p className="text-xs text-muted-foreground">
              {t(
                'Narrow your search to find the account.',
                'Persempit pencarian untuk menemukan akun.',
              )}
            </p>
          )}
        </div>
      )}
    </AccessActionDialog>
  )
}
