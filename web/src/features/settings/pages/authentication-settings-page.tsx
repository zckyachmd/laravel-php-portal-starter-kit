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
import { blocksAccountDraftNavigation } from '@/features/account/components/account-draft-navigation'
import { SettingsError } from '../components/settings-error'
import { ApiHttpError } from '@/services/api/client'
import type { AuthenticationSettings } from '@/services/api/generated/authenticationSettings'
import {
  getAuthenticationSettings,
  updateAuthenticationSettings,
  policyConflict,
  updateAuthenticationDraft,
  ruleKey,
} from '../api/authentication-settings-client'
import { MfaRuleEditor } from '../components/mfa-rule-editor'

export function AuthenticationSettingsPage() {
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
    (query.error instanceof ApiHttpError && query.error.status === 403)
  )
    return <SettingsError code={403} />
  if (query.error instanceof ApiHttpError && query.error.status === 500)
    return <SettingsError code={500} retry={() => void query.refetch()} />
  return (
    <div className="min-w-0 space-y-5">
      <header className="space-y-2 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('Authentication', 'Autentikasi')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Manage application-wide sign-in and multi-factor enrollment policy.',
            'Kelola kebijakan masuk dan pendaftaran autentikasi multifaktor aplikasi.',
          )}
        </p>
      </header>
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
  id,
  reload,
}: {
  current: AuthenticationSettings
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
  const [draft, setDraft] = useState<AuthenticationSettings | null>(null)
  const [stale, setStale] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [password, setPassword] = useState('')
  const [proofMethod, setProofMethod] = useState<'password' | 'passkey'>(
    'password',
  )
  const action = useAuthAction()
  const conflict = stale || policyConflict(draft, current)
  const dirty = draft !== null
  const viewValue = draft ?? current
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) =>
      blocksAccountDraftNavigation(dirty, from.fullPath, next.fullPath),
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
    const submitted = {
      force_mfa: draft.force_mfa,
      version: draft.version,
      rules: draft.rules,
    }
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
                {t('Multi-factor authentication', 'Autentikasi multifaktor')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Require additional verification before an account can access protected features.',
                  'Wajibkan verifikasi tambahan sebelum akun dapat mengakses fitur terlindungi.',
                )}
              </CardDescription>
            </div>
            <Badge variant="secondary">
              {t('Default: Off', 'Default: Nonaktif')}
            </Badge>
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
              disabled={!canManage || action.busy || conflict}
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
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border bg-muted/35 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-medium">
                  {t(
                    'Global enrollment requirement',
                    'Kewajiban pendaftaran global',
                  )}
                </h2>
                <Badge variant="outline">
                  {current.force_mfa
                    ? t('Required', 'Wajib')
                    : t('Not required', 'Tidak wajib')}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {t(
                  'When required, users without an eligible factor enter a restricted setup session.',
                  'Saat wajib, pengguna tanpa faktor yang memenuhi syarat masuk ke sesi pengaturan terbatas.',
                )}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/35 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-medium">
                  {t(
                    'Existing verification methods',
                    'Metode verifikasi yang ada',
                  )}
                </h2>
                <Badge variant="outline">
                  {t('Unchanged', 'Tidak berubah')}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Turning the global requirement off does not remove matching target rules or enrolled factors. Existing sign-in verification still applies.',
                  'Menonaktifkan kewajiban global tidak menghapus aturan target yang cocok atau faktor terdaftar. Verifikasi masuk tetap berlaku.',
                )}
              </p>
            </div>
          </div>
          <MfaRuleEditor
            rules={viewValue.rules}
            targets={current.targets}
            teams={current.teams_mode === 'team_workspace'}
            disabled={!canManage || action.busy || conflict}
            canManage={canManage}
            onChange={(rules) => {
              action.clear()
              setDraft(updateAuthenticationDraft(draft, current, { rules }))
            }}
          />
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
              <AlertDescription>
                {t(
                  'Your draft was not saved. Reload the current policy before editing again.',
                  'Draf Anda tidak tersimpan. Muat ulang kebijakan saat ini sebelum mengedit kembali.',
                )}
              </AlertDescription>
              <Button
                variant="outline"
                onClick={() => void reload().then(discard)}
              >
                {t('Reload current policy', 'Muat ulang kebijakan')}
              </Button>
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
                'Verify your identity before updating the MFA policy.',
                'Verifikasi identitas sebelum memperbarui kebijakan MFA.',
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-between gap-2 rounded-lg border bg-muted p-3">
            <span>{t('Global MFA requirement', 'Kewajiban MFA global')}</span>
            <strong>
              {current.force_mfa === viewValue.force_mfa
                ? t('Unchanged', 'Tidak berubah')
                : current.force_mfa
                  ? t('On → Off', 'Aktif → Nonaktif')
                  : t('Off → On', 'Nonaktif → Aktif')}
            </strong>
          </div>
          <div className="space-y-1 rounded-lg border bg-muted p-3 text-sm">
            <p>
              {t('Target rules added', 'Aturan target ditambahkan')}:{' '}
              {
                viewValue.rules.filter(
                  (rule) =>
                    !current.rules.some(
                      (old) => ruleKey(old) === ruleKey(rule),
                    ),
                ).length
              }
            </p>
            <p>
              {t('Target rules removed', 'Aturan target dihapus')}:{' '}
              {
                current.rules.filter(
                  (rule) =>
                    !viewValue.rules.some(
                      (next) => ruleKey(next) === ruleKey(rule),
                    ),
                ).length
              }
            </p>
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
                'Your authentication policy draft has not been saved.',
                'Draf kebijakan autentikasi Anda belum tersimpan.',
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
              onClick={() => blocker.status === 'blocked' && blocker.proceed()}
            >
              {t('Discard changes', 'Buang perubahan')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
