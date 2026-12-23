import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { Monitor, ShieldCheck, KeyRound, LogOut } from 'lucide-react'
import {
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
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
import { ApiHttpError } from '@/services/api/client'
import { PasswordSettings } from '../components/password-settings'
import { TotpSettings } from '../components/totp-settings'
import { PasskeySettings } from '../components/passkey-settings'
import { AccountLayout, AccountPending } from '../components/account-layout'
import {
  useAccountPreferences,
  useAccountSecurity,
  useAccountSessions,
  useAccountPasskeys,
} from '../api/account-queries'
import { revokeSession } from '../api/account-client'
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
  const date = (value: string) =>
    new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: preferences.data?.timezone ?? 'UTC',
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
  return (
    <AccountLayout
      title={t('Security', 'Keamanan')}
      description={t(
        'Review sign-in methods and manage your active sessions.',
        'Tinjau metode masuk dan kelola sesi aktif Anda.',
      )}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
        {!security.data || security.isError ? (
          <AccountPending
            error={security.error}
            retry={() => void security.refetch()}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{t('Sign-in methods', 'Metode masuk')}</CardTitle>
              <CardDescription>
                {t('Current security status.', 'Status keamanan saat ini.')}
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              <div className="space-y-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    <KeyRound className="size-4 shrink-0" aria-hidden="true" />
                    {t('Password', 'Kata sandi')}
                  </span>
                  <Badge variant="outline">
                    {security.data.password_enabled
                      ? t('Enabled', 'Aktif')
                      : t('Unavailable', 'Tidak tersedia')}
                  </Badge>
                </div>
                {security.data.password_enabled && <PasswordSettings />}
              </div>
              <div className="space-y-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-sm">
                    <ShieldCheck
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    {t('Authenticator app', 'Aplikasi autentikator')}
                  </span>
                  <Badge variant="outline">
                    {security.data.totp_enabled
                      ? t('Enabled', 'Aktif')
                      : t('Not enabled', 'Belum aktif')}
                  </Badge>
                </div>
                <TotpSettings
                  enabled={security.data.totp_enabled}
                  pending={security.data.totp_recovery_pending}
                  passwordEnabled={security.data.password_enabled}
                  passkeyEnabled={passkeyEligible}
                  canDisable={
                    !passkeys.isError && !!passkeys.data?.passkeys.length
                  }
                  onChanged={() => security.refetch()}
                  onSetup={() =>
                    void navigate({ to: '/account/security/totp' })
                  }
                />
              </div>
            </CardContent>
          </Card>
        )}
        {!devices.data || devices.isError ? (
          <AccountPending
            error={devices.error}
            retry={() => void devices.refetch()}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{t('Device sessions', 'Sesi perangkat')}</CardTitle>
              <CardDescription>
                {t(
                  'Review the sessions currently signed in to your account.',
                  'Tinjau sesi yang saat ini masuk ke akun Anda.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              {[...devices.data.sessions]
                .sort((a, b) => Number(b.current) - Number(a.current))
                .map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0"
                  >
                    <div className="flex flex-1 min-w-0 items-start gap-3">
                      <span className="grid size-10 shrink-0 rounded-xl bg-accent place-items-center">
                        <Monitor className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm break-words">
                            {row.device}
                          </strong>
                          {row.current && (
                            <Badge variant="secondary">
                              {t('Current', 'Saat ini')}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 break-words">
                          {row.ip_address ??
                            t('IP unavailable', 'IP tidak tersedia')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {t('Last active', 'Aktif terakhir')}:{' '}
                          {date(row.last_active_at)}
                        </p>
                      </div>
                    </div>
                    {!row.current && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelected(row)
                          setPassword('')
                          setProof(false)
                          action.clear()
                        }}
                      >
                        <LogOut aria-hidden="true" />
                        {t('Revoke session', 'Akhiri sesi')}
                      </Button>
                    )}
                  </div>
                ))}
            </CardContent>
          </Card>
        )}
        {security.data && !security.isError && (
          <PasskeySettings
            id={id}
            timezone={preferences.data?.timezone ?? 'UTC'}
            passwordEnabled={security.data.password_enabled}
            onAdd={() =>
              void navigate({ to: '/account/security/passkeys/add' })
            }
          />
        )}
      </div>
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
              busy={action.busy}
              onClick={() => submit('passkey')}
            >
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          <AlertDialogFooter>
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
