import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  Monitor,
  Smartphone,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Fingerprint,
  LogOut,
} from 'lucide-react'
import {
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
  PasswordField,
  confirmPassword,
  useAuthOptions,
  verifyPasskey,
  browserPasskeysAvailable,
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
import { ApiHttpError } from '@/services/api/client'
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
import { revokeSession, revokeAllSessions } from '../api/account-client'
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
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passkeyEligible =
    !passkeys.isError &&
    !!passkeys.data?.passkeys.length &&
    browserPasskeysAvailable()
  const [selected, setSelected] = useState<AccountSession | null>(null)
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState(false)
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const allAction = useAuthAction()
  const [allOpen, setAllOpen] = useState(false)
  const [allPassword, setAllPassword] = useState('')
  const closeAll = () => {
    if (allAction.busy) return
    setAllOpen(false)
    setAllPassword('')
    allAction.clear()
  }
  function signOutAll(method: 'password' | 'passkey') {
    if (!allOpen || (method === 'password' && !allPassword)) return
    void allAction.run(async () => {
      if (method === 'passkey') await verifyPasskey('confirm')
      else await confirmPassword(allPassword)
      await revokeAllSessions()
      setAllOpen(false)
      setAllPassword('')
      await refresh()
    })
  }
  const date = (value: string) =>
    new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: preferences.data?.timezone ?? 'Asia/Jakarta',
    }).format(new Date(value))
  function close() {
    if (action.busy) return
    setSelected(null)
    setPassword('')
    setProof(false)
    action.clear()
  }
  function submit(method?: 'passkey' | 'password') {
    if (!selected || selected.current) return
    const target = selected.id
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (proof) await confirmPassword(password)
        await revokeSession(target)
        notifyPortal({
          operationId: 'account.session.revoke',
          title: t('Session ended', 'Sesi berakhir'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        setSelected(null)
        setPassword('')
        setProof(false)
        await devices.refetch()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setProof(true)
          setPassword('')
        }
      },
    )
  }
  const protectionConfigured =
    security.data?.totp_enabled === true ||
    (!passkeys.isError && !!passkeys.data?.passkeys.length)
  const protectionKnown =
    protectionConfigured ||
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
                : t('Add a verification method', 'Tambahkan metode verifikasi')}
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
                  {options.data?.passkeys_enabled === false &&
                    !options.isError && (
                      <AccountMethodRow
                        icon={Fingerprint}
                        title={t('Passkeys', 'Passkey')}
                        description={t(
                          'This sign-in method is not enabled for this portal.',
                          'Metode masuk ini tidak diaktifkan pada portal ini.',
                        )}
                        status={
                          <Badge variant="outline">
                            {t('Unavailable', 'Tidak tersedia')}
                          </Badge>
                        }
                      />
                    )}
                </CardContent>
              </Card>
              {options.data?.passkeys_enabled === true && !options.isError && (
                <PasskeySettings
                  id={id}
                  timezone={preferences.data?.timezone ?? 'Asia/Jakarta'}
                  passwordEnabled={security.data.password_enabled}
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
                    <CardTitle className="text-base" id="active-sessions-title">
                      {t('Active sessions', 'Sesi aktif')}
                    </CardTitle>
                    <Badge variant="secondary" className="shrink-0">
                      {activeSessions.length}
                    </Badge>
                  </div>
                  <Button
                    variant="outline"
                    className="min-h-11 w-full whitespace-normal text-destructive hover:text-destructive sm:w-auto"
                    disabled={security.isError || !security.data}
                    onClick={() => {
                      setAllPassword('')
                      allAction.clear()
                      setAllOpen(true)
                    }}
                  >
                    {t('Sign out all devices', 'Keluar dari semua perangkat')}
                  </Button>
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
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {otherSessions.length}
                      </span>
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
                            <SessionDeviceRow
                              row={row}
                              date={date}
                              t={t}
                              onEnd={() => {
                                setSelected(row)
                                setPassword('')
                                setProof(false)
                                action.clear()
                              }}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'End an unrecognized device or sign out all devices if necessary.',
                        'Akhiri sesi perangkat yang tidak dikenal atau keluar dari semua perangkat jika diperlukan.',
                      )}
                    </p>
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
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Sign out all devices?', 'Keluar dari semua perangkat?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Including the device you are using now.',
                'Termasuk perangkat yang sedang Anda gunakan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Alert className="border-destructive/20 bg-destructive/5 text-destructive">
            <LogOut className="size-4" aria-hidden="true" />
            <AlertTitle>
              {activeSessions.length} {t('active sessions', 'sesi aktif')}
            </AlertTitle>
            <AlertDescription className="text-foreground">
              {t(
                'All current sessions will end. Sign in again on every device, including this one.',
                'Semua sesi saat ini akan berakhir. Masuk kembali di setiap perangkat, termasuk perangkat ini.',
              )}
            </AlertDescription>
          </Alert>
          <PasskeyErrorNotice error={allAction.error} />
          {security.data?.password_enabled && (
            <PasswordField
              id="all-devices-proof"
              label={t('Current password', 'Kata sandi saat ini')}
              value={allPassword}
              onChange={setAllPassword}
              disabled={allAction.busy}
            />
          )}
          {passkeyEligible && (
            <WorkingButton
              variant="outline"
              className="account-action-control w-full min-h-11 whitespace-normal"
              busy={allAction.busy}
              onClick={() => signOutAll('passkey')}
            >
              {t(
                'Verify with passkey and sign out',
                'Verifikasi dengan passkey lalu keluar',
              )}
            </WorkingButton>
          )}
          {!security.data?.password_enabled && !passkeyEligible && (
            <p className="text-sm text-muted-foreground">
              {t(
                'No supported confirmation method is available on this device.',
                'Tidak ada metode konfirmasi yang didukung pada perangkat ini.',
              )}
            </p>
          )}
          <AlertDialogFooter className="account-action-row">
            <AlertDialogCancel disabled={allAction.busy}>
              {t('Cancel', 'Batal')}
            </AlertDialogCancel>
            {security.data?.password_enabled && (
              <WorkingButton
                variant="destructive"
                className="min-h-11 whitespace-normal"
                busy={allAction.busy}
                disabled={!allPassword}
                onClick={() => signOutAll('password')}
              >
                {t(
                  'Verify and sign out all',
                  'Verifikasi dan keluar dari semua',
                )}
              </WorkingButton>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Sign out this device?', 'Keluarkan perangkat ini?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Only the selected session will end. Your current session stays active.',
                'Hanya sesi yang dipilih akan berakhir. Sesi Anda saat ini tetap aktif.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {selected && (
            <p className="text-sm font-medium break-all">{selected.device}</p>
          )}
          <PasskeyErrorNotice error={action.error} />
          {proof && security.data?.password_enabled && (
            <PasswordField
              id="device-proof"
              label={t('Confirm password', 'Konfirmasi kata sandi')}
              value={password}
              onChange={setPassword}
              disabled={action.busy}
            />
          )}
          {proof && passkeyEligible && (
            <WorkingButton
              variant="outline"
              className="account-action-control w-full sm:w-auto"
              busy={action.busy}
              onClick={() => submit('passkey')}
            >
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          <AlertDialogFooter className="account-action-row">
            <AlertDialogCancel disabled={action.busy}>
              {t('Cancel', 'Batal')}
            </AlertDialogCancel>
            {(!proof || security.data?.password_enabled) && (
              <WorkingButton
                variant="destructive"
                busy={action.busy}
                disabled={proof && !password}
                onClick={() => submit(proof ? 'password' : undefined)}
              >
                {t('Sign out device', 'Keluarkan perangkat')}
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
  onEnd,
}: {
  row: AccountSession
  date: (value: string) => string
  t: (en: string, id: string) => string
  onEnd?: () => void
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
        {onEnd && (
          <Button
            variant="outline"
            size="sm"
            className="account-action-control account-session-action"
            aria-label={
              t('End session', 'Akhiri sesi') +
              ': ' +
              row.device +
              ' · ' +
              date(row.last_active_at)
            }
            onClick={onEnd}
          >
            <LogOut aria-hidden="true" />
            {t('End session', 'Akhiri sesi')}
          </Button>
        )}
      </div>
    </div>
  )
}
