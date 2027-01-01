import { validPolicyPassword, passwordPolicyHint } from '../api/password-policy'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AuthContent, AuthHeading } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { AuthOperationFeedback, WorkingButton } from '../components/auth-action'
import { useAuthAction } from '../components/auth-action-state'
import { useRejectedFormFocus } from '../components/use-rejected-form-focus'
import { PasswordField } from '../components/password-field'
import { forgotPassword, register, resetPassword } from '../api/auth-client'
import { sessionRoutes } from '../api/session-state'
import { useAuthOptions, useSessionRefresh } from '../api/use-auth-session'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'
import { registrationAvailability } from '../api/registration-availability'
import { recoveryAvailability } from '../api/recovery-availability'
import {
  clearInvitation,
  invitationAvailable,
  registerInvited,
} from '@/features/invitations/api/invitation-client'

function BackToLogin() {
  const { t } = useAuthLanguage()
  return (
    <Button
      asChild
      variant="text"
      size="sm"
      className="-ml-2 min-h-11 min-w-0 w-fit self-start justify-start px-2"
    >
      <Link to="/login" replace>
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
  const options = useAuthOptions()
  const policy = options.isError ? undefined : options.data?.password_policy
  return (
    <>
      <PasswordField
        id="new-password"
        value={password}
        onChange={onPassword}
        disabled={busy}
        autoComplete="new-password"
        minLength={policy?.password_min_length}
        label={
          registration
            ? t('Password', 'Kata sandi')
            : t('New password', 'Kata sandi baru')
        }
        error={
          password && !validPolicyPassword(password, policy)
            ? passwordPolicyHint(policy, t)
            : error
        }
        description={passwordPolicyHint(policy, t)}
      />
      <PasswordField
        id="confirm-new-password"
        value={confirmation}
        onChange={onConfirmation}
        disabled={busy}
        autoComplete="new-password"
        minLength={policy?.password_min_length}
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

type Availability = 'pending' | 'open' | 'closed' | 'error'

/** The destination form has known geometry; only fresh policy makes it actionable. */
function PolicySubmit({
  availability,
  busy,
  disabled,
  label,
  onRetry,
}: {
  availability: Availability
  busy: boolean
  disabled: boolean
  label: string
  onRetry: () => void
}) {
  const { t } = useAuthLanguage()
  if (availability === 'error')
    return (
      <WorkingButton
        type="button"
        className="w-full"
        busy={false}
        onClick={onRetry}
      >
        {t('Try again', 'Coba lagi')}
      </WorkingButton>
    )
  return (
    <WorkingButton
      type="submit"
      className="w-full"
      busy={busy}
      disabled={availability !== 'open' || disabled}
    >
      {availability === 'pending'
        ? t('Checking availability…', 'Memeriksa ketersediaan…')
        : availability === 'closed'
          ? t('Returning to sign in…', 'Kembali masuk…')
          : label}
    </WorkingButton>
  )
}

export function RegisterPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const policy = options.isError ? undefined : options.data?.password_policy
  const navigate = useNavigate()
  const { invitation } = useSearch({ strict: false })
  const invited = invitation === 'continue'
  const inviteOpen = !options.isError && invitationAvailable(options.data)
  const availability: Availability = invited
    ? options.isError
      ? 'error'
      : options.isFetching || options.isPending
        ? 'pending'
        : inviteOpen
          ? 'open'
          : 'closed'
    : registrationAvailability(options)
  const returningToLogin = useRef(false)
  useEffect(() => {
    if (availability !== 'closed' || returningToLogin.current) return
    returningToLogin.current = true
    notifyPortal({
      operationId: 'auth.registration.closed',
      title: t('Registration is not available', 'Pendaftaran tidak tersedia'),
      description: t(
        'Sign in or contact your organization for access.',
        'Masuk atau hubungi organisasi Anda untuk mendapatkan akses.',
      ),
      variant: 'info',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
    void navigate({
      to: inviteOpen && !invited ? '/invitation' : '/login',
      replace: true,
    })
  }, [availability, navigate, t, inviteOpen, invited])
  const action = useAuthAction()
  const cancelInvite = useAuthAction()
  const formRef = useRejectedFormFocus(action.error)
  const refresh = useSessionRefresh()
  const [name, setName] = useState('')
  const fields =
    action.error instanceof ApiHttpError && action.error.status === 422
      ? action.error.validationFields
      : []
  const nameError = fields.includes('name')
    ? t('Enter a valid full name.', 'Masukkan nama lengkap yang valid.')
    : undefined
  const emailError = fields.includes('email')
    ? t(
        invited ? 'Enter a valid email.' : 'Enter a valid, available email.',
        invited
          ? 'Masukkan email yang valid.'
          : 'Masukkan email valid yang tersedia.',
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
      availability !== 'open' ||
      password !== confirmation ||
      !name.trim() ||
      !email.trim() ||
      !validPolicyPassword(password, policy)
    )
      return
    void action.run(async () => {
      try {
        await (
          invited && options.data?.registration_enabled !== true
            ? registerInvited
            : register
        )({
          name: name.trim(),
          email: email.trim(),
          password,
          password_confirmation: confirmation,
        })
      } catch (error) {
        // A policy change after the form was opened is confirmed by the same options endpoint.
        if (error instanceof ApiHttpError && error.status === 403) {
          const latest = await options.refetch()
          if (
            invited
              ? !invitationAvailable(latest.data)
              : registrationAvailability(latest) === 'closed'
          ) {
            setPassword('')
            setConfirmation('')
            return
          }
        }
        throw error
      }
      setPassword('')
      setConfirmation('')
      const next = await refresh()
      if (invited)
        await navigate({
          to: sessionRoutes[next.state],
          search: { invitation: 'continue' },
          replace: true,
        })
    })
  }
  const unavailable =
    invited &&
    action.error instanceof ApiHttpError &&
    action.error.status === 404
  return (
    <AuthContent split>
      {invited ? (
        <Button
          asChild
          variant="text"
          size="sm"
          className="-ml-2 min-h-11 w-fit px-2"
        >
          <Link to="/login" search={{ invitation: 'continue' }}>
            <ArrowLeft aria-hidden="true" />
            {t('Back', 'Kembali')}
          </Link>
        </Button>
      ) : (
        <BackToLogin />
      )}
      <AuthHeading
        title={
          availability === 'error'
            ? t('Cannot check registration', 'Gagal memeriksa pendaftaran')
            : t('Create your account', 'Buat akun Anda')
        }
        description={
          availability === 'error'
            ? t(
                'We could not check whether registration is available. Try again.',
                'Kami tidak dapat memeriksa ketersediaan pendaftaran. Coba lagi.',
              )
            : invited && options.data?.registration_enabled === true
              ? t(
                  'Create your account using your email. Verify it before reviewing access.',
                  'Buat akun menggunakan email Anda. Verifikasi sebelum meninjau akses.',
                )
              : invited
                ? t(
                    'Use the email intended for this invitation. You will verify it before reviewing access.',
                    'Gunakan email yang dituju oleh undangan. Verifikasi dulu sebelum meninjau akses.',
                  )
                : t(
                    'Register with your email to verify your identity and request workspace access.',
                    'Daftar dengan email Anda untuk verifikasi identitas dan meminta akses ruang kerja.',
                  )
        }
      />
      {invited && (
        <Alert>
          <AlertTitle>
            {t('Invitation in progress', 'Undangan sedang diproses')}
          </AlertTitle>
          <AlertDescription>
            {t(
              'Account creation does not activate the offered access.',
              'Pembuatan akun tidak mengaktifkan akses yang ditawarkan.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {unavailable && (
        <Alert variant="destructive">
          <AlertDescription>
            {t(
              'This invitation cannot be used to create an account. Sign in to the intended account or ask your organization for a new invitation.',
              'Undangan ini tidak dapat digunakan untuk membuat akun. Masuk ke akun yang dituju atau minta undangan baru kepada organisasi.',
            )}
          </AlertDescription>
        </Alert>
      )}
      <form
        ref={formRef}
        onSubmit={submit}
        className="space-y-4"
        aria-busy={availability === 'pending'}
      >
        <AuthOperationFeedback
          error={unavailable ? null : action.error}
          operationId="auth.register"
          fieldHandled={!!(nameError || emailError || passwordError)}
        />
        <div className="space-y-2">
          <Label htmlFor="register-name">
            {t('Full name', 'Nama lengkap')}
          </Label>
          <Input
            id="register-name"
            placeholder={t('Full name', 'Nama lengkap')}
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
            disabled={action.busy || availability !== 'open'}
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
          <Label htmlFor="register-email">{t('Email', 'Email')}</Label>
          <Input
            id="register-email"
            placeholder="name@example.com"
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
            disabled={action.busy || availability !== 'open'}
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
          busy={action.busy || availability !== 'open'}
          error={passwordError}
          registration
        />
        <PolicySubmit
          availability={availability}
          busy={action.busy}
          disabled={
            !name.trim() ||
            !email.trim() ||
            !validPolicyPassword(password, policy) ||
            confirmation !== password
          }
          label={t('Create account', 'Buat akun')}
          onRetry={() => void options.refetch()}
        />
      </form>
      {inviteOpen && !invited && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
          <span>{t('Have an invitation?', 'Punya undangan?')}</span>
          <Button
            variant="text"
            size="sm"
            asChild
            className="min-h-11 shrink-0 px-2 text-foreground hover:text-primary"
          >
            <Link to="/invitation">
              {t('Use invitation', 'Gunakan undangan')}{' '}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}
      {invited && (
        <div className="space-y-2 border-t pt-3">
          <WorkingButton
            variant="text"
            busy={cancelInvite.busy}
            disabled={action.busy}
            className="w-full min-h-11"
            onClick={() =>
              void cancelInvite.run(async () => {
                await clearInvitation()
                await navigate({ to: '/login', replace: true })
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
      )}
    </AuthContent>
  )
}

function useRecoveryPolicyRedirect(availability: Availability, enabled = true) {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const returning = useRef(false)
  useEffect(() => {
    if (!enabled || availability !== 'closed' || returning.current) return
    returning.current = true
    notifyPortal({
      operationId: 'auth.recovery.closed',
      title: t(
        'Password recovery is not available',
        'Pemulihan kata sandi tidak tersedia',
      ),
      description: t(
        'Sign in or contact your organization for help.',
        'Masuk atau hubungi organisasi Anda untuk mendapatkan bantuan.',
      ),
      variant: 'info',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
    void navigate({ to: '/login', replace: true })
  }, [availability, enabled, navigate, t])
}

export function ForgotPasswordPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const availability = recoveryAvailability(options, 'request')
  useRecoveryPolicyRedirect(availability)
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
    if (availability !== 'open') return
    setSent(false)
    void action.run(async () => {
      try {
        await forgotPassword({ email: email.trim() })
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 403)
          await options.refetch()
        throw error
      }
      setSent(true)
    })
  }
  return (
    <AuthContent>
      <BackToLogin />
      <AuthHeading
        title={
          availability === 'error'
            ? t(
                'Cannot check recovery availability',
                'Gagal memeriksa ketersediaan pemulihan',
              )
            : t('Forgot your password?', 'Lupa kata sandi?')
        }
        description={
          availability === 'error'
            ? t(
                'Check the connection and try again.',
                'Periksa koneksi dan coba lagi.',
              )
            : t(
                'Enter your email to request a password reset link.',
                'Masukkan email Anda untuk meminta tautan reset kata sandi.',
              )
        }
      />
      {sent && (
        <Alert className="bg-muted/40">
          <Mail aria-hidden="true" />
          <AlertTitle>
            {t('Request received', 'Permintaan diterima')}
          </AlertTitle>
          <AlertDescription>
            {t(
              'If the account is eligible, we will attempt to send a reset link. Check spam if needed.',
              'Jika akun memenuhi syarat, kami akan mencoba mengirim tautan reset. Periksa folder spam jika perlu.',
            )}
          </AlertDescription>
        </Alert>
      )}
      <form
        ref={formRef}
        onSubmit={submit}
        className="space-y-4"
        aria-busy={availability === 'pending'}
      >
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
              setSent(false)
              action.clear()
            }}
            disabled={action.busy || availability !== 'open'}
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
        <PolicySubmit
          availability={availability}
          busy={action.busy}
          disabled={!email.trim()}
          label={t('Send reset link', 'Kirim tautan reset')}
          onRetry={() => void options.refetch()}
        />
      </form>
    </AuthContent>
  )
}

export function ResetPasswordPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const policy = options.isError ? undefined : options.data?.password_policy
  const canRequest = recoveryAvailability(options, 'request') === 'open'
  const availability = recoveryAvailability(options, 'redeem')
  const canRedeem = availability === 'open'
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const [grant, setGrant] = useState(() => ({
    email: search.email,
    token: search.token,
  }))
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [done, setDone] = useState(false)
  useRecoveryPolicyRedirect(availability, !done)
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
      !canRedeem ||
      !grant.email ||
      !grant.token ||
      !validPolicyPassword(password, policy) ||
      password !== confirmation
    )
      return
    const { email, token } = grant
    void action.run(async () => {
      try {
        await resetPassword({
          email,
          token,
          password,
          password_confirmation: confirmation,
        })
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 403) {
          setPassword('')
          setConfirmation('')
          setGrant({ email: undefined, token: undefined })
          await options.refetch()
        }
        throw error
      }
      setPassword('')
      setConfirmation('')
      setGrant({ email: undefined, token: undefined })
      setDone(true)
    })
  }
  if (done)
    return (
      <AuthContent>
        <AuthHeading
          title={t('Password updated', 'Kata sandi diperbarui')}
          description={t(
            'Sign in with your new password. Your authentication and access checks still apply.',
            'Masuk dengan kata sandi baru. Pemeriksaan autentikasi dan akses tetap berlaku.',
          )}
        />
        <div className="flex justify-center">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium text-sidebar-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
            {t('Back to sign in', 'Kembali masuk')}
          </Link>
        </div>
      </AuthContent>
    )
  if (!grant.email || !grant.token)
    return (
      <AuthContent>
        <BackToLogin />
        <AuthHeading
          title={
            availability === 'pending'
              ? t(
                  'Checking recovery availability',
                  'Memeriksa ketersediaan pemulihan',
                )
              : availability === 'error'
                ? t(
                    'Cannot check recovery availability',
                    'Gagal memeriksa ketersediaan pemulihan',
                  )
                : t('Reset link unavailable', 'Tautan reset tidak tersedia')
          }
          description={
            availability === 'error'
              ? t(
                  'Check the connection and try again.',
                  'Periksa koneksi dan coba lagi.',
                )
              : availability === 'pending'
                ? t(
                    'Checking whether password recovery is available.',
                    'Memeriksa apakah pemulihan kata sandi tersedia.',
                  )
                : canRequest
                  ? t(
                      'Open the original email link again, or request a new one.',
                      'Buka kembali tautan asli dari email atau minta tautan baru.',
                    )
                  : t(
                      'Open the original email link or contact your organization.',
                      'Buka tautan asli dari email atau hubungi organisasi Anda.',
                    )
          }
        />
        {availability === 'error' && (
          <WorkingButton
            type="button"
            className="w-full"
            busy={false}
            onClick={() => void options.refetch()}
          >
            {t('Try again', 'Coba lagi')}
          </WorkingButton>
        )}
        {canRequest && (
          <Button asChild className="w-full">
            <Link to="/forgot-password">
              {t('Request new link', 'Minta tautan baru')}
            </Link>
          </Button>
        )}
      </AuthContent>
    )
  return (
    <AuthContent>
      <BackToLogin />
      <AuthHeading
        title={
          availability === 'error'
            ? t(
                'Cannot check recovery availability',
                'Gagal memeriksa ketersediaan pemulihan',
              )
            : t('Choose a new password', 'Pilih kata sandi baru')
        }
        description={
          availability === 'error'
            ? t(
                'Check the connection and try again.',
                'Periksa koneksi dan coba lagi.',
              )
            : t(
                'Set a new password for your account.',
                'Tetapkan kata sandi baru untuk akun Anda.',
              )
        }
      />
      <div className="flex items-center gap-3 border-b pb-4 pt-1">
        <Mail
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted-foreground">
            {t('Resetting password for', 'Mereset kata sandi untuk')}
          </p>
          <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">
            {canRedeem ? grant.email : '—'}
          </p>
        </div>
      </div>
      <form
        ref={formRef}
        onSubmit={submit}
        className="space-y-4"
        aria-busy={availability === 'pending'}
      >
        <AuthOperationFeedback
          error={action.error}
          operationId="auth.reset-password"
          fieldHandled={!!resetPasswordError || invalidLink}
        />
        {invalidLink && (
          <Alert variant="destructive">
            <AlertDescription>
              {canRequest
                ? t(
                    'This reset link is invalid or expired. Request a new link.',
                    'Tautan reset tidak valid atau kedaluwarsa. Minta tautan baru.',
                  )
                : t(
                    'This reset link is invalid or expired. Contact your organization.',
                    'Tautan reset tidak valid atau kedaluwarsa. Hubungi organisasi Anda.',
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
          busy={action.busy || !canRedeem}
          error={resetPasswordError}
        />
        <PolicySubmit
          availability={availability}
          busy={action.busy}
          disabled={
            !validPolicyPassword(password, policy) || confirmation !== password
          }
          label={t('Reset password', 'Reset kata sandi')}
          onRetry={() => void options.refetch()}
        />
      </form>
      {canRequest && (
        <Button asChild variant="text" className="w-full">
          <Link to="/forgot-password">
            {t('Request new link', 'Minta tautan baru')}
          </Link>
        </Button>
      )}
    </AuthContent>
  )
}
