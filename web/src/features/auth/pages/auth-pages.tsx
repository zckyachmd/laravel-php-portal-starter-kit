import { useState, type FormEvent } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { ArrowRight, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ChallengeInput } from '@/components/shared/challenge-input'
import { AuthHeading, AuthLayout, BackAction } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { AuthError, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import {
  cancelChallenge,
  challenge,
  login,
  resendVerification,
} from '../api/auth-client'
import { useAuthOptions, useSessionRefresh } from '../api/use-auth-session'
import { useSessionIdentity } from '../components/auth-session-context'
import { PasskeyErrorNotice, PasskeyVisual } from '../components/passkey-action'
import { browserPasskeysAvailable, verifyPasskey } from '../api/passkey-client'
import { PasswordField } from '../components/password-field'
import { SignOutButton } from '../components/sign-out-button'
export function LoginPage() {
  const { t } = useAuthLanguage()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const action = useAuthAction()
  const passkey = useAuthAction()
  const refresh = useSessionRefresh()
  const options = useAuthOptions()
  function submit(event: FormEvent) {
    event.preventDefault()
    void action.run(async () => {
      await login(identifier, password)
      setPassword('')
      await refresh()
    })
  }
  return (
    <AuthLayout split>
      <AuthHeading
        title={t('Sign in to Portal', 'Masuk ke Portal')}
        description={t(
          'Use your work account to continue.',
          'Gunakan akun kerja Anda untuk melanjutkan.',
        )}
      />
      <form className="space-y-5" onSubmit={submit}>
        <AuthError
          error={action.error}
          invalid={t(
            'The email, username or password is incorrect.',
            'Email, nama pengguna, atau kata sandi salah.',
          )}
        />
        <div className="space-y-2">
          <Label htmlFor="login-identifier">
            {t('Email or username', 'Email atau nama pengguna')}
          </Label>
          <Input
            id="login-identifier"
            type="text"
            maxLength={255}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            placeholder="name@company.example / username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
            disabled={action.busy || passkey.busy}
          />
        </div>
        <PasswordField
          value={password}
          onChange={setPassword}
          disabled={action.busy || passkey.busy}
          label={t('Password', 'Kata sandi')}
          labelAction={
            <Link
              to="/forgot-password"
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {t('Forgot password?', 'Lupa kata sandi?')}
            </Link>
          }
        />
        <WorkingButton
          type="submit"
          busy={action.busy}
          className="w-full"
          disabled={!identifier.trim() || !password || passkey.busy}
        >
          {t('Sign in', 'Masuk')}
        </WorkingButton>
      </form>
      {!options.isError && options.data?.passkeys_enabled && (
        <div className="border-t pt-4 space-y-3">
          <PasskeyErrorNotice error={passkey.error} />
          {passkey.busy && (
            <PasskeyVisual pending>
              {t(
                'Follow the prompt on your device.',
                'Ikuti petunjuk pada perangkat Anda.',
              )}
            </PasskeyVisual>
          )}
          {browserPasskeysAvailable() ? (
            <WorkingButton
              type="button"
              variant="outline"
              busy={passkey.busy}
              disabled={action.busy}
              className="w-full"
              onClick={() =>
                void passkey.run(async () => {
                  await verifyPasskey('login')
                  await refresh()
                })
              }
            >
              <KeyRound aria-hidden="true" />
              {t('Sign in with passkey', 'Masuk dengan passkey')}
            </WorkingButton>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t(
                'Passkeys are not supported on this browser. You can still sign in with a password.',
                'Passkey tidak didukung pada browser ini. Masuk dengan kata sandi tetap tersedia.',
              )}
            </p>
          )}
        </div>
      )}
      {!options.isError && options.data?.registration_enabled && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm">
          {!options.isError && options.data?.registration_enabled && (
            <Link
              to="/register"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {t('Create an account', 'Buat akun')}
            </Link>
          )}
        </div>
      )}
      {import.meta.env.DEV && (
        <div className="border-t pt-4">
          <Button asChild variant="ghost" className="w-full">
            <Link to="/preview">
              {t('Open component preview', 'Buka preview komponen')}{' '}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}
    </AuthLayout>
  )
}

export function ChallengePage() {
  const { t } = useAuthLanguage()
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp')
  const [value, setValue] = useState('')
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const isTotp = mode === 'totp'
  function submit(event: FormEvent) {
    event.preventDefault()
    void action.run(async () => {
      await challenge(isTotp ? { code: value } : { recovery_code: value })
      setValue('')
      await refresh()
    })
  }
  return (
    <AuthLayout>
      <BackAction
        disabled={action.busy}
        onClick={() =>
          void action.run(async () => {
            await cancelChallenge()
            setValue('')
            await refresh()
          })
        }
      >
        {t('Back to sign in', 'Kembali masuk')}
      </BackAction>
      <AuthHeading
        title={
          isTotp
            ? t('Verify your identity', 'Verifikasi identitas Anda')
            : t('Enter a recovery code', 'Masukkan kode pemulihan')
        }
        description={
          isTotp
            ? t(
                'Enter the six-digit code from your authenticator app.',
                'Masukkan enam digit kode dari aplikasi autentikator Anda.',
              )
            : t(
                'Use a saved recovery code exactly as it was issued. Each code is single-use.',
                'Gunakan kode pemulihan tersimpan sesuai format aslinya. Setiap kode hanya dapat digunakan sekali.',
              )
        }
      />
      <form onSubmit={submit} className="space-y-5">
        <AuthError
          error={action.error}
          invalid={
            isTotp
              ? t(
                  'The verification code is incorrect or expired.',
                  'Kode verifikasi salah atau kedaluwarsa.',
                )
              : t(
                  'This recovery code is invalid or has already been used.',
                  'Kode pemulihan tidak valid atau telah digunakan.',
                )
          }
        />
        <ChallengeInput
          key={mode}
          label={
            isTotp
              ? t('Authenticator code', 'Kode autentikator')
              : t('Recovery code', 'Kode pemulihan')
          }
          description={
            isTotp
              ? t(
                  'Enter or paste the full code.',
                  'Masukkan atau tempel kode lengkap.',
                )
              : undefined
          }
          format={isTotp ? { length: 6, alphabet: 'digits' } : undefined}
          value={value}
          onChange={setValue}
          disabled={action.busy}
          showLabel={t('Show recovery code', 'Tampilkan kode pemulihan')}
          hideLabel={t('Hide recovery code', 'Sembunyikan kode pemulihan')}
        />
        <WorkingButton
          type="submit"
          busy={action.busy}
          className="w-full"
          disabled={isTotp ? value.length !== 6 : !value.trim()}
        >
          {t('Verify code', 'Verifikasi kode')}
        </WorkingButton>
      </form>
      <div className="border-t pt-3">
        <Button
          type="button"
          variant="ghost"
          disabled={action.busy}
          className="w-full"
          onClick={() => {
            setMode(isTotp ? 'recovery' : 'totp')
            setValue('')
            action.clear()
          }}
        >
          {isTotp
            ? t('Use a recovery code', 'Gunakan kode pemulihan')
            : t('Use authenticator code instead', 'Gunakan kode autentikator')}
        </Button>
      </div>
    </AuthLayout>
  )
}

export function VerificationPage() {
  const session = useSessionIdentity()
  const search = useSearch({ strict: false })
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [sent, setSent] = useState(false)
  return (
    <AuthLayout>
      <AuthHeading
        title={t('Verify your email address', 'Verifikasi alamat email')}
        description={
          <>
            {t(
              'Open the verification link in your inbox for',
              'Buka tautan verifikasi di kotak masuk',
            )}{' '}
            <strong className="break-all font-medium text-foreground">
              {session.user?.email}
            </strong>
            .
          </>
        }
      />
      {search.error === 'invalid-link' && (
        <Alert>
          <AlertDescription>
            {t(
              'This verification link is invalid or expired. Request another email and try again.',
              'Tautan verifikasi ini tidak valid atau kedaluwarsa. Minta email baru dan coba lagi.',
            )}
          </AlertDescription>
        </Alert>
      )}
      <AuthError error={action.error} />
      {sent && (
        <Alert role="status">
          <AlertDescription>
            {t(
              'Verification request accepted. Check your inbox, including spam.',
              'Permintaan verifikasi diterima. Periksa kotak masuk, termasuk spam.',
            )}
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-3">
        <WorkingButton
          className="w-full"
          busy={action.busy}
          onClick={() =>
            void action.run(async () => {
              setSent(false)
              await resendVerification()
              setSent(true)
            })
          }
        >
          {t('Resend verification email', 'Kirim ulang email verifikasi')}
        </WorkingButton>
        <Button
          variant="outline"
          className="w-full"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await refresh()
            })
          }
        >
          {t('I’ve verified, refresh', 'Sudah diverifikasi, perbarui')}
        </Button>
      </div>
      <div className="border-t pt-3 flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {t(
            'Wrong email address? Sign out and use another account.',
            'Alamat email salah? Keluar dan gunakan akun lain.',
          )}
        </p>
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
