import { useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Fingerprint, ShieldCheck, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAccountSecurity, useAccountPasskeys } from '@/features/account'
import {
  AuthError,
  WorkingButton,
  PasswordField,
  PasskeyErrorNotice,
  browserPasskeysAvailable,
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
    (query.error instanceof ApiHttpError && query.error.status === 403)
  )
    return <SettingsError code={403} />
  if (query.error instanceof ApiHttpError && query.error.status === 500)
    return <SettingsError code={500} retry={() => void query.refetch()} />
  return (
    <div className="min-w-0 space-y-5">
      {query.isError ? (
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
            aria-label={t('Loading access settings', 'Memuat pengaturan akses')}
            className="space-y-4"
          >
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-28 w-full" />
          </CardContent>
        </Card>
      ) : (
        <PolicyEditor
          section={section}
          current={query.data}
          canManage={canManage}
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
  id,
  reload,
}: {
  section: Section
  current: AccessRegistrationSettings
  canManage: boolean
  id: string
  reload: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const refresh = useSessionRefresh()
  const options = useAuthOptions()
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
    browserPasskeysAvailable()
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
      ? flag === 'registration_enabled'
      : flag !== 'registration_enabled',
  )
  const flags = {
    registration_enabled: {
      label: t('Public registration page', 'Halaman pendaftaran publik'),
      description: t(
        'Allow self-service account registration. No role or team is assigned automatically.',
        'Izinkan pendaftaran akun mandiri. Tidak ada peran atau tim yang diberikan otomatis.',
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
    if (!draft || !canManage || conflict || action.busy) return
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

  return (
    <>
      <Card className="gap-0 settings-panel">
        <CardHeader className="border-b bg-muted/30 pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <CardTitle>
                {section === 'registration'
                  ? t('Account registration', 'Pendaftaran akun')
                  : t('Password recovery', 'Pemulihan kata sandi')}
              </CardTitle>
              <CardDescription>
                {section === 'registration'
                  ? t(
                      'Control how users create accounts.',
                      'Atur cara pengguna membuat akun.',
                    )
                  : t(
                      'Control self-service recovery and reset email independently.',
                      'Atur pemulihan mandiri dan email reset secara terpisah.',
                    )}
              </CardDescription>
            </div>
            <Badge variant="secondary">
              {t('Default: On', 'Default: Aktif')}
            </Badge>
          </div>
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
                disabled={!canManage || conflict || action.busy}
                onCheckedChange={(checked) => {
                  action.clear()
                  setDraft(updateAccessDraft(draft, current, flag, checked))
                }}
              />
            </div>
          ))}
          {section === 'recovery' && !viewValue.reset_email_enabled && (
            <Alert>
              <ShieldAlert aria-hidden="true" />
              <AlertTitle>
                {t('Reset email is disabled', 'Email reset dinonaktifkan')}
              </AlertTitle>
              <AlertDescription>
                {t(
                  'The forgot password page will be unavailable regardless of its own switch. Existing reset links cannot be used.',
                  'Halaman lupa kata sandi tidak tersedia terlepas dari saklarnya. Tautan reset yang ada tidak dapat digunakan.',
                )}
              </AlertDescription>
            </Alert>
          )}
          {section === 'registration' && (
            <div className="rounded-lg border p-3 bg-muted/30">
              <p className="font-medium">
                {t('User invitations', 'Undangan pengguna')}
              </p>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Invitation management and default access assignment are not available yet. No access is granted by these account entry settings.',
                  'Pengelolaan undangan dan penetapan akses default belum tersedia. Tidak ada pemberian akses melalui pengaturan masuk akun ini.',
                )}
              </p>
            </div>
          )}
          <Alert className="bg-accent/35 border-accent p-3">
            <ShieldCheck aria-hidden="true" />
            <AlertTitle>
              {t('Protected security change', 'Perubahan keamanan terlindungi')}
            </AlertTitle>
            <AlertDescription>
              {t(
                'Only authorized administrators may change policy after fresh identity verification.',
                'Hanya administrator yang berizin dapat mengubah kebijakan setelah verifikasi identitas ulang.',
              )}
            </AlertDescription>
          </Alert>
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
                    'Your draft was not saved. Reload the current policy before editing again.',
                    'Draf Anda tidak tersimpan. Muat ulang kebijakan saat ini sebelum mengedit kembali.',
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
        <CardFooter className="flex flex-wrap justify-between gap-3">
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
                disabled={!dirty || conflict || action.busy}
                onClick={() => {
                  setPassword('')
                  action.clear()
                  setConfirm(true)
                }}
              >
                {t('Save changes', 'Simpan perubahan')}
              </Button>
            </div>
          )}
        </CardFooter>
      </Card>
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
                disabled={!password || conflict}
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
              onClick={() => save('passkey')}
            >
              <Fingerprint aria-hidden="true" />
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          {!passwordEligible && !passkeyEligible && (
            <p className="text-sm text-muted-foreground">
              {t(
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
      <AlertDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') blocker.reset()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(
                'Discard unsaved changes?',
                'Buang perubahan yang belum disimpan?',
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Your access policy draft has not been saved.',
                'Draf kebijakan akses Anda belum tersimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => blocker.status === 'blocked' && blocker.reset()}
            >
              {t('Keep editing', 'Lanjutkan edit')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (blocker.status !== 'blocked') return
                discard()
                blocker.proceed()
              }}
            >
              {t('Discard changes', 'Buang perubahan')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
