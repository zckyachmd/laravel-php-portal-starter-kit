import { PolicyColumns } from '@/components/shared/policy-columns'
import { SettingsAuditNote } from '../components/settings-audit-note'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionLabels,
  pageActionState,
  pageActionDetail,
} from '@/components/shared/page-action-dock-state'
import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fingerprint, ShieldAlert } from 'lucide-react'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { RegistrationDefaultAccessCard } from '../components/registration-default-access-card'
import { SettingsDiscardDialog } from '../components/settings-discard-dialog'
import { SettingsLoadingSkeleton } from '@/components/shared/page-loading-skeleton'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAccountSecurity, useAccountPasskeys } from '@/features/account'
import {
  AuthError,
  WorkingButton,
  PasswordField,
  PasskeyErrorNotice,
  confirmPassword,
  verifyPasskey,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { blocksAuthenticationDraftNavigation } from '../authentication-route-state'
import { SettingsError } from '../components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import type { AccessRegistrationSettings } from '@/services/api/generated/accessRegistrationSettings'
import {
  getAccessRegistrationSettings,
  updateAccessRegistrationSettings,
  accessPolicyConflict,
  updateAccessDraft,
  accessFlagKeys,
} from '../api/access-registration-settings-client'

type Section = 'registration' | 'recovery'

export function AccessRegistrationPolicyPanel({
  section,
}: {
  section: Section
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const canView = session.capabilities.includes('settings.access.view')
  const canManage =
    canView && session.capabilities.includes('settings.access.manage')
  const id = session.user?.id ?? ''
  const key = ['settings', id, 'access-registration'] as const
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getAccessRegistrationSettings(signal),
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
  if (!query.data && query.isError)
    return (
      <SettingsError
        code={500}
        retry={() => void query.refetch()}
        error={query.error}
        updatedAt={query.errorUpdatedAt}
      />
    )
  return (
    <div className="min-w-0 space-y-5">
      {!query.data ? (
        <SettingsLoadingSkeleton
          label={t('Loading access settings', 'Memuat pengaturan akses')}
          variant={section}
          canManage={canManage}
        />
      ) : (
        <PolicyEditor
          section={section}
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
  section,
  current,
  canManage,
  authorityPending,
  refreshError,
  id,
  reload,
}: {
  section: Section
  current: AccessRegistrationSettings
  canManage: boolean
  authorityPending: boolean
  refreshError?: unknown
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const refresh = useSessionRefresh()
  const options = useAuthOptions()
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const security = useAccountSecurity(id)
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passwordEligible =
    security.data?.password_enabled === true && !security.isError
  const passkeyEligible =
    !passkeys.isError &&
    options.data?.passkeys_enabled === true &&
    !!passkeys.data?.passkeys.length &&
    devicePasskeysSupported
  const proofPending =
    security.isPending ||
    options.isPending ||
    (options.data?.passkeys_enabled === true && passkeys.isPending)
  const [draft, setDraft] = useState<AccessRegistrationSettings | null>(null)
  const [stale, setStale] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [password, setPassword] = useState('')
  const [proofMethod, setProofMethod] = useState<'password' | 'passkey'>(
    'password',
  )
  const action = useAuthAction()
  const conflict = stale || accessPolicyConflict(draft, current)
  const dirty = draft !== null
  const viewValue = draft ?? current
  const visibleFlags = accessFlagKeys.filter((flag) =>
    section === 'registration'
      ? flag === 'registration_enabled' || flag === 'invitation_enabled'
      : flag === 'forgot_password_enabled' || flag === 'reset_email_enabled',
  )
  const disablingInvitations =
    current.invitation_enabled && draft?.invitation_enabled === false
  const flags = {
    registration_enabled: {
      label: t('Public registration page', 'Halaman pendaftaran publik'),
      description: t(
        'Allow self-service account registration. Any configured default access still requires verified identity and security checks.',
        'Izinkan pendaftaran akun mandiri. Akses default yang dikonfigurasi tetap memerlukan identitas terverifikasi dan pemeriksaan keamanan.',
      ),
    },
    invitation_enabled: {
      label: t('User invitations', 'Undangan pengguna'),
      description: t(
        'Allow account and team invitations, including team join codes where supported. Disabling this policy invalidates pending invitations and join codes. Re-enabling does not restore them.',
        'Izinkan undangan akun dan tim, termasuk kode bergabung tim jika tersedia. Menonaktifkan kebijakan ini membatalkan undangan dan kode bergabung yang tertunda. Mengaktifkan kembali tidak memulihkannya.',
      ),
    },
    forgot_password_enabled: {
      label: t('Forgot password page', 'Halaman lupa kata sandi'),
      description: t(
        'Allow self-service recovery initiation while reset email is enabled.',
        'Izinkan permintaan pemulihan mandiri saat email reset diaktifkan.',
      ),
    },
    reset_email_enabled: {
      label: t('Reset password email', 'Email reset kata sandi'),
      description: t(
        'Allow recovery email issuance and token redemption. Changing this setting invalidates previously issued reset links and stale queued requests.',
        'Izinkan penerbitan email pemulihan dan penggunaan token. Mengubah pengaturan ini membatalkan tautan reset lama dan permintaan antrean kedaluwarsa.',
      ),
    },
  }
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
  function close() {
    if (action.busy) return
    setConfirm(false)
    setPassword('')
    action.clear()
  }
  function save(method: 'password' | 'passkey') {
    if (!draft || !canManage || authorityPending || conflict || action.busy)
      return
    const submitted = { ...draft }
    setProofMethod(method)
    void action.run(
      async () => {
        if (method === 'password') {
          if (!passwordEligible || !password) return
          await confirmPassword(password)
        } else {
          if (!passkeyEligible) return
          await verifyPasskey('confirm')
        }
        setPassword('')
        const saved = await updateAccessRegistrationSettings(submitted)
        setDraft(null)
        setStale(false)
        setConfirm(false)
        client.setQueryData(['settings', id, 'access-registration'], saved)
        notifyPortal({
          operationId: 'settings.access.save',
          title: t('Access policy saved', 'Kebijakan akses tersimpan'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        await refresh()
      },
      (error) => {
        setPassword('')
        if (error instanceof ApiHttpError && error.status === 409) {
          setStale(true)
          setConfirm(false)
        }
        if (
          error instanceof ApiHttpError &&
          (error.status === 401 || error.status === 403)
        ) {
          setConfirm(false)
          void refresh().catch(() => {})
        }
      },
    )
  }

  const dockState = pageActionState({
    dirty,
    busy: action.busy || confirm || authorityPending,
    conflict,
  })
  return (
    <PageActionLayout
      className="space-y-4 min-w-0"
      enabled={canManage}
      dirty={dirty}
      busy={action.busy || confirm || authorityPending}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('Access policy', 'Kebijakan akses')}
          state={dockState}
          detail={pageActionDetail(t, dockState)}
        />
      }
      right={
        <>
          <Button
            variant="outline"
            disabled={!dirty || action.busy}
            onClick={discard}
          >
            {t('Discard', 'Buang')}
          </Button>
          <Button
            disabled={!dirty || conflict || action.busy}
            onClick={() => {
              setPassword('')
              action.clear()
              setConfirm(true)
            }}
          >
            {t('Save changes', 'Simpan perubahan')}
          </Button>
        </>
      }
    >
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
      <PolicyColumns
        left={
          <Card className="gap-0 py-0">
            <CardHeader variant="section">
              <CardTitle>
                {section === 'registration'
                  ? t('Account registration', 'Pendaftaran akun')
                  : t('Password recovery', 'Pemulihan kata sandi')}
              </CardTitle>
              <CardDescription>
                {section === 'registration'
                  ? t(
                      'Control public registration and invitation-based account entry independently.',
                      'Atur pendaftaran publik dan masuk akun melalui undangan secara terpisah.',
                    )
                  : t(
                      'Control self-service recovery and reset email independently.',
                      'Atur pemulihan mandiri dan email reset secara terpisah.',
                    )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 py-4">
              {visibleFlags.map((flag) => (
                <div
                  key={flag}
                  className="flex items-start justify-between gap-4 border-b pb-4 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-1">
                    <label htmlFor={flag} className="font-semibold">
                      {flags[flag].label}
                    </label>
                    <p
                      id={flag + '-help'}
                      className="text-sm text-muted-foreground"
                    >
                      {flags[flag].description}
                    </p>
                  </div>
                  <Switch
                    id={flag}
                    aria-describedby={flag + '-help'}
                    checked={viewValue[flag]}
                    // Editing a local draft is safe during a background authority
                    // refresh. Submission remains disabled until that refresh succeeds.
                    disabled={!canManage || conflict || action.busy}
                    onCheckedChange={(checked) => {
                      action.clear()
                      setDraft((previous) =>
                        updateAccessDraft(previous, current, flag, checked),
                      )
                    }}
                  />
                </div>
              ))}
              {section === 'recovery' && !viewValue.reset_email_enabled && (
                <Alert className="border-warning/30 bg-warning-surface text-warning">
                  <ShieldAlert aria-hidden="true" />
                  <AlertTitle>
                    {t('Reset email is disabled', 'Email reset dinonaktifkan')}
                  </AlertTitle>
                  <AlertDescription className="text-warning">
                    {t(
                      'The forgot password page will be unavailable regardless of its own switch. Existing reset links cannot be used.',
                      'Halaman lupa kata sandi tidak tersedia terlepas dari saklarnya. Tautan reset yang ada tidak dapat digunakan.',
                    )}
                  </AlertDescription>
                </Alert>
              )}
              {section === 'registration' && disablingInvitations && (
                <Alert className="border-warning/30 bg-warning-surface text-warning">
                  <ShieldAlert aria-hidden="true" />
                  <AlertTitle>
                    {t(
                      'Pending invitations will be invalidated',
                      'Undangan tertunda akan dibatalkan',
                    )}
                  </AlertTitle>
                  <AlertDescription className="text-warning">
                    {t(
                      'Existing pending invitations and team join codes cannot be used again after you save, even if you re-enable the policy. Existing memberships and roles are unaffected.',
                      'Undangan tertunda dan kode bergabung tim yang ada tidak dapat digunakan lagi setelah disimpan, meskipun kebijakan diaktifkan kembali. Keanggotaan dan peran yang sudah ada tidak terpengaruh.',
                    )}
                  </AlertDescription>
                </Alert>
              )}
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
              {section === 'registration' && <SettingsAuditNote />}
            </CardContent>
          </Card>
        }
        right={
          section === 'registration' ? (
            <RegistrationDefaultAccessCard
              accountId={id}
              parentVersion={current.version}
              otherDraft={dirty}
            />
          ) : (
            <Card className="gap-0 py-0">
              <CardHeader variant="section">
                <CardTitle>
                  {t('Audit & authorization', 'Audit & otorisasi')}
                </CardTitle>
                <CardDescription>
                  {t(
                    'Governance and verification for recovery policy changes.',
                    'Tata kelola dan verifikasi perubahan kebijakan pemulihan.',
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y py-4 text-sm">
                <div className="space-y-1 pb-3">
                  <h3 className="font-medium">
                    {t('Audit trail logging', 'Pencatatan jejak audit')}
                  </h3>
                  <p className="text-muted-foreground">
                    {t(
                      'Saved changes are recorded in the audit trail.',
                      'Perubahan tersimpan dicatat dalam jejak audit.',
                    )}
                  </p>
                </div>
                <div className="space-y-1 py-3">
                  <h3 className="font-medium">
                    {t('Required authority', 'Kewenangan yang diperlukan')}
                  </h3>
                  <p className="text-muted-foreground">
                    {t(
                      'Access settings view permission is required to read; manage permission is required to save.',
                      'Izin lihat pengaturan akses diperlukan untuk membaca; izin kelola diperlukan untuk menyimpan.',
                    )}
                  </p>
                </div>
                <div className="space-y-1 pt-3">
                  <h3 className="font-medium">
                    {t('Strong proof confirmation', 'Konfirmasi identitas')}
                  </h3>
                  <p className="text-muted-foreground">
                    {t(
                      'Policy updates require review and identity verification before taking effect.',
                      'Pembaruan kebijakan memerlukan tinjauan dan verifikasi identitas sebelum berlaku.',
                    )}
                  </p>
                </div>
              </CardContent>
            </Card>
          )
        }
      />
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          showCloseButton={!action.busy}
          onEscapeKeyDown={(event) => {
            if (action.busy) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (action.busy) event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t('Confirm security change', 'Konfirmasi perubahan keamanan')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Verify your identity before updating account entry and recovery settings.',
                'Verifikasi identitas sebelum memperbarui pengaturan masuk dan pemulihan akun.',
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-lg border bg-muted p-3">
            {accessFlagKeys
              .filter((flag) => draft && draft[flag] !== current[flag])
              .map((flag) => (
                <div
                  key={flag}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span>{flags[flag].label}</span>
                  <strong>
                    {current[flag]
                      ? t('On → Off', 'Aktif → Nonaktif')
                      : t('Off → On', 'Nonaktif → Aktif')}
                  </strong>
                </div>
              ))}
          </div>
          {disablingInvitations && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden="true" />
              <AlertDescription>
                {t(
                  'Saving permanently invalidates all pending invitations and team join codes. Re-enabling will not revive them.',
                  'Menyimpan akan membatalkan secara permanen semua undangan tertunda dan kode bergabung tim. Mengaktifkan kembali tidak akan memulihkannya.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {conflict && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden="true" />
              <AlertDescription>
                {t(
                  'The policy changed. Cancel and reload the latest policy before saving.',
                  'Kebijakan berubah. Batal dan muat ulang kebijakan terbaru sebelum menyimpan.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {authorityPending && !conflict && (
            <p role="status" className="text-sm text-muted-foreground">
              {t(
                'Checking the latest policy. Verification and saving will be available when the check succeeds.',
                'Memeriksa kebijakan terbaru. Verifikasi dan penyimpanan tersedia setelah pemeriksaan berhasil.',
              )}
            </p>
          )}
          {passwordEligible && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                save('password')
              }}
            >
              <PasswordField
                id="policy-password"
                value={password}
                onChange={setPassword}
                label={t('Confirm password', 'Konfirmasi kata sandi')}
                disabled={action.busy}
              />
              <WorkingButton
                className="w-full"
                type="submit"
                disabled={!password || authorityPending || conflict}
                busy={action.busy}
              >
                {t('Verify and save', 'Verifikasi dan simpan')}
              </WorkingButton>
            </form>
          )}
          {passkeyEligible && (
            <WorkingButton
              busy={action.busy}
              variant="outline"
              className="w-full"
              disabled={authorityPending || conflict}
              onClick={() => save('passkey')}
            >
              <Fingerprint aria-hidden="true" />
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          {!passwordEligible && !passkeyEligible && (
            <p role="status" className="text-sm text-muted-foreground">
              {proofPending
                ? t(
                    'Checking available confirmation methods.',
                    'Memeriksa metode konfirmasi yang tersedia.',
                  )
                : t(
                    'A supported confirmation method is not available on this session.',
                    'Metode konfirmasi yang didukung tidak tersedia pada sesi ini.',
                  )}
            </p>
          )}
          {proofMethod === 'passkey' ? (
            <PasskeyErrorNotice error={action.error} />
          ) : (
            <AuthError error={action.error} />
          )}
          <DialogFooter>
            <Button variant="outline" disabled={action.busy} onClick={close}>
              {t('Cancel', 'Batal')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SettingsDiscardDialog
        open={blocker.status === 'blocked'}
        description={t(
          'Your access policy draft has not been saved.',
          'Draf kebijakan akses Anda belum tersimpan.',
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
    </PageActionLayout>
  )
}
