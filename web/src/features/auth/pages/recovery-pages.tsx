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
import { AuthOperationFeedback, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { useRejectedFormFocus } from '../components/use-rejected-form-focus'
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
      className="-ml-2 min-h-11 justify-start px-2"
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
  error,
  registration = false,
}: {
  password: string
  confirmation: string
  onPassword: (value: string) => void
  onConfirmation: (value: string) => void
  busy: boolean
  error?: string
  registration?: boolean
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
        label={
          registration
            ? t('Password', 'Kata sandi')
            : t('New password', 'Kata sandi baru')
        }
        error={
          password && !validNewPassword(password)
            ? t(
                'Password must contain 12 or more characters and no more than 72 UTF-8 bytes.',
                'Kata sandi harus minimal 12 karakter dan tidak melebihi 72 byte UTF-8.',
              )
            : error
        }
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
        label={
          registration
            ? t('Confirm password', 'Konfirmasi kata sandi')
            : t('Confirm new password', 'Konfirmasi kata sandi baru')
        }
        error={
          confirmation && confirmation !== password
            ? t('Passwords do not match.', 'Kata sandi tidak sama.')
            : undefined
        }
      />
    </>
  )
}

export function RegisterPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const action = useAuthAction()
  const formRef = useRejectedFormFocus(action.error)
  const refresh = useSessionRefresh()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const usernameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('username')
  const usernameInvalid = Boolean(username) && !validUsername(username)
  const fields =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? action.error.validationFields
      : []
  const nameError = fields.includes('name')
    ? t('Enter a valid full name.', 'Masukkan nama lengkap yang valid.')
    : undefined
  const emailError = fields.includes('email')
    ? t(
        'Enter a valid, available email.',
        'Masukkan email valid yang tersedia.',
      )
    : undefined
  const passwordError =
    fields.includes('password') || fields.includes('password_confirmation')
      ? t('Check the password requirements.', 'Periksa persyaratan kata sandi.')
      : undefined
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
    <AuthLayout split intent="register">
      <BackToLogin />
      <AuthHeading
        title={t('Create your account', 'Buat akun Anda')}
        description={t(
          'Register with your email to verify your identity and request workspace access.',
          'Daftar dengan email Anda untuk verifikasi identitas dan meminta akses ruang kerja.',
        )}
      />
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.register"
          fieldHandled={
            !!(nameError || usernameRejected || emailError || passwordError)
          }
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
            onChange={(e) => {
              setName(e.target.value)
              action.clear()
            }}
            aria-invalid={!!nameError}
            aria-describedby={nameError ? 'register-name-error' : undefined}
            disabled={action.busy}
          />
          {nameError && (
            <p
              role="alert"
              id="register-name-error"
              className="text-sm text-destructive"
            >
              {nameError}
            </p>
          )}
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
          <Label htmlFor="register-email">{t('Email', 'Email')}</Label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            aria-invalid={!!emailError}
            aria-describedby={emailError ? 'register-email-error' : undefined}
            onChange={(e) => {
              setEmail(e.target.value)
              action.clear()
            }}
            disabled={action.busy}
          />
          {emailError && (
            <p
              role="alert"
              id="register-email-error"
              className="text-sm text-destructive"
            >
              {emailError}
            </p>
          )}
        </div>
        <PasswordPair
          password={password}
          confirmation={confirmation}
          onPassword={(value) => {
            setPassword(value)
            action.clear()
          }}
          onConfirmation={(value) => {
            setConfirmation(value)
            action.clear()
          }}
          busy={action.busy}
          error={passwordError}
          registration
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
  const formRef = useRejectedFormFocus(action.error)
  const emailError =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? t('Enter a valid email.', 'Masukkan email yang valid.')
      : undefined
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
                'Enter your email to request a password reset link.',
                'Masukkan email Anda untuk meminta tautan reset kata sandi.',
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
        <form ref={formRef} onSubmit={submit} className="space-y-4">
          <AuthOperationFeedback
            error={action.error}
            operationId="auth.forgot-password"
            fieldHandled={!!emailError}
          />
          <div className="space-y-2">
            <Label htmlFor="forgot-email">{t('Email', 'Email')}</Label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              aria-invalid={!!emailError}
              aria-describedby={emailError ? 'forgot-email-error' : undefined}
              onChange={(e) => {
                setEmail(e.target.value)
                action.clear()
              }}
              disabled={action.busy}
            />
            {emailError && (
              <p
                role="alert"
                id="forgot-email-error"
                className="text-sm text-destructive"
              >
                {emailError}
              </p>
            )}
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
  const formRef = useRejectedFormFocus(action.error)
  const rejected =
    action.error instanceof ApiHttpError && action.error.status === 422
  const resetPasswordError =
    rejected &&
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('password')
      ? t('Check the password requirements.', 'Periksa persyaratan kata sandi.')
      : undefined
  const invalidLink = rejected && !resetPasswordError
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
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.reset-password"
          fieldHandled={!!resetPasswordError || invalidLink}
        />
        {invalidLink && (
          <Alert variant="destructive">
            <AlertDescription>
              {t(
                'This reset link is invalid or expired. Request a new link.',
                'Tautan reset tidak valid atau kedaluwarsa. Minta tautan baru.',
              )}
            </AlertDescription>
          </Alert>
        )}
        <PasswordPair
          password={password}
          confirmation={confirmation}
          onPassword={(value) => {
            setPassword(value)
            action.clear()
          }}
          onConfirmation={(value) => {
            setConfirmation(value)
            action.clear()
          }}
          busy={action.busy}
          error={resetPasswordError}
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
