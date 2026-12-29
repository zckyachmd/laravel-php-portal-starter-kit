import { usePasskeySupport } from '../api/use-passkey-support'
import { recoveryAvailability } from '../api/recovery-availability'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { KeyRound, Mail, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ChallengeInput } from '@/components/shared/challenge-input'
import {
  AuthHeading,
  AuthLayout,
  AuthContent,
  BackAction,
} from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { AuthOperationFeedback, WorkingButton } from '../components/auth-action'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useRecoveryReceipt } from '../components/recovery-receipt'
import { useAuthAction } from '../components/auth-action-state'
import { useRejectedFormFocus } from '../components/use-rejected-form-focus'
import {
  cancelChallenge,
  challenge,
  getSession,
  login,
  resendVerification,
} from '../api/auth-client'
import { useAuthOptions, useSessionRefresh } from '../api/use-auth-session'
import { signInGreetingTracker } from '../api/sign-in-greeting'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useSessionIdentity } from '../components/auth-session-context'
import { PasskeyErrorNotice, PasskeyVisual } from '../components/passkey-action'
import { PasskeyUnavailable, verifyPasskey } from '../api/passkey-client'
import { PasswordField } from '../components/password-field'
import { SignOutButton } from '../components/sign-out-button'
import {
  clearInvitation,
  invitationAvailable,
} from '@/features/invitations/api/invitation-client'

export function LoginPage() {
  const { t } = useAuthLanguage()
  const descriptor = useApplicationDescriptor()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const action = useAuthAction()
  const formRef = useRejectedFormFocus(action.error)
  const passkey = useAuthAction()
  const refresh = useSessionRefresh()
  const options = useAuthOptions()
  const passkeySupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const showOptionalPasskey =
    !options.isError &&
    options.data?.passkeys_enabled === true &&
    passkeySupported &&
    !(passkey.error instanceof PasskeyUnavailable)
  const usernameSignIn =
    options.data?.allow_username_sign_in === true && !options.isError
  const recoveryPolicy = recoveryAvailability(options, 'request')
  const inviteOpen = !options.isError && invitationAvailable(options.data)
  const publicRegistration =
    !options.isError && options.data?.registration_enabled === true
  const showOnboarding = publicRegistration || inviteOpen
  const showPendingRecovery =
    recoveryPolicy === 'pending' &&
    options.data?.reset_email_enabled === true &&
    options.data?.forgot_password_enabled === true
  const { invitation: invitationContinuation } = useSearch({ strict: false })
  const navigate = useNavigate()
  const cancelInvite = useAuthAction()
  const credentialError =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? t(
          usernameSignIn
            ? 'The email, username or password is incorrect.'
            : 'The email or password is incorrect.',
          usernameSignIn
            ? 'Email, nama pengguna, atau kata sandi salah.'
            : 'Email atau kata sandi salah.',
        )
      : undefined
  function submit(event: FormEvent) {
    event.preventDefault()
    void action.run(async () => {
      signInGreetingTracker.clear()
      await login(identifier, password)
      setPassword('')
      signInGreetingTracker.begin(await refresh())
    })
  }
  return (
    <AuthContent split>
      <AuthHeading
        title={
          t('Sign in to ', 'Masuk ke ') + (descriptor.data?.name ?? 'Portal')
        }
        description={t(
          showOptionalPasskey
            ? 'Use your organization credentials or an enrolled passkey to continue.'
            : 'Use your account credentials to continue.',
          showOptionalPasskey
            ? 'Gunakan kredensial organisasi atau passkey yang sudah terdaftar.'
            : 'Gunakan kredensial akun Anda untuk melanjutkan.',
        )}
      />
      <form ref={formRef} className="space-y-4" onSubmit={submit}>
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.login"
          fieldHandled={!!credentialError}
        />
        <div className="space-y-2">
          <Label htmlFor="login-identifier">
            {usernameSignIn
              ? t('Email or username', 'Email atau nama pengguna')
              : t('Email address', 'Alamat email')}
          </Label>
          <Input
            id="login-identifier"
            type={usernameSignIn ? 'text' : 'email'}
            maxLength={255}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            placeholder={
              usernameSignIn
                ? t('Email or username', 'Email atau nama pengguna')
                : t('Email address', 'Alamat email')
            }
            value={identifier}
            onChange={(e) => {
              setIdentifier(e.target.value)
              action.clear()
            }}
            required
            disabled={action.busy || passkey.busy}
          />
        </div>
        <PasswordField
          value={password}
          onChange={(value) => {
            setPassword(value)
            action.clear()
          }}
          error={credentialError}
          disabled={action.busy || passkey.busy}
          label={t('Password', 'Kata sandi')}
          labelAction={
            recoveryPolicy === 'open' ? (
              <Link
                to="/forgot-password"
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {t('Forgot password?', 'Lupa kata sandi?')}
              </Link>
            ) : showPendingRecovery ? (
              <span
                role="link"
                aria-disabled="true"
                className="text-sm font-medium text-muted-foreground"
              >
                {t('Forgot password?', 'Lupa kata sandi?')}
              </span>
            ) : undefined
          }
        />
        <WorkingButton
          type="submit"
          busy={action.busy}
          className="w-full min-h-11"
          disabled={!identifier.trim() || !password || passkey.busy}
        >
          {t('Sign in', 'Masuk')}
        </WorkingButton>
      </form>
      {passkey.error instanceof PasskeyUnavailable ? (
        <Alert role="status">
          <Info aria-hidden="true" />
          <AlertTitle>
            {t('Passkey unavailable', 'Passkey tidak tersedia')}
          </AlertTitle>
          <AlertDescription>
            {t(
              'Use your password to sign in, or try a supported browser or device.',
              'Masuk dengan kata sandi, atau coba browser atau perangkat yang mendukung passkey.',
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <PasskeyErrorNotice guest error={passkey.error} />
      )}
      {(showOptionalPasskey || passkey.busy) && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t('OR', 'ATAU')}
            <span className="h-px flex-1 bg-border" />
          </div>
          {passkey.busy && (
            <PasskeyVisual guest pending>
              {t(
                'Follow the prompt on your device.',
                'Ikuti petunjuk pada perangkat Anda.',
              )}
            </PasskeyVisual>
          )}
          <WorkingButton
            type="button"
            variant="outline"
            busy={passkey.busy}
            disabled={action.busy || options.isFetching || !showOptionalPasskey}
            className="w-full min-h-11"
            onClick={() =>
              void passkey.run(async () => {
                signInGreetingTracker.clear()
                await verifyPasskey('login')
                signInGreetingTracker.begin(await refresh())
              })
            }
          >
            <KeyRound aria-hidden="true" />
            {t('Sign in with passkey', 'Masuk dengan passkey')}
          </WorkingButton>
        </div>
      )}
      {invitationContinuation === 'continue' && inviteOpen ? (
        <div className="space-y-2 border-t pt-3 text-sm">
          <p className="text-muted-foreground">
            {t(
              'Sign in to review your invitation.',
              'Masuk untuk meninjau undangan Anda.',
            )}
          </p>
          <WorkingButton
            variant="outline"
            className="min-h-11 w-full"
            busy={cancelInvite.busy}
            disabled={action.busy || passkey.busy}
            onClick={() =>
              void cancelInvite.run(async () => {
                await clearInvitation()
                await navigate({
                  to: '/login',
                  search: { invitation: undefined },
                  replace: true,
                })
              })
            }
          >
            {t('Cancel invitation', 'Batalkan undangan')}
          </WorkingButton>
          <AuthOperationFeedback
            error={cancelInvite.error}
            operationId="auth.invitation.cancel"
          />
        </div>
      ) : (
        showOnboarding && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
            <span>{t('New here?', 'Baru di sini?')}</span>
            <Button
              variant="text"
              size="sm"
              asChild
              className="min-h-11 min-w-0 px-2 text-foreground hover:text-primary"
            >
              <Link to={publicRegistration ? '/register' : '/invitation'}>
                {t('Get started', 'Mulai')}
              </Link>
            </Button>
          </div>
        )
      )}
    </AuthContent>
  )
}

export function ChallengePage() {
  const { t } = useAuthLanguage()
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp')
  const [value, setValue] = useState('')
  const action = useAuthAction()
  const formRef = useRejectedFormFocus(action.error)
  const refresh = useSessionRefresh()
  const isTotp = mode === 'totp'
  const showReceipt = useRecoveryReceipt()
  const fieldError =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? isTotp
        ? t(
            'The verification code is incorrect or expired.',
            'Kode verifikasi salah atau kedaluwarsa.',
          )
        : t(
            'This recovery code is invalid or has already been used.',
            'Kode pemulihan tidak valid atau telah digunakan.',
          )
      : undefined
  function submitCode(candidate: string) {
    if (isTotp ? !/^[0-9]{6}$/.test(candidate) : !candidate.trim()) return
    // useAuthAction guards synchronously against duplicate in-flight operations,
    // including a manual submit immediately following an auto-submit paste.
    void action.run(
      async () => {
        if (isTotp) setValue(candidate)
        const receipt = await challenge(
          isTotp ? { code: candidate } : { recovery_code: candidate },
        )
        setValue('')
        if (receipt) {
          const nextSession = await getSession()
          if (!nextSession.user)
            throw new Error('Recovery sign-in not confirmed')
          signInGreetingTracker.completeChallenge(nextSession)
          showReceipt({ ...receipt, userId: nextSession.user.id })
        } else signInGreetingTracker.completeChallenge(await refresh())
      },
      () => {
        // Never retain or automatically retry a rejected/ambiguous TOTP.
        if (isTotp) setValue('')
      },
    )
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    submitCode(value)
  }
  return (
    <AuthLayout wide="compact">
      <BackAction
        disabled={action.busy}
        onClick={() =>
          void action.run(async () => {
            await cancelChallenge()
            signInGreetingTracker.clear()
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
          isTotp ? (
            <span id="challenge-code-instructions">
              {t(
                'Enter the six-digit code from your authenticator app, or paste it to verify automatically.',
                'Masukkan enam digit kode dari aplikasi autentikator Anda, atau tempel untuk verifikasi otomatis.',
              )}
            </span>
          ) : (
            t(
              'Use a saved recovery code exactly as it was issued. Each code is single-use.',
              'Gunakan kode pemulihan tersimpan sesuai format aslinya. Setiap kode hanya dapat digunakan sekali.',
            )
          )
        }
      />
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.challenge"
          fieldHandled={!!fieldError}
        />
        <ChallengeInput
          key={mode}
          label={
            isTotp
              ? t('Authenticator code', 'Kode autentikator')
              : t('Recovery code', 'Kode pemulihan')
          }
          hideVisibleLabel={isTotp}
          externalDescriptionId={
            isTotp ? 'challenge-code-instructions' : undefined
          }
          format={isTotp ? { length: 6, alphabet: 'digits' } : undefined}
          segmentedWidth="full"
          onCompleteTotpPaste={isTotp ? submitCode : undefined}
          value={value}
          onChange={(value) => {
            setValue(value)
            action.clear()
          }}
          error={fieldError}
          disabled={action.busy}
          showLabel={t('Show recovery code', 'Tampilkan kode pemulihan')}
          hideLabel={t('Hide recovery code', 'Sembunyikan kode pemulihan')}
        />
        <WorkingButton
          type="submit"
          busy={action.busy}
          className="w-full min-h-11"
          disabled={isTotp ? !/^[0-9]{6}$/.test(value) : !value.trim()}
        >
          {t('Verify code', 'Verifikasi kode')}
        </WorkingButton>
      </form>
      <div className="border-t pt-3">
        <Button
          type="button"
          variant="text"
          disabled={action.busy}
          className="w-full min-h-11"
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
  const [resendUntil, setResendUntil] = useState(0)
  const [remaining, setRemaining] = useState(0)
  useEffect(() => {
    if (!resendUntil) return
    const tick = () => {
      const next = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000))
      setRemaining(next)
      if (!next) setResendUntil(0)
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [resendUntil])
  const limited =
    action.error instanceof ApiHttpError &&
    action.error.status === 429 &&
    !!action.error.retryAfterSeconds
  const countdown =
    Math.floor(remaining / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (remaining % 60).toString().padStart(2, '0')
  return (
    <AuthLayout>
      <AuthHeading
        title={t('Verify your email', 'Verifikasi email')}
        description={t(
          'Email verification is required before you can access the workspace.',
          'Verifikasi email diperlukan sebelum Anda dapat mengakses ruang kerja.',
        )}
      />
      <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-muted/35 p-3 text-sm">
        <Mail
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="min-w-0 break-words font-medium">
          {session.user?.email}
        </span>
      </div>
      <Alert className="border-accent bg-accent/40">
        <Info aria-hidden="true" />
        <AlertTitle>
          {t('Access pending verification', 'Akses menunggu verifikasi')}
        </AlertTitle>
        <AlertDescription>
          {t(
            'Open the verification link in your inbox, then refresh this page to continue.',
            'Buka tautan verifikasi di kotak masuk, lalu perbarui halaman ini untuk melanjutkan.',
          )}
        </AlertDescription>
      </Alert>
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
      <AuthOperationFeedback
        error={action.error}
        operationId="auth.verify-email"
        fieldHandled={limited}
      />
      <div className="grid gap-2">
        <Button
          className="min-h-11 w-full"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              await refresh()
            })
          }
        >
          {t('I’ve verified, refresh', 'Sudah diverifikasi, perbarui')}
        </Button>
        <WorkingButton
          variant="outline"
          className="min-h-11 w-full"
          busy={action.busy}
          disabled={remaining > 0}
          onClick={() =>
            void action.run(
              async () => {
                const accepted = await resendVerification()
                if (!accepted) {
                  await refresh()
                  return
                }
                notifyPortal({
                  operationId: 'auth.verify-email.resend',
                  title: t(
                    'Verification request accepted',
                    'Permintaan verifikasi diterima',
                  ),
                  description: t(
                    'Check your inbox, including spam.',
                    'Periksa kotak masuk, termasuk spam.',
                  ),
                  variant: 'success',
                  dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
                })
              },
              (error) => {
                if (
                  error instanceof ApiHttpError &&
                  error.status === 429 &&
                  error.retryAfterSeconds
                ) {
                  setRemaining(error.retryAfterSeconds)
                  setResendUntil(Date.now() + error.retryAfterSeconds * 1000)
                }
              },
            )
          }
        >
          {remaining > 0
            ? t('Resend available in', 'Kirim ulang dalam') + ' ' + countdown
            : t('Resend verification email', 'Kirim ulang email verifikasi')}
        </WorkingButton>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <p className="text-sm text-muted-foreground">
          {t('Wrong email address?', 'Alamat email salah?')}
        </p>
        <SignOutButton
          label={t(
            'Sign out and use another account',
            'Keluar dan gunakan akun lain',
          )}
        />
      </div>
    </AuthLayout>
  )
}
