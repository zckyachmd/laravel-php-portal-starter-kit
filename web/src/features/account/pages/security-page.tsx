import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { AccountFactorProof } from '../components/account-factor-proof'
import {
  resolveAccountProofMethod,
  isAccountPasswordProofError,
  type AccountProofMethod,
} from '../components/account-factor-proof-state'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  Monitor,
  Smartphone,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
} from 'lucide-react'
import {
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  confirmPassword,
  useAuthOptions,
  verifyPasskey,
  PasskeyErrorNotice,
} from '@/features/auth'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AccountMethodRow } from '../components/account-method-row'
import { PasswordSettings } from '../components/password-settings'
import { TotpSettings } from '../components/totp-settings'
import { clearRecoveryViewIntent } from '../components/recovery-view-intent'
import { PasskeySettings } from '../components/passkey-settings'
import { AccountLayout, AccountPending } from '../components/account-layout'
import {
  useAccountPreferences,
  useAccountSecurity,
  useAccountSessions,
  useAccountPasskeys,
} from '../api/account-queries'
import { revokeOtherSessions } from '../api/account-client'
import type { AccountSession } from '@/services/api/generated/accountSession'

export function SecurityPage() {
  const navigate = useNavigate()
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const security = useAccountSecurity(id)
  const devices = useAccountSessions(id)
  const preferences = useAccountPreferences(id)
  const options = useAuthOptions()
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passkeyEligible =
    !options.isError &&
    options.data?.passkeys_enabled === true &&
    !passkeys.isError &&
    !!passkeys.data?.passkeys.length &&
    devicePasskeysSupported
  const allAction = useAuthAction()
  const [allOpen, setAllOpen] = useState(false)
  const allTrigger = useRef<HTMLButtonElement>(null)
  const allCompleted = useRef(false)
  const sessionTitle = useRef<HTMLDivElement>(null)
  const [allPassword, setAllPassword] = useState('')
  const [preferredProof, setPreferredProof] =
    useState<AccountProofMethod>('password')
  const passwordAvailable = security.data?.password_enabled === true
  const proofMethod = resolveAccountProofMethod(
    preferredProof,
    passwordAvailable,
    passkeyEligible,
  )
  const invalidProof =
    proofMethod === 'password' && isAccountPasswordProofError(allAction.error)
  const closeAll = () => {
    if (allAction.busy) return
    setAllOpen(false)
    setAllPassword('')
    setPreferredProof('password')
    allAction.clear()
  }
  function signOutOthers(method: 'password' | 'passkey') {
    if (!allOpen || (method === 'password' && !allPassword)) return
    void allAction.run(async () => {
      if (method === 'passkey') await verifyPasskey('confirm')
      else await confirmPassword(allPassword)
      await revokeOtherSessions()
      allCompleted.current = true
      setAllOpen(false)
      setAllPassword('')
      setPreferredProof('password')
      await devices.refetch()
      notifyPortal({
        operationId: 'account.sessions.revoke-others',
        title: t('Other devices signed out', 'Perangkat lain telah keluar'),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    })
  }
  const date = (value: string) =>
    new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: preferences.data?.timezone ?? 'Asia/Jakarta',
    }).format(new Date(value))
  const enrolledPasskey = !passkeys.isError && !!passkeys.data?.passkeys.length
  const protectionConfigured =
    security.data?.totp_enabled === true ||
    security.data?.passkey_factor_required === true ||
    (session.mfa_required && enrolledPasskey)
  const alternativePasskey = enrolledPasskey && !protectionConfigured
  const protectionKnown =
    protectionConfigured ||
    enrolledPasskey ||
    (!options.isError &&
      !!options.data &&
      (!options.data.passkeys_enabled ||
        (!passkeys.isError && !!passkeys.data)))
  const recoveryPending = security.data?.totp_recovery_pending === true
  useEffect(() => {
    if (
      security.isError ||
      (security.data &&
        (!security.data.totp_enabled ||
          security.data.totp_recovery_pending ||
          !security.data.password_enabled ||
          !security.data.recovery_codes_remaining))
    )
      clearRecoveryViewIntent()
  }, [security.data, security.isError])
  const activeSessions = devices.data?.sessions ?? []
  const currentSession = activeSessions.find((row) => row.current)
  const otherSessions = activeSessions.filter((row) => !row.current)

  return (
    <AccountLayout
      title={t('Security', 'Keamanan')}
      description={t(
        'Manage how you sign in and which devices have access.',
        'Kelola cara Anda masuk dan perangkat yang memiliki akses.',
      )}
    >
      {!security.isError &&
        !options.isError &&
        !protectionKnown &&
        (security.isPending ||
          options.isPending ||
          (options.data?.passkeys_enabled === true && passkeys.isPending)) && (
          <AccountPending variant="security-status" />
        )}
      {security.data && !security.isError && protectionKnown && (
        <Alert
          role="status"
          className={
            recoveryPending
              ? 'rounded-xl bg-warning-surface border-warning/20 text-warning p-4'
              : protectionConfigured
                ? 'rounded-xl bg-success-surface border-success/20 text-success p-4'
                : 'rounded-xl bg-accent/50 text-accent-foreground p-4'
          }
        >
          {protectionConfigured && !recoveryPending ? (
            <ShieldCheck aria-hidden="true" className="size-5" />
          ) : (
            <ShieldAlert aria-hidden="true" className="size-5" />
          )}
          <AlertTitle>
            {recoveryPending
              ? t(
                  'Finish authenticator setup',
                  'Selesaikan pengaturan autentikator',
                )
              : protectionConfigured
                ? t(
                    'Additional sign-in protection configured',
                    'Perlindungan masuk tambahan terpasang',
                  )
                : alternativePasskey
                  ? t(
                      'Passkey sign-in configured',
                      'Masuk dengan passkey sudah diatur',
                    )
                  : t(
                      'Add a verification method',
                      'Tambahkan metode verifikasi',
                    )}
          </AlertTitle>
          <AlertDescription
            className={
              recoveryPending
                ? 'text-warning'
                : protectionConfigured
                  ? 'text-success'
                  : 'text-accent-foreground'
            }
          >
            {recoveryPending
              ? t(
                  'Securely save the generated recovery codes to finish enrollment.',
                  'Simpan kode pemulihan yang dibuat secara aman untuk menyelesaikan pendaftaran.',
                )
              : session.mfa_required
                ? t(
                    'MFA is required by your portal policy. The last eligible factor is protected.',
                    'MFA diwajibkan oleh kebijakan portal. Faktor terakhir yang memenuhi syarat dilindungi.',
                  )
                : protectionConfigured
                  ? t(
                      'Review your enrolled methods and keep recovery options safe.',
                      'Tinjau metode terdaftar dan simpan opsi pemulihan dengan aman.',
                    )
                  : alternativePasskey
                    ? security.data.password_enabled
                      ? t(
                          'You can sign in with your password or a registered passkey. An authenticator can add a second verification step.',
                          'Anda dapat masuk dengan kata sandi atau passkey terdaftar. Autentikator dapat menambah langkah verifikasi.',
                        )
                      : t(
                          'Use your registered passkey to sign in.',
                          'Gunakan passkey terdaftar untuk masuk.',
                        )
                    : t(
                        'An authenticator adds a second verification step to password sign-in. MFA is optional for this portal.',
                        'Autentikator menambah langkah verifikasi ketika masuk dengan kata sandi. MFA bersifat opsional di portal ini.',
                      )}
          </AlertDescription>
        </Alert>
      )}
      <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,1fr)] items-start gap-4 sm:gap-5">
        <div className="space-y-4 min-w-0">
          {!security.data || security.isError ? (
            <AccountPending
              variant="security-methods"
              error={security.error}
              retry={() => void security.refetch()}
            />
          ) : (
            <>
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('Sign-in methods', 'Metode masuk')}
                  </CardTitle>
                  <CardDescription>
                    {t(
                      'Manage your password and additional verification.',
                      'Kelola kata sandi dan verifikasi tambahan.',
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="divide-y border-t pt-4">
                  <AccountMethodRow
                    icon={KeyRound}
                    title={t('Password', 'Kata sandi')}
                    description={
                      security.data.password_enabled
                        ? t(
                            'Change your password. Other device sessions will be signed out.',
                            'Ubah kata sandi. Sesi perangkat lain akan dikeluarkan.',
                          )
                        : t(
                            'Password sign-in is unavailable for this account.',
                            'Masuk dengan kata sandi tidak tersedia untuk akun ini.',
                          )
                    }
                    status={
                      <Badge
                        variant="outline"
                        className={
                          security.data.password_enabled
                            ? 'bg-success-surface text-success'
                            : undefined
                        }
                      >
                        {security.data.password_enabled
                          ? t('Enabled', 'Aktif')
                          : t('Unavailable', 'Tidak tersedia')}
                      </Badge>
                    }
                    action={
                      security.data.password_enabled ? (
                        <PasswordSettings />
                      ) : undefined
                    }
                  />
                  <TotpSettings
                    key={id}
                    enabled={security.data.totp_enabled}
                    pending={security.data.totp_recovery_pending}
                    passwordEnabled={security.data.password_enabled}
                    passkeyEnabled={passkeyEligible}
                    canDisable={security.data.can_disable_totp}
                    recoveryCodesRemaining={
                      security.data.recovery_codes_remaining
                    }
                    recoveryCodesTotal={security.data.recovery_codes_total}
                    disableRequiresPasskeyConfirmation={
                      security.data.totp_disable_requires_passkey_confirmation
                    }
                    onChanged={() => security.refetch()}
                    onSetup={() =>
                      void navigate({ to: '/account/security/totp' })
                    }
                  />
                </CardContent>
              </Card>
              {options.data?.passkeys_enabled === true && !options.isError && (
                <PasskeySettings
                  id={id}
                  timezone={preferences.data?.timezone ?? 'Asia/Jakarta'}
                  passwordEnabled={security.data.password_enabled}
                  passkeyFactorRequired={security.data.passkey_factor_required}
                  canConvertPasskeyPurpose={
                    security.data.can_convert_passkey_purpose
                  }
                  onPurposeChanged={() => security.refetch()}
                />
              )}
            </>
          )}
        </div>
        <div id="device-sessions" className="min-w-0 scroll-mt-4">
          {!devices.data || devices.isError ? (
            <AccountPending
              variant="security-sessions"
              error={devices.error}
              retry={() => void devices.refetch()}
            />
          ) : (
            <Card className="min-w-0">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <CardTitle
                      className="text-base"
                      id="active-sessions-title"
                      tabIndex={-1}
                      ref={sessionTitle}
                    >
                      {t('Active sessions', 'Sesi aktif')}
                    </CardTitle>
                    <Badge variant="secondary" className="shrink-0">
                      {activeSessions.length}
                    </Badge>
                  </div>
                </div>
                <CardDescription>
                  {t(
                    'Devices currently signed in to your account.',
                    'Perangkat yang saat ini masuk ke akun Anda.',
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 border-t pt-4">
                {currentSession && (
                  <div className="rounded-lg border bg-muted/40 p-3">
                    <SessionDeviceRow row={currentSession} date={date} t={t} />
                  </div>
                )}
                {otherSessions.length > 0 ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        id="other-device-sessions-title"
                        className="text-sm font-semibold"
                      >
                        {t('Other devices', 'Perangkat lain')}
                      </h3>
                    </div>
                    <div
                      role="region"
                      aria-labelledby="other-device-sessions-title"
                      tabIndex={otherSessions.length > 1 ? 0 : undefined}
                      className="account-session-scroll overflow-y-auto rounded-lg border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [scrollbar-gutter:stable]"
                    >
                      <ul className="divide-y">
                        {otherSessions.map((row) => (
                          <li key={row.id} className="py-3 min-w-0">
                            <SessionDeviceRow row={row} date={date} t={t} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <Button
                      variant="outline"
                      ref={allTrigger}
                      className="min-h-11 w-full whitespace-normal text-destructive hover:text-destructive"
                      disabled={security.isError || !security.data}
                      onClick={() => {
                        allCompleted.current = false
                        setAllPassword('')
                        allAction.clear()
                        setAllOpen(true)
                      }}
                    >
                      {t(
                        'Sign out other devices',
                        'Keluar dari perangkat lain',
                      )}
                    </Button>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <ShieldCheck
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    {t(
                      'No other active device sessions.',
                      'Tidak ada sesi perangkat lain yang aktif.',
                    )}
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <AlertDialog
        open={allOpen}
        onOpenChange={(open) => {
          if (!open) closeAll()
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            const target = allCompleted.current
              ? sessionTitle.current
              : (allTrigger.current ?? sessionTitle.current)
            if (target?.isConnected) {
              event.preventDefault()
              target.focus({ preventScroll: true })
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Sign out other devices?', 'Keluar dari perangkat lain?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'This device will remain signed in.',
                'Perangkat ini akan tetap masuk.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm font-medium text-destructive">
            {otherSessions.length}{' '}
            {otherSessions.length === 1
              ? t('other session will end.', 'sesi lain akan berakhir.')
              : t('other sessions will end.', 'sesi lain akan berakhir.')}
          </p>
          <PasskeyErrorNotice error={invalidProof ? null : allAction.error} />
          <AccountFactorProof
            passwordAvailable={passwordAvailable}
            passkeyAvailable={passkeyEligible}
            method={proofMethod}
            onMethodChange={(method) => {
              setPreferredProof(method)
              setAllPassword('')
              allAction.clear()
            }}
            password={allPassword}
            onPasswordChange={(value) => {
              setAllPassword(value)
              allAction.clear()
            }}
            passwordId="all-devices-proof"
            passwordError={
              invalidProof
                ? t(
                    'Current password is incorrect.',
                    'Kata sandi saat ini salah.',
                  )
                : undefined
            }
            busy={allAction.busy}
          />
          <AlertDialogFooter className="account-action-row">
            <AlertDialogCancel className="min-h-11" disabled={allAction.busy}>
              {t('Cancel', 'Batal')}
            </AlertDialogCancel>
            {proofMethod && (
              <WorkingButton
                variant="destructive"
                className="min-h-11 whitespace-normal"
                busy={allAction.busy}
                disabled={proofMethod === 'password' && !allPassword}
                onClick={() => signOutOthers(proofMethod)}
              >
                {t(
                  'Verify and sign out others',
                  'Verifikasi dan keluar dari perangkat lain',
                )}
              </WorkingButton>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AccountLayout>
  )
}

function SessionDeviceRow({
  row,
  date,
  t,
}: {
  row: AccountSession
  date: (value: string) => string
  t: (en: string, id: string) => string
}) {
  const Icon = /iPhone|iPad|Android/.test(row.device) ? Smartphone : Monitor
  return (
    <div className="min-w-0 flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="account-session-content min-w-0 flex-1">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm [overflow-wrap:anywhere]">
              {row.device}
            </strong>
            {row.current && (
              <Badge
                variant="secondary"
                className="bg-success-surface text-success"
              >
                {t('This device', 'Perangkat ini')}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('Last active', 'Aktif terakhir')}:{' '}
            <time className="text-foreground" dateTime={row.last_active_at}>
              {date(row.last_active_at)}
            </time>
          </p>
          {row.ip_address && (
            <p className="text-xs text-muted-foreground break-all">
              IP · {row.ip_address}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
