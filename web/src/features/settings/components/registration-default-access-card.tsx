import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldAlert, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { useDebouncedSearch } from '@/features/access-management/api/use-access-list'
import { useAuthLanguage } from '@/features/auth'
import { notifyPortal } from '@/components/shared/notify-portal'
import { ApiHttpError } from '@/services/api/client'
import {
  getDefaultAccess,
  getDefaultAccessTargets,
  updateDefaultAccess,
} from '../api/registration-default-access-client'
import type { RegistrationDefaultAccess } from '@/services/api/generated/registrationDefaultAccess'
import type { RegistrationDefaultAccessTargetsItemsItem as Target } from '@/services/api/generated/registrationDefaultAccessTargetsItemsItem'

type Draft = {
  enabled: boolean
  version: number
  team: { id: string; name: string } | null
  roles: Target[]
}

function toDraft(value: RegistrationDefaultAccess): Draft {
  const valid = value.enabled && !value.stale
  return {
    enabled: value.enabled,
    version: value.version,
    team:
      valid && value.team_id && value.team_name
        ? { id: value.team_id, name: value.team_name }
        : null,
    roles: valid
      ? value.roles.map((role) => ({
          ...role,
          requires_mfa: value.requires_mfa,
        }))
      : [],
  }
}

function ScopePreview({
  teamName,
  roles,
  enabled,
  mode,
  mfa,
}: {
  teamName?: string | null
  roles: readonly { id: string; name: string; permissions: readonly string[] }[]
  enabled: boolean
  mode: 'team' | 'app'
  mfa: boolean
}) {
  const { t } = useAuthLanguage()
  if (!enabled)
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'No default grant. New accounts may request access or accept an eligible invitation.',
          'Tidak ada akses default. Akun baru dapat meminta akses atau menerima undangan yang memenuhi syarat.',
        )}
      </p>
    )
  const keys = [...new Set(roles.flatMap((role) => role.permissions))]
  return (
    <div className="space-y-2 min-w-0">
      <p className="font-medium break-words">
        {mode === 'app'
          ? t('Application workspace', 'Ruang kerja aplikasi')
          : (teamName ?? t('Team not selected', 'Tim belum dipilih'))}
      </p>
      <div className="flex flex-wrap gap-1">
        {roles.map((role) => (
          <Badge
            key={role.id}
            variant="outline"
            className="max-w-full whitespace-normal break-all"
          >
            {role.name}
          </Badge>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('Effective default permissions', 'Izin default efektif')}
      </p>
      <ul className="space-y-1 text-sm">
        {keys.map((key) => (
          <li key={key}>
            {key === 'admin.console.enter'
              ? t('Application entry only', 'Hanya masuk aplikasi')
              : t('View team members', 'Lihat anggota tim')}
          </li>
        ))}
        {keys.length === 0 && (
          <li>
            {roles.length === 0
              ? t(
                  'Choose eligible roles to preview permissions.',
                  'Pilih peran yang memenuhi syarat untuk melihat izin.',
                )
              : t('Ordinary membership only', 'Hanya keanggotaan biasa')}
          </li>
        )}
      </ul>
      {mfa && (
        <p className="text-xs font-medium text-foreground">
          {t(
            'Target policy requires MFA before assignment.',
            'Kebijakan target mewajibkan MFA sebelum pemberian akses.',
          )}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {t(
          'Verified email and all required security steps are checked before any grant.',
          'Email terverifikasi dan seluruh langkah keamanan yang diwajibkan diperiksa sebelum pemberian akses.',
        )}
      </p>
    </div>
  )
}

export function RegistrationDefaultAccessCard({
  accountId,
  parentVersion,
  otherDraft,
}: {
  accountId: string
  parentVersion: number
  otherDraft: boolean
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const key = [
    'settings',
    accountId,
    'access-registration',
    'default-access',
  ] as const
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getDefaultAccess(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const data = query.data
  const [stage, setStage] = useState<'edit' | 'proof' | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [teamSearch, setTeamSearch] = useState('')
  const [roleSearch, setRoleSearch] = useState('')
  const teamQuery = useDebouncedSearch(teamSearch, 300)
  const roleQuery = useDebouncedSearch(roleSearch, 300)
  const mode = data?.mode ?? 'app'
  const teams = useQuery({
    queryKey: [...key, 'teams', teamQuery],
    queryFn: ({ signal }) => getDefaultAccessTargets(null, teamQuery, signal),
    enabled:
      stage === 'edit' &&
      draft?.enabled === true &&
      data?.can_manage === true &&
      mode === 'team',
    retry: false,
  })
  const roles = useQuery({
    queryKey: [...key, 'roles', draft?.team?.id ?? null, roleQuery],
    queryFn: ({ signal }) =>
      getDefaultAccessTargets(draft?.team?.id ?? null, roleQuery, signal),
    enabled:
      stage === 'edit' &&
      draft?.enabled === true &&
      data?.can_manage === true &&
      (mode === 'app' || !!draft.team),
    retry: false,
  })
  const conflict =
    !!draft &&
    (data?.version !== draft.version || parentVersion !== draft.version)
  const ready =
    !!data?.can_manage &&
    !query.isFetching &&
    !query.isError &&
    !conflict &&
    !otherDraft
  const validDraft =
    !!draft &&
    (!draft.enabled ||
      (draft.roles.length > 0 && (mode === 'app' || !!draft.team)))
  const dirty =
    !!draft &&
    !!data &&
    (draft.enabled !== data.enabled ||
      (draft.enabled &&
        (data.stale ||
          (draft.team?.id ?? null) !== data.team_id ||
          [...draft.roles.map((role) => role.id)].sort().join(',') !==
            [...data.roles.map((role) => role.id)].sort().join(','))))
  const preview = draft && (
    <ScopePreview
      enabled={draft.enabled}
      mode={mode}
      roles={draft.roles}
      teamName={draft.team?.name}
      mfa={draft.roles.some((role) => role.requires_mfa)}
    />
  )
  function close() {
    setDraft(null)
    setStage(null)
    setTeamSearch('')
    setRoleSearch('')
  }

  return (
    <Card className="gap-0 settings-panel">
      <CardHeader className="border-b bg-muted/30 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>{t('Default access', 'Akses default')}</CardTitle>
            <CardDescription>
              {t(
                'Optional ordinary access for new public registrations only. Existing or invited accounts are not changed.',
                'Akses biasa opsional hanya untuk pendaftaran publik baru. Akun lama atau undangan tidak diubah.',
              )}
            </CardDescription>
          </div>
          {data ? (
            <Badge
              variant={data.enabled && !data.stale ? 'default' : 'secondary'}
            >
              {data.enabled
                ? data.stale
                  ? t('Review required', 'Perlu ditinjau')
                  : t('On', 'Aktif')
                : t('Off', 'Nonaktif')}
            </Badge>
          ) : (
            <Skeleton className="h-5 w-14" />
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 py-4">
        {!data && !query.isError ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-9 w-28" />
          </div>
        ) : query.isError ? (
          <Alert>
            <AlertDescription className="space-y-2">
              <p>
                {t(
                  'Could not verify the current default access policy.',
                  'Kebijakan akses default belum dapat dipastikan.',
                )}
              </p>
              <Button variant="outline" onClick={() => void query.refetch()}>
                {t('Try again', 'Coba lagi')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          data && (
            <>
              {!data.can_manage && data.enabled ? (
                <p className="text-sm text-muted-foreground">
                  {t(
                    'You may view the policy state. Target details require exact assignment authority.',
                    'Anda dapat melihat status kebijakan. Detail target memerlukan kewenangan penetapan yang tepat.',
                  )}
                </p>
              ) : data.stale ? (
                <Alert variant="destructive">
                  <ShieldAlert aria-hidden />
                  <AlertDescription>
                    {t(
                      'Configured access is no longer eligible. New default grants are suspended until an authorized operator reviews the selection.',
                      'Akses yang dikonfigurasi tidak lagi memenuhi syarat. Pemberian akses default ditangguhkan sampai operator berwenang meninjau pilihan.',
                    )}
                  </AlertDescription>
                </Alert>
              ) : (
                <ScopePreview
                  enabled={data.enabled}
                  mode={data.mode}
                  teamName={data.team_name}
                  roles={data.roles}
                  mfa={data.requires_mfa}
                />
              )}
              {data.can_manage && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    disabled={otherDraft}
                    onClick={() => {
                      setDraft(toDraft(data))
                      setStage('edit')
                    }}
                  >
                    {t('Configure default access', 'Atur akses default')}
                  </Button>
                  {otherDraft && (
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'Save or discard the current registration settings first.',
                        'Simpan atau buang pengaturan pendaftaran saat ini terlebih dahulu.',
                      )}
                    </p>
                  )}
                </div>
              )}
            </>
          )
        )}
      </CardContent>

      {stage === 'edit' && draft && data?.can_manage && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
        >
          <DialogContent size="wide" layout="scroll">
            <DialogHeader className="border-b px-5 py-4 pr-14">
              <DialogTitle>
                {t('Configure default access', 'Atur akses default')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'Applies only to future public registrations that complete identity and security checks. Changing this policy retires pending default offers, without changing existing access.',
                  'Hanya berlaku untuk pendaftaran publik berikutnya yang menyelesaikan pemeriksaan identitas dan keamanan. Perubahan kebijakan membatalkan penawaran default tertunda, tanpa mengubah akses yang sudah ada.',
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-1 min-w-0">
                  <Label htmlFor="registration-default-enabled">
                    {t('Enable default access', 'Aktifkan akses default')}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Default: Off. No administrator, management, export, recovery, or sensitive permissions are eligible.',
                      'Default: Nonaktif. Izin administrator, pengelolaan, ekspor, pemulihan, atau izin sensitif tidak memenuhi syarat.',
                    )}
                  </p>
                </div>
                <Switch
                  id="registration-default-enabled"
                  checked={draft.enabled}
                  onCheckedChange={(enabled) =>
                    setDraft((current) =>
                      current ? { ...current, enabled } : current,
                    )
                  }
                />
              </div>
              {draft.enabled && (
                <>
                  {mode === 'team' && (
                    <SearchableOptionSelect
                      label={t('Default team', 'Tim default')}
                      value={draft.team?.id ?? ''}
                      options={(teams.data?.items ?? []).map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))}
                      onChange={(id) => {
                        const selected = teams.data?.items.find(
                          (item) => item.id === id,
                        )
                        setRoleSearch('')
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                team: selected
                                  ? { id: selected.id, name: selected.name }
                                  : null,
                                roles: [],
                              }
                            : current,
                        )
                      }}
                      remoteSearch={{
                        onQueryChange: setTeamSearch,
                        pending: teams.isFetching || teamSearch !== teamQuery,
                        selectedOption: draft.team
                          ? { value: draft.team.id, label: draft.team.name }
                          : undefined,
                        loadingLabel: t(
                          'Loading eligible teams',
                          'Memuat tim yang memenuhi syarat',
                        ),
                      }}
                      searchable
                    />
                  )}
                  {(mode === 'app' || draft.team) && (
                    <div className="space-y-3">
                      {draft.roles.length > 0 && (
                        <div className="flex min-w-0 flex-wrap gap-1.5">
                          {draft.roles.map((role) => (
                            <Badge
                              key={role.id}
                              variant="outline"
                              className="h-auto gap-1 max-w-full py-0.5 pl-2 pr-0.5"
                            >
                              <span className="break-all">{role.name}</span>
                              <Button
                                variant="text"
                                size="icon-sm"
                                className="max-md:size-11 shrink-0"
                                aria-label={t('Remove ', 'Hapus ') + role.name}
                                onClick={() =>
                                  setDraft((current) =>
                                    current
                                      ? {
                                          ...current,
                                          roles: current.roles.filter(
                                            (item) => item.id !== role.id,
                                          ),
                                        }
                                      : current,
                                  )
                                }
                              >
                                <X aria-hidden />
                              </Button>
                            </Badge>
                          ))}
                        </div>
                      )}
                      <SearchableOptionSelect
                        label={t(
                          'Add eligible ordinary role',
                          'Tambahkan peran biasa yang memenuhi syarat',
                        )}
                        value=""
                        options={(roles.data?.items ?? [])
                          .filter(
                            (item) =>
                              !draft.roles.some((r) => r.id === item.id),
                          )
                          .map((item) => ({
                            value: item.id,
                            label: item.name,
                          }))}
                        onChange={(id) => {
                          const selected = roles.data?.items.find(
                            (item) => item.id === id,
                          )
                          if (selected)
                            setDraft((current) =>
                              current &&
                              current.roles.length < 10 &&
                              !current.roles.some(
                                (item) => item.id === selected.id,
                              )
                                ? {
                                    ...current,
                                    roles: [...current.roles, selected],
                                  }
                                : current,
                            )
                        }}
                        disabled={draft.roles.length >= 10}
                        allowClear={false}
                        searchable
                        remoteSearch={{
                          onQueryChange: setRoleSearch,
                          pending: roles.isFetching || roleSearch !== roleQuery,
                          loadingLabel: t(
                            'Loading eligible roles',
                            'Memuat peran yang memenuhi syarat',
                          ),
                        }}
                      />
                      {(roles.data?.truncated || teams.data?.truncated) && (
                        <p className="text-xs text-muted-foreground">
                          {t(
                            'Search to find more eligible targets.',
                            'Gunakan pencarian untuk menemukan target lainnya.',
                          )}
                        </p>
                      )}
                    </div>
                  )}
                  {((teams.isError && mode === 'team') || roles.isError) && (
                    <Alert variant="destructive">
                      <AlertDescription>
                        {t(
                          'Could not load eligible targets. Close and reopen configuration to retry.',
                          'Target yang memenuhi syarat tidak dapat dimuat. Tutup dan buka kembali konfigurasi untuk mencoba lagi.',
                        )}
                      </AlertDescription>
                    </Alert>
                  )}
                </>
              )}
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2 text-sm">
                <p className="font-semibold">
                  {t('Review effective scope', 'Tinjau cakupan efektif')}
                </p>
                {preview}
              </div>
              {conflict && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {t(
                      'Policy changed. Close and reopen configuration before saving.',
                      'Kebijakan berubah. Tutup dan buka kembali konfigurasi sebelum menyimpan.',
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </DialogBody>
            <DialogFooter className="border-t px-5 py-4">
              <Button variant="outline" onClick={close}>
                {t('Cancel', 'Batal')}
              </Button>
              <Button
                disabled={!validDraft || !dirty || conflict || otherDraft}
                onClick={() => setStage('proof')}
              >
                {t('Review and verify', 'Tinjau dan verifikasi')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {stage === 'proof' && draft && data?.can_manage && (
        <AccessProofDialog
          accountId={accountId}
          title={t(
            'Confirm default registration access',
            'Konfirmasi akses default pendaftaran',
          )}
          description={t(
            'Only future public registrations may receive this exact access.',
            'Hanya pendaftaran publik berikutnya yang dapat menerima akses ini.',
          )}
          summary={preview}
          actionLabel={t('Verify and save', 'Verifikasi dan simpan')}
          authorityReady={ready && validDraft && dirty}
          onClose={() => setStage('edit')}
          onCommit={async () => {
            const saved = await updateDefaultAccess({
              enabled: draft.enabled,
              version: draft.version,
              team_id: draft.enabled ? (draft.team?.id ?? null) : null,
              role_ids: draft.enabled ? draft.roles.map((role) => role.id) : [],
            })
            client.setQueryData(key, saved)
            close()
            await client.invalidateQueries({
              queryKey: ['settings', accountId, 'access-registration'],
            })
            notifyPortal({
              operationId: 'settings.default-access.save',
              title: t(
                'Default access policy saved',
                'Kebijakan akses default tersimpan',
              ),
              variant: 'success',
              dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
            })
          }}
          onError={(error) => {
            if (
              error instanceof ApiHttpError &&
              [409, 401, 403].includes(error.status)
            ) {
              void query.refetch()
              setStage('edit')
            }
          }}
        />
      )}
    </Card>
  )
}
