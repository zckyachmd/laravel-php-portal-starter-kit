import { SecurityPolicyFields } from '../components/security-policy-fields'
import { useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { SettingsDiscardDialog } from '../components/settings-discard-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  AuthError,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { blocksAuthenticationDraftNavigation } from '../authentication-route-state'
import { SettingsError } from '../components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import type { AuthenticationSettings } from '@/services/api/generated/authenticationSettings'
import {
  getAuthenticationSettings,
  updateAuthenticationSettings,
  policyConflict,
  updateAuthenticationDraft,
} from '../api/authentication-settings-client'
import { MfaRuleEditor } from '../components/mfa-rule-editor'

export function AuthenticationPolicyPanel() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const canView = session.capabilities.includes('settings.authentication.view')
  const canManage =
    canView && session.capabilities.includes('settings.authentication.manage')
  const id = session.user?.id ?? ''
  const key = ['settings', id, 'authentication'] as const
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getAuthenticationSettings(signal),
    enabled: canView,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  if (
    !canView ||
    (query.error instanceof ApiHttpError &&
      (query.error.status === 401 || query.error.status === 403))
  )
    return <SettingsError code={403} />
  if (
    !query.data &&
    query.error instanceof ApiHttpError &&
    query.error.status === 500
  )
    return <SettingsError code={500} retry={() => void query.refetch()} />
  return (
    <div className="min-w-0 space-y-5">
      {query.isError && !query.data ? (
        <Card>
          <CardContent className="space-y-4">
            <AuthError error={query.error} />
            <Button variant="outline" onClick={() => void query.refetch()}>
              {t('Try again', 'Coba lagi')}
            </Button>
          </CardContent>
        </Card>
      ) : !query.data ? (
        <Card>
          <CardContent
            role="status"
            aria-label={t(
              'Loading authentication settings',
              'Memuat pengaturan autentikasi',
            )}
            className="space-y-4"
          >
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-28 w-full" />
          </CardContent>
        </Card>
      ) : (
        <PolicyEditor
          current={query.data}
          canManage={canManage}
          authorityPending={query.isFetching || query.isError}
          refreshError={query.isError ? query.error : undefined}
          id={id}
          reload={async () => {
            await query.refetch()
          }}
        />
      )}
    </div>
  )
}

function PolicyEditor({
  current,
  canManage,
  authorityPending,
  refreshError,
  id,
  reload,
}: {
  current: AuthenticationSettings
  canManage: boolean
  authorityPending: boolean
  refreshError?: unknown
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const refresh = useSessionRefresh()
  const [draft, setDraft] = useState<AuthenticationSettings | null>(null)
  const [stale, setStale] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const action = useAuthAction()
  const conflict = stale || policyConflict(draft, current)
  const dirty = draft !== null
  const viewValue = draft ?? current
  const valid =
    Number.isInteger(viewValue.username_min_length) &&
    Number.isInteger(viewValue.username_max_length) &&
    viewValue.username_min_length >= 3 &&
    viewValue.username_max_length <= 32 &&
    viewValue.username_min_length <= viewValue.username_max_length &&
    Number.isInteger(viewValue.password_min_length) &&
    viewValue.password_min_length >= 12 &&
    viewValue.password_min_length <= 64 &&
    (viewValue.password_expiry_days === null ||
      (Number.isInteger(viewValue.password_expiry_days) &&
        viewValue.password_expiry_days >= 1 &&
        viewValue.password_expiry_days <= 36500))
  const disabled = !canManage || authorityPending || action.busy || conflict

  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) =>
      blocksAuthenticationDraftNavigation(dirty, from, next),
    enableBeforeUnload: () => dirty,
    withResolver: true,
  })

  function discard() {
    setDraft(null)
    setStale(false)
    action.clear()
  }
  async function save() {
    if (!draft || disabled || !valid) return
    const submitted = {
      force_mfa: draft.force_mfa,
      version: draft.version,
      rules: draft.rules,
      password_expiry_days: draft.password_expiry_days,
      passkeys_enabled: draft.passkeys_enabled,
      allow_username_sign_in: draft.allow_username_sign_in,
      allow_username_edit: draft.allow_username_edit,
      username_pattern: draft.username_pattern,
      username_min_length: draft.username_min_length,
      username_max_length: draft.username_max_length,
      username_allowed_separators: draft.username_allowed_separators,
      password_min_length: draft.password_min_length,
      password_require_uppercase: draft.password_require_uppercase,
      password_require_lowercase: draft.password_require_lowercase,
      password_require_digit: draft.password_require_digit,
      password_require_symbol: draft.password_require_symbol,
    }
    const saved = await updateAuthenticationSettings(submitted)
    setDraft(null)
    setStale(false)
    setConfirm(false)
    client.setQueryData(['settings', id, 'authentication'], saved)
    notifyPortal({
      operationId: 'settings.authentication.save',
      title: t(
        'Authentication policy saved',
        'Kebijakan autentikasi tersimpan',
      ),
      variant: 'success',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
    await client.invalidateQueries({
      queryKey: ['auth', 'options'],
      exact: true,
    })
    await refresh()
  }
  function proofError(error: unknown) {
    if (error instanceof ApiHttpError && error.status === 409) {
      setStale(true)
      setConfirm(false)
      void reload()
    }
    if (error instanceof ApiHttpError && [401, 403].includes(error.status)) {
      setConfirm(false)
      void refresh().catch(() => {})
    }
  }

  return (
    <>
      {refreshError !== undefined && (
        <Alert variant="destructive">
          <AlertDescription className="space-y-2">
            <p>
              {t(
                'Could not verify the latest policy. Your draft is unchanged.',
                'Kebijakan terbaru belum dapat dipastikan. Draf Anda tetap tersimpan.',
              )}
            </p>
            <Button variant="outline" onClick={() => void reload()}>
              {t('Try again', 'Coba lagi')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {t('Security policy', 'Kebijakan keamanan')}
        </h2>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          {(
            [
              ['security-mfa', t('MFA', 'MFA')],
              ['security-password', t('Passwords', 'Kata sandi')],
              ['security-username', t('Username', 'Nama pengguna')],
              ['security-passkeys', t('Passkeys', 'Passkey')],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              variant="outline"
              className="min-h-11"
              onClick={() => {
                const target = document.getElementById(id)
                target?.scrollIntoView({ block: 'start' })
                target?.focus({ preventScroll: true })
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <Card
        id="security-mfa"
        tabIndex={-1}
        className="gap-0 settings-panel scroll-mt-20"
      >
        <CardHeader className="border-b bg-muted/30 pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <CardTitle>
                {t('Multi-factor authentication', 'Autentikasi multifaktor')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Require additional verification before an account can access protected features.',
                  'Wajibkan verifikasi tambahan sebelum akun dapat mengakses fitur terlindungi.',
                )}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 py-4">
          <div className="flex items-start justify-between rounded-lg border border-accent bg-accent/45 text-accent-foreground p-4 gap-4 min-w-0">
            <div className="min-w-0 space-y-1">
              <label className="font-semibold" htmlFor="force-mfa">
                {t(
                  'Require MFA for everyone',
                  'Wajibkan MFA untuk semua pengguna',
                )}
              </label>
              <p id="force-mfa-help" className="text-sm text-muted-foreground">
                {t(
                  'Require users to complete eligible MFA enrollment before accessing protected features.',
                  'Wajibkan pengguna menyelesaikan pendaftaran MFA yang memenuhi syarat sebelum mengakses fitur terlindungi.',
                )}
              </p>
            </div>
            <Switch
              id="force-mfa"
              aria-describedby="force-mfa-help"
              checked={viewValue.force_mfa}
              disabled={
                !canManage || authorityPending || action.busy || conflict
              }
              onCheckedChange={(checked) => {
                action.clear()
                setDraft(
                  updateAuthenticationDraft(draft, current, {
                    force_mfa: checked,
                  }),
                )
              }}
            />
          </div>
          <div className="rounded-lg border bg-muted/35 p-3 space-y-1">
            <h2 className="text-sm font-medium">
              {t(
                'Existing verification remains',
                'Verifikasi yang ada tetap berlaku',
              )}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t(
                'Turning off the global requirement does not remove target rules or enrolled required factors.',
                'Menonaktifkan kewajiban global tidak menghapus aturan target atau faktor wajib yang terdaftar.',
              )}
            </p>
          </div>
          <MfaRuleEditor
            rules={viewValue.rules}
            targets={current.targets}
            teams={current.teams_mode === 'team_workspace'}
            disabled={!canManage || authorityPending || action.busy || conflict}
            canManage={canManage}
            onChange={(rules) => {
              action.clear()
              setDraft(updateAuthenticationDraft(draft, current, { rules }))
            }}
          />
          {!canManage && (
            <p className="text-sm text-muted-foreground">
              {t(
                'You have view-only access.',
                'Anda hanya memiliki akses lihat.',
              )}
            </p>
          )}
          {conflict && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden="true" />
              <AlertTitle>
                {t('Policy changed', 'Kebijakan berubah')}
              </AlertTitle>
              <AlertDescription className="min-w-0 space-y-3 text-pretty">
                <span className="block">
                  {t(
                    'Reloading will discard your unsaved draft.',
                    'Muat ulang akan membuang draf yang belum tersimpan.',
                  )}
                </span>
                <Button
                  variant="outline"
                  className="h-auto min-h-11 max-w-full whitespace-normal"
                  onClick={() => void reload().then(discard)}
                >
                  {t('Reload current policy', 'Muat ulang kebijakan')}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!confirm && !conflict && <AuthError error={action.error} />}
        </CardContent>
      </Card>
      <SecurityPolicyFields
        value={viewValue}
        disabled={disabled}
        change={(patch) => {
          action.clear()
          setDraft((previous) =>
            updateAuthenticationDraft(previous, current, patch),
          )
        }}
      />
      {!valid && (
        <p role="status" className="text-sm text-destructive">
          {t(
            'Resolve the highlighted fields before saving.',
            'Perbaiki kolom yang ditandai sebelum menyimpan.',
          )}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
        <span className="text-xs text-muted-foreground">
          {dirty
            ? t('Unsaved policy change', 'Perubahan kebijakan belum disimpan')
            : t(
                'Changes are recorded in the audit trail.',
                'Perubahan dicatat dalam jejak audit.',
              )}
        </span>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!dirty || action.busy}
              onClick={discard}
            >
              {t('Discard', 'Buang')}
            </Button>
            <Button
              disabled={
                !dirty || authorityPending || conflict || action.busy || !valid
              }
              onClick={() => {
                action.clear()
                setConfirm(true)
              }}
            >
              {t('Save changes', 'Simpan perubahan')}
            </Button>
          </div>
        )}
      </div>

      {confirm && canManage && (
        <AccessProofDialog
          accountId={id}
          title={t(
            'Confirm authentication settings',
            'Konfirmasi pengaturan autentikasi',
          )}
          description={t(
            'Review and save the security policy.',
            'Tinjau dan simpan kebijakan keamanan.',
          )}
          summary={
            <p>
              {t(
                'Changes will apply to the application according to the configured policy. Existing verification methods are retained.',
                'Perubahan akan berlaku pada aplikasi sesuai kebijakan yang diatur. Metode verifikasi yang ada dipertahankan.',
              )}
            </p>
          }
          actionLabel={t('Verify and save', 'Verifikasi dan simpan')}
          authorityReady={dirty && valid && !disabled}
          onClose={() => setConfirm(false)}
          onCommit={save}
          onError={proofError}
        />
      )}
      <SettingsDiscardDialog
        open={blocker.status === 'blocked'}
        description={t(
          'Your authentication policy draft has not been saved.',
          'Draf kebijakan autentikasi Anda belum tersimpan.',
        )}
        onKeepEditing={() => {
          if (blocker.status === 'blocked') blocker.reset()
        }}
        onDiscard={() => {
          if (blocker.status !== 'blocked') return
          discard()
          blocker.proceed()
        }}
      />
    </>
  )
}
