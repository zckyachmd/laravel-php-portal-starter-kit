import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AuthLayout, AuthHeading } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { AuthError, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { PasswordField } from '../components/password-field'
import { forgotPassword, register, resetPassword } from '../api/auth-client'
import { validNewPassword, validUsername } from '../api/session-state'
import { useAuthOptions, useSessionRefresh } from '../api/use-auth-session'
import { ApiHttpError } from '@/services/api/client'

function BackToLogin() {
  const { t } = useAuthLanguage()
  return (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className="-ml-2 justify-start px-2"
    >
      <Link to="/login">
        <ArrowLeft aria-hidden="true" />
        {t('Back to sign in', 'Kembali masuk')}
      </Link>
    </Button>
  )
}

function PasswordPair({
  password,
  confirmation,
  onPassword,
  onConfirmation,
  busy,
}: {
  password: string
  confirmation: string
  onPassword: (value: string) => void
  onConfirmation: (value: string) => void
  busy: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <>
      <PasswordField
        id="new-password"
        value={password}
        onChange={onPassword}
        disabled={busy}
        autoComplete="new-password"
        minLength={12}
        label={t('New password', 'Kata sandi baru')}
        description={t(
          'Use at least 12 characters, up to 72 UTF-8 bytes.',
          'Gunakan minimal 12 karakter, maksimal 72 byte UTF-8.',
        )}
      />
      <PasswordField
        id="confirm-new-password"
        value={confirmation}
        onChange={onConfirmation}
        disabled={busy}
        autoComplete="new-password"
        minLength={12}
        label={t('Confirm new password', 'Konfirmasi kata sandi baru')}
      />
      {password && !validNewPassword(password) && (
        <p role="status" className="text-sm text-destructive">
          {t(
            'Password must contain 12 or more characters and no more than 72 UTF-8 bytes.',
            'Kata sandi harus minimal 12 karakter dan tidak melebihi 72 byte UTF-8.',
          )}
        </p>
      )}
      {confirmation && confirmation !== password && (
        <p role="status" className="text-sm text-destructive">
          {t('Passwords do not match.', 'Kata sandi tidak sama.')}
        </p>
      )}
    </>
  )
}

export function RegisterPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const usernameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('username')
  const usernameInvalid = Boolean(username) && !validUsername(username)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (
      !options.data?.registration_enabled ||
      password !== confirmation ||
      !validUsername(username) ||
      !validNewPassword(password)
    )
      return
    void action.run(async () => {
      await register({
        name: name.trim(),
        username: username.toLowerCase(),
        email: email.trim(),
        password,
        password_confirmation: confirmation,
      })
      setPassword('')
      setConfirmation('')
      await refresh()
    })
  }
  if (
    options.isError ||
    options.isPending ||
    !options.data?.registration_enabled
  ) {
    return (
      <AuthLayout>
        <BackToLogin />
        {options.isPending ? (
          <div
            role="status"
            aria-label={t('Checking registration', 'Memeriksa pendaftaran')}
            className="space-y-4"
          >
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <>
            <AuthHeading
              title={
                options.isError
                  ? t('Registration unavailable', 'Pendaftaran tidak tersedia')
                  : t('Registration is closed', 'Pendaftaran ditutup')
              }
              description={
                options.isError
                  ? t(
                      'We could not check whether registration is available. Try again.',
                      'Kami tidak dapat memeriksa ketersediaan pendaftaran. Coba lagi.',
                    )
                  : t(
                      'Public registration is not enabled. Contact your organization for access.',
                      'Pendaftaran publik tidak diaktifkan. Hubungi organisasi Anda untuk mendapatkan akses.',
                    )
              }
            />
            {options.isError && (
              <WorkingButton
                className="w-full"
                busy={options.isFetching}
                onClick={() => void options.refetch()}
              >
                {t('Try again', 'Coba lagi')}
              </WorkingButton>
            )}
          </>
        )}
      </AuthLayout>
    )
  }
  return (
    <AuthLayout split>
      <BackToLogin />
      <AuthHeading
        title={t('Create your account', 'Buat akun Anda')}
        description={t(
          'Register with your work email. You will verify your email before requesting access.',
          'Daftar dengan email kerja Anda. Verifikasi email sebelum memperoleh akses.',
        )}
      />
      <form onSubmit={submit} className="space-y-4">
        <AuthError
          error={usernameRejected ? null : action.error}
          invalid={t(
            'Check your name, email and password. The email may already be registered.',
            'Periksa nama, email, dan kata sandi Anda. Email mungkin sudah terdaftar.',
          )}
        />
        <div className="space-y-2">
          <Label htmlFor="register-name">
            {t('Full name', 'Nama lengkap')}
          </Label>
          <Input
            id="register-name"
            autoComplete="name"
            required
            maxLength={255}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={action.busy}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-username">
            {t('Username', 'Nama pengguna')}
          </Label>
          <Input
            id="register-username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={32}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value.toLowerCase())
              action.clear()
            }}
            required
            disabled={action.busy}
            aria-invalid={usernameInvalid || usernameRejected}
            aria-describedby="register-username-hint"
          />
          <p
            id="register-username-hint"
            className={
              usernameInvalid || usernameRejected
                ? 'text-sm text-destructive'
                : 'text-sm text-muted-foreground'
            }
          >
            {usernameRejected
              ? t(
                  'This username is unavailable. Choose another.',
                  'Nama pengguna tidak tersedia. Pilih yang lain.',
                )
              : t(
                  '3–32 characters: start with a letter or number; use lowercase letters, numbers, dots, underscores or hyphens.',
                  '3–32 karakter: mulai dengan huruf atau angka; gunakan huruf kecil, angka, titik, garis bawah, atau tanda hubung.',
                )}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-email">
            {t('Work email', 'Email kerja')}
          </Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={action.busy}
          />
        </div>
        <PasswordPair
          password={password}
          confirmation={confirmation}
          onPassword={setPassword}
          onConfirmation={setConfirmation}
          busy={action.busy}
        />
        <WorkingButton
          type="submit"
          className="w-full"
          busy={action.busy}
          disabled={
            !name.trim() ||
            !validUsername(username) ||
            usernameRejected ||
            !email.trim() ||
            !validNewPassword(password) ||
            confirmation !== password
          }
        >
          {t('Create account', 'Buat akun')}
        </WorkingButton>
      </form>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const { t } = useAuthLanguage()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const action = useAuthAction()
  function submit(event: FormEvent) {
    event.preventDefault()
    void action.run(async () => {
      await forgotPassword({ email: email.trim() })
      setSent(true)
    })
  }
  return (
    <AuthLayout>
      {!sent && <BackToLogin />}
      <AuthHeading
        title={
          sent
            ? t('Check your inbox', 'Periksa kotak masuk')
            : t('Forgot your password?', 'Lupa kata sandi?')
        }
        description={
          sent
            ? t(
                'If an account exists for that email, a reset link will be sent. Check spam if needed.',
                'Jika akun terdaftar dengan email tersebut, tautan reset akan dikirim. Periksa folder spam jika perlu.',
              )
            : t(
                'Enter your work email to request a password reset link.',
                'Masukkan email kerja Anda untuk meminta tautan reset kata sandi.',
              )
        }
      />
      {sent ? (
        <div className="space-y-3">
          <Button asChild className="w-full">
            <Link to="/login">{t('Return to sign in', 'Kembali masuk')}</Link>
          </Button>
          <Button
            className="w-full"
            variant="outline"
            onClick={() => setSent(false)}
          >
            {t('Use another email', 'Gunakan email lain')}
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <AuthError error={action.error} />
          <div className="space-y-2">
            <Label htmlFor="forgot-email">
              {t('Work email', 'Email kerja')}
            </Label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={action.busy}
            />
          </div>
          <WorkingButton
            type="submit"
            className="w-full"
            busy={action.busy}
            disabled={!email.trim()}
          >
            {t('Send reset link', 'Kirim tautan reset')}
          </WorkingButton>
        </form>
      )}
    </AuthLayout>
  )
}

export function ResetPasswordPage() {
  const { t } = useAuthLanguage()
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const [grant, setGrant] = useState(() => ({
    email: search.email,
    token: search.token,
  }))
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [done, setDone] = useState(false)
  const action = useAuthAction()
  // Keep recovery credentials out of subsequent browser history and referrer URLs.
  useEffect(() => {
    if (search.email !== undefined || search.token !== undefined) {
      void navigate({
        to: '/reset-password',
        search: { email: undefined, token: undefined },
        replace: true,
      })
    }
  }, [search.email, search.token, navigate])
  function submit(event: FormEvent) {
    event.preventDefault()
    if (
      !grant.email ||
      !grant.token ||
      !validNewPassword(password) ||
      password !== confirmation
    )
      return
    const { email, token } = grant
    void action.run(async () => {
      await resetPassword({
        email,
        token,
        password,
        password_confirmation: confirmation,
      })
      setPassword('')
      setConfirmation('')
      setGrant({ email: undefined, token: undefined })
      setDone(true)
    })
  }
  if (done)
    return (
      <AuthLayout>
        <AuthHeading
          title={t('Password updated', 'Kata sandi diperbarui')}
          description={t(
            'Sign in with your new password. Your authentication and access checks still apply.',
            'Masuk dengan kata sandi baru. Pemeriksaan autentikasi dan akses tetap berlaku.',
          )}
        />
        <Button asChild className="w-full">
          <Link to="/login">{t('Sign in', 'Masuk')}</Link>
        </Button>
      </AuthLayout>
    )
  if (!grant.email || !grant.token)
    return (
      <AuthLayout>
        <BackToLogin />
        <AuthHeading
          title={t('Reset link unavailable', 'Tautan reset tidak tersedia')}
          description={t(
            'Open the original email link again, or request a new one.',
            'Buka kembali tautan asli dari email atau minta tautan baru.',
          )}
        />
        <Button asChild className="w-full">
          <Link to="/forgot-password">
            {t('Request new link', 'Minta tautan baru')}
          </Link>
        </Button>
      </AuthLayout>
    )
  return (
    <AuthLayout>
      <BackToLogin />
      <AuthHeading
        title={t('Choose a new password', 'Pilih kata sandi baru')}
        description={t(
          'Set a new password for your account.',
          'Tetapkan kata sandi baru untuk akun Anda.',
        )}
      />
      <Alert>
        <AlertDescription className="break-all">{grant.email}</AlertDescription>
      </Alert>
      <form onSubmit={submit} className="space-y-4">
        <AuthError
          error={action.error}
          invalid={t(
            'This link may be invalid or expired, or the password did not meet the requirements. Request another link if needed.',
            'Tautan ini mungkin tidak valid atau kedaluwarsa, atau kata sandi tidak memenuhi persyaratan. Minta tautan lain jika perlu.',
          )}
        />
        <PasswordPair
          password={password}
          confirmation={confirmation}
          onPassword={setPassword}
          onConfirmation={setConfirmation}
          busy={action.busy}
        />
        <WorkingButton
          type="submit"
          className="w-full"
          busy={action.busy}
          disabled={!validNewPassword(password) || confirmation !== password}
        >
          {t('Reset password', 'Reset kata sandi')}
        </WorkingButton>
      </form>
      <Button asChild variant="ghost" className="w-full">
        <Link to="/forgot-password">
          {t('Request new link', 'Minta tautan baru')}
        </Link>
      </Button>
    </AuthLayout>
  )
}
