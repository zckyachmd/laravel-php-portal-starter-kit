import { useState, useRef, useEffect, type FormEvent } from 'react'
import { validUsername } from '../../auth/api/session-state'
import { blocksAccountDraftNavigation } from '../components/account-draft-navigation'
import {
  Link,
  useNavigate,
  useSearch,
  useBlocker,
} from '@tanstack/react-router'
import {
  Mail,
  AtSign,
  Clock,
  Check,
  Pencil,
  ArrowLeft,
  ShieldCheck,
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
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertAction,
} from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { ApiHttpError } from '@/services/api/client'
import { AccountLayout, AccountPending } from '../components/account-layout'
import {
  useAccountProfile,
  useAccountSecurity,
  useAccountPasskeys,
  useAccountPreferences,
} from '../api/account-queries'
import {
  updateProfile,
  resendPendingEmail,
  cancelPendingEmail,
} from '../api/account-client'
import type { AccountProfile } from '@/services/api/generated/accountProfile'

function ProfileCover({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={
        'bg-[repeating-linear-gradient(125deg,transparent_0px,transparent_46px,rgba(255,255,255,0.05)_47px,transparent_48px),linear-gradient(110deg,var(--portal-highlight-surface),color-mix(in_srgb,var(--portal-highlight-surface)_50%,var(--card)))] ' +
        className
      }
    />
  )
}
function IdentityAvatar({
  name,
  className = '',
}: {
  name: string
  className?: string
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || '?'
  return (
    <Avatar className={className}>
      <AvatarFallback className="bg-accent text-accent-foreground text-xl sm:text-2xl font-semibold">
        {initials}
      </AvatarFallback>
    </Avatar>
  )
}
function validProfileEmail(value: string) {
  return (
    value.trim().length <= 255 &&
    /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value.trim())
  )
}

function useProfileContext() {
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const profile = useAccountProfile(id)
  const security = useAccountSecurity(id)
  const options = useAuthOptions()
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const prefs = useAccountPreferences(id)
  return {
    profile,
    passwordEnabled: security.data?.password_enabled === true,
    passkeyEligible:
      !passkeys.isError &&
      !!passkeys.data?.passkeys.length &&
      browserPasskeysAvailable(),
    timezone: prefs.data?.timezone ?? 'Asia/Jakarta',
  }
}
export function ProfilePage() {
  const { t } = useAuthLanguage()
  const ctx = useProfileContext()
  const search = useSearch({ strict: false })
  return (
    <AccountLayout
      hideSectionHeading
      title={t('Profile', 'Profil')}
      description={t(
        'View and manage your account identity.',
        'Lihat dan kelola identitas akun Anda.',
      )}
    >
      {search['email-change'] === 'invalid' && (
        <Alert>
          <AlertDescription>
            {t(
              'The email change link may be invalid or expired. Review the current request below.',
              'Tautan perubahan email mungkin tidak valid atau kedaluwarsa. Tinjau permintaan saat ini di bawah.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {search['email-change'] === 'verified' && (
        <Alert role="status">
          <AlertDescription>
            {t(
              'Review your current verified address below.',
              'Tinjau alamat email terverifikasi saat ini di bawah.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {!ctx.profile.data || ctx.profile.isError ? (
        <AccountPending
          error={ctx.profile.error}
          retry={() => void ctx.profile.refetch()}
        />
      ) : (
        <ProfileSummary
          profile={ctx.profile.data}
          passwordEnabled={ctx.passwordEnabled}
          passkeyEligible={ctx.passkeyEligible}
          timezone={ctx.timezone}
          onChanged={() => ctx.profile.refetch()}
        />
      )}
    </AccountLayout>
  )
}
function ProfileSummary({
  profile,
  passwordEnabled,
  passkeyEligible,
  timezone,
  onChanged,
}: {
  profile: AccountProfile
  passwordEnabled: boolean
  passkeyEligible: boolean
  timezone: string
  onChanged: () => Promise<unknown>
}) {
  const { t, language } = useAuthLanguage()
  const action = useAuthAction()
  const [operation, setOperation] = useState<'resend' | 'cancel' | null>(null)
  const [proof, setProof] = useState(false)
  const [password, setPassword] = useState('')
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [clock, setClock] = useState(0)
  useEffect(() => {
    if (!cooldownUntil) return
    const timer = window.setInterval(() => {
      setClock(Date.now())
      if (Date.now() >= cooldownUntil) setCooldownUntil(0)
    }, 250)
    return () => window.clearInterval(timer)
  }, [cooldownUntil])
  const remaining = Math.max(0, Math.ceil((cooldownUntil - clock) / 1000))
  const date = (value: string) =>
    new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(value))
  function close() {
    if (!action.busy) {
      setOperation(null)
      setPassword('')
      setProof(false)
      action.clear()
    }
  }
  function submit(method?: 'password' | 'passkey') {
    if (!operation) return
    const current = operation
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (method === 'password') await confirmPassword(password)
        if (current === 'resend') await resendPendingEmail()
        else await cancelPendingEmail()
        setOperation(null)
        setPassword('')
        setProof(false)
        notifyPortal({
          operationId: 'account.pending-email',
          title:
            current === 'resend'
              ? t('Verification requested', 'Verifikasi diminta')
              : t('Email change cancelled', 'Perubahan email dibatalkan'),
          description:
            current === 'resend'
              ? t(
                  'Check the new address inbox.',
                  'Periksa kotak masuk alamat baru.',
                )
              : undefined,
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        await onChanged()
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setProof(true)
          setPassword('')
        } else if (
          current === 'resend' &&
          error instanceof ApiHttpError &&
          error.status === 429 &&
          error.retryAfterSeconds
        ) {
          const now = Date.now()
          setCooldownUntil(now + error.retryAfterSeconds * 1000)
          setClock(now)
          setOperation(null)
          setPassword('')
          setProof(false)
          notifyPortal({
            operationId: 'account.pending-email',
            title: t(
              'Try resending after the cooldown',
              'Kirim ulang setelah waktu tunggu',
            ),
            variant: 'error',
            dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
          })
        }
      },
    )
  }
  return (
    <div className="space-y-6 min-w-0">
      <Card className="gap-0 py-0 shadow-sm">
        <ProfileCover className="h-20 sm:h-24" />
        <div className="relative px-4 sm:px-6 pb-5 sm:pb-6">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-y-4">
            <IdentityAvatar
              name={profile.name}
              className="-mt-8 sm:-mt-10 size-20 sm:size-24 border-4 border-card shadow-md"
            />
            <div className="min-w-0 pt-3 sm:pt-4 space-y-1">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight break-words">
                {profile.name}
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {t('Personal account', 'Akun pribadi')}
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className="account-action-control col-span-2 w-full sm:col-span-1 sm:w-auto sm:justify-self-end sm:mt-4"
            >
              <Link to="/account/profile/edit">
                <Pencil aria-hidden="true" />
                {t('Edit profile', 'Edit profil')}
              </Link>
            </Button>
          </div>
          <dl
            aria-label={t('Identity details', 'Detail identitas')}
            className="grid grid-cols-1 sm:grid-cols-2 gap-y-0 sm:gap-x-6 mt-5 border-y"
          >
            <div className="py-4 sm:pr-4 flex min-w-0 items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <AtSign className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted-foreground font-medium">
                  {t('Username', 'Nama pengguna')}
                </dt>
                <dd className="mt-1 text-sm font-semibold break-all">
                  {profile.username}
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(
                    'Use this username or your email to sign in.',
                    'Gunakan nama pengguna atau email untuk masuk.',
                  )}
                </p>
              </div>
            </div>
            <div className="border-t sm:border-t-0 sm:border-l sm:pl-6 py-4 flex min-w-0 items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                <Mail className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted-foreground font-medium">
                  {t('Sign-in email', 'Email masuk')}
                </dt>
                <dd className="mt-1 flex flex-wrap gap-2 items-center">
                  <span className="text-sm font-semibold break-all min-w-0">
                    {profile.email}
                  </span>
                  <Badge
                    variant="secondary"
                    className={
                      profile.email_verified
                        ? 'bg-success-surface text-success'
                        : 'bg-warning-surface text-warning'
                    }
                  >
                    {profile.email_verified && (
                      <Check aria-hidden="true" className="size-3" />
                    )}
                    {profile.email_verified
                      ? t('Verified', 'Terverifikasi')
                      : t('Not verified', 'Belum terverifikasi')}
                  </Badge>
                </dd>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t(
                    'Used to verify your identity and reset your password.',
                    'Digunakan untuk verifikasi identitas dan reset kata sandi.',
                  )}
                </p>
              </div>
            </div>
          </dl>
          {profile.profile_updated_at && (
            <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Clock aria-hidden="true" className="size-4" />
              {t('Profile updated', 'Profil diperbarui')}{' '}
              {date(profile.profile_updated_at)}
            </p>
          )}
        </div>
      </Card>
      {profile.pending_email && (
        <Alert
          role="status"
          className="flex flex-col gap-3 rounded-xl border-warning/30 bg-warning-surface p-4 text-warning has-data-[slot=alert-action]:pr-4 lg:flex-row lg:items-center"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Mail aria-hidden="true" className="size-5 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <AlertTitle>
                {t('Email verification pending', 'Verifikasi email tertunda')}
              </AlertTitle>
              <AlertDescription className="text-warning">
                {t('Verify', 'Verifikasi')}{' '}
                <strong className="break-all">{profile.pending_email}</strong>.{' '}
                {t(
                  'Your current verified email stays active until verification.',
                  'Email terverifikasi saat ini tetap aktif hingga verifikasi selesai.',
                )}
              </AlertDescription>
              {profile.pending_email_expires_at && (
                <p className="text-xs">
                  {t('Link expiry', 'Tautan kedaluwarsa')}:{' '}
                  {date(profile.pending_email_expires_at)}
                </p>
              )}
            </div>
          </div>
          <AlertAction className="account-action-row static w-full lg:w-auto lg:shrink-0">
            <Button
              variant="outline"
              className="account-action-control"
              onClick={() => setOperation('cancel')}
            >
              {t('Cancel change', 'Batalkan perubahan')}
            </Button>
            <Button
              className="account-action-control"
              disabled={remaining > 0}
              onClick={() => setOperation('resend')}
            >
              {remaining
                ? t('Resend in ', 'Kirim ulang dalam ') + remaining + 's'
                : t('Resend link', 'Kirim ulang tautan')}
            </Button>
          </AlertAction>
        </Alert>
      )}
      <AlertDialog
        open={!!operation}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {operation === 'resend'
                ? t('Resend verification?', 'Kirim ulang verifikasi?')
                : t(
                    'Cancel pending email change?',
                    'Batalkan perubahan email tertunda?',
                  )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {operation === 'resend'
                ? t(
                    'A new verification link will replace the previous link.',
                    'Tautan verifikasi baru akan menggantikan tautan sebelumnya.',
                  )
                : t(
                    'The pending verification link will no longer work. Your current verified email remains unchanged.',
                    'Tautan verifikasi tertunda tidak lagi berfungsi. Email terverifikasi saat ini tidak berubah.',
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm break-all">{profile.pending_email}</p>
          <PasskeyErrorNotice error={action.error} />
          {proof && passwordEnabled && (
            <PasswordField
              id="pending-email-proof"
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
              {t('Back', 'Kembali')}
            </AlertDialogCancel>
            {(!proof || passwordEnabled) && (
              <WorkingButton
                busy={action.busy}
                variant={operation === 'cancel' ? 'destructive' : 'default'}
                disabled={proof && !password}
                onClick={() => submit(proof ? 'password' : undefined)}
              >
                {operation === 'resend'
                  ? t('Resend', 'Kirim ulang')
                  : t('Cancel change', 'Batalkan perubahan')}
              </WorkingButton>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export function ProfileEditPage() {
  const { t } = useAuthLanguage()
  const ctx = useProfileContext()
  return (
    <AccountLayout
      hideSectionHeading
      title={t('Edit profile', 'Edit profil')}
      description={t(
        'Update your name, username or request a change to your verified email.',
        'Perbarui nama, nama pengguna, atau ajukan perubahan email terverifikasi.',
      )}
    >
      {!ctx.profile.data || ctx.profile.isError ? (
        <AccountPending
          error={ctx.profile.error}
          retry={() => void ctx.profile.refetch()}
        />
      ) : (
        <ProfileEditor
          profile={ctx.profile.data}
          passwordEnabled={ctx.passwordEnabled}
          passkeyEligible={ctx.passkeyEligible}
        />
      )}
    </AccountLayout>
  )
}
function ProfileEditor({
  profile,
  passwordEnabled,
  passkeyEligible,
}: {
  profile: AccountProfile
  passwordEnabled: boolean
  passkeyEligible: boolean
}) {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const [name, setName] = useState(profile.name)
  const [username, setUsername] = useState(profile.username)
  const [email, setEmail] = useState(profile.pending_email ?? profile.email)
  const usernameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('username')
  const usernameInvalid = !validUsername(username)
  const nameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('name')
  const [emailTouched, setEmailTouched] = useState(false)
  const emailRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('email')
  const emailInvalid = !validProfileEmail(email)
  const fieldOnly =
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    action.error.validationFields.length > 0 &&
    action.error.validationFields.every((field) =>
      ['name', 'username', 'email'].includes(field),
    )
  const formRef = useRef<HTMLFormElement>(null)
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState(false)
  const completed = useRef(false)
  const dirty =
    name !== profile.name ||
    username !== profile.username ||
    email !== (profile.pending_email ?? profile.email)
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(
        dirty && !completed.current,
        current.fullPath,
        next.fullPath,
      ),
    enableBeforeUnload: () => dirty && !completed.current,
    withResolver: true,
  })
  function submit(method?: 'password' | 'passkey') {
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (method === 'password') await confirmPassword(password)
        const next = await updateProfile({
          name: name.trim(),
          username: username.toLowerCase(),
          email: email.trim(),
        })
        completed.current = true
        notifyPortal({
          operationId: 'account.profile.save',
          title:
            next.pending_email && next.pending_email !== profile.pending_email
              ? t(
                  'Profile updated; verification requested',
                  'Profil diperbarui; verifikasi diminta',
                )
              : t('Profile saved', 'Profil tersimpan'),
          description:
            next.pending_email && next.pending_email !== profile.pending_email
              ? t(
                  'Check the new email inbox.',
                  'Periksa kotak masuk email baru.',
                )
              : undefined,
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
        setPassword('')
        await refresh()
        await navigate({ to: '/account/profile', ignoreBlocker: true })
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 423) {
          setProof(true)
          setPassword('')
        } else if (
          error instanceof ApiHttpError &&
          error.status === 422 &&
          error.validationFields.some((field) =>
            ['name', 'username', 'email'].includes(field),
          )
        ) {
          setEmailTouched(true)
          const field = error.validationFields.find((field) =>
            ['name', 'username', 'email'].includes(field),
          )
          requestAnimationFrame(() =>
            formRef.current
              ?.querySelector<HTMLElement>('#profile-' + field)
              ?.focus(),
          )
          if (
            error.validationFields.some(
              (field) => !['name', 'username', 'email'].includes(field),
            )
          ) {
            notifyPortal({
              operationId: 'account.profile.save',
              title: t('Could not save profile', 'Profil gagal disimpan'),
              description: t(
                'Your draft is retained. Try again.',
                'Draf tetap tersimpan. Silakan coba lagi.',
              ),
              variant: 'error',
              dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
            })
          }
        } else if (!(
          error instanceof ApiHttpError &&
          [401, 403, 423].includes(error.status)
        )) {
          notifyPortal({
            operationId: 'account.profile.save',
            title: t('Could not save profile', 'Profil gagal disimpan'),
            description: t(
              'Your draft is retained. Try again.',
              'Draf tetap tersimpan. Silakan coba lagi.',
            ),
            variant: 'error',
            dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
          })
        }
      },
    )
  }
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/account/profile">
          <ArrowLeft aria-hidden="true" />
          {t('Back to profile', 'Kembali ke profil')}
        </Link>
      </Button>
      <div>
        <h2 className="text-xl font-semibold">
          {t('Edit profile', 'Edit profil')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            'Update your name, username or sign-in email.',
            'Perbarui nama, nama pengguna, atau email masuk.',
          )}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{t('Personal details', 'Informasi pribadi')}</CardTitle>
            <CardDescription>
              {t(
                'Changes to your email are verified before becoming active.',
                'Perubahan email diverifikasi sebelum menjadi aktif.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              ref={formRef}
              className="space-y-4 border-t pt-4"
              onSubmit={(event: FormEvent) => {
                event.preventDefault()
                submit(proof ? 'password' : undefined)
              }}
            >
              <PasskeyErrorNotice
                error={
                  !fieldOnly &&
                  action.error instanceof ApiHttpError &&
                  [401, 403, 423].includes(action.error.status)
                    ? action.error
                    : null
                }
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-name">
                    {t('Full name', 'Nama lengkap')}
                  </Label>
                  <Input
                    id="profile-name"
                    aria-invalid={nameRejected}
                    aria-describedby={
                      nameRejected ? 'profile-name-error' : undefined
                    }
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      action.clear()
                    }}
                    required
                    maxLength={255}
                    disabled={action.busy}
                  />
                  {nameRejected && (
                    <p
                      id="profile-name-error"
                      className="text-sm text-destructive"
                    >
                      {t(
                        'Enter a valid full name.',
                        'Masukkan nama lengkap yang valid.',
                      )}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-username">
                    {t('Username', 'Nama pengguna')}
                  </Label>
                  <Input
                    id="profile-username"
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
                    aria-describedby="profile-username-hint"
                  />
                  <p
                    id="profile-username-hint"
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
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-email">
                  {t('Email address', 'Alamat email')}
                </Label>
                <Input
                  id="profile-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    action.clear()
                  }}
                  onBlur={() => setEmailTouched(true)}
                  aria-invalid={emailRejected || (emailTouched && emailInvalid)}
                  aria-describedby={
                    emailRejected || (emailTouched && emailInvalid)
                      ? 'profile-email-hint'
                      : undefined
                  }
                  maxLength={255}
                  required
                  autoComplete="email"
                  disabled={action.busy}
                />
                {(emailRejected || (emailTouched && emailInvalid)) && (
                  <p
                    className="text-sm text-destructive"
                    id="profile-email-hint"
                  >
                    {emailRejected
                      ? t(
                          'This email address is unavailable.',
                          'Alamat email ini tidak tersedia.',
                        )
                      : t(
                          'Enter a complete email address with a domain.',
                          'Masukkan alamat email lengkap dengan domain.',
                        )}
                  </p>
                )}
                {email !== profile.email && (
                  <p className="text-sm text-muted-foreground">
                    {t(
                      'Your current verified email remains active until verification.',
                      'Email terverifikasi saat ini tetap aktif hingga verifikasi selesai.',
                    )}
                  </p>
                )}
              </div>
              {proof && passwordEnabled && (
                <PasswordField
                  id="profile-proof"
                  label={t('Confirm password', 'Konfirmasi kata sandi')}
                  value={password}
                  onChange={setPassword}
                  disabled={action.busy}
                />
              )}
              {proof && passkeyEligible && (
                <WorkingButton
                  type="button"
                  variant="outline"
                  className="account-action-control w-full sm:w-auto"
                  busy={action.busy}
                  disabled={
                    !dirty ||
                    usernameInvalid ||
                    usernameRejected ||
                    emailInvalid ||
                    emailRejected
                  }
                  onClick={() => submit('passkey')}
                >
                  {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
                </WorkingButton>
              )}
              <div className="border-t pt-4 space-y-2">
                <p className="text-xs text-muted-foreground sm:text-right">
                  {dirty
                    ? t('Unsaved changes', 'Perubahan belum disimpan')
                    : t('No changes', 'Tidak ada perubahan')}
                </p>
                <div className="account-action-row">
                  <Button asChild variant="outline">
                    <Link to="/account/profile">{t('Cancel', 'Batal')}</Link>
                  </Button>
                  {(!proof || passwordEnabled) && (
                    <WorkingButton
                      type="submit"
                      busy={action.busy}
                      disabled={
                        !dirty ||
                        !name.trim() ||
                        nameRejected ||
                        usernameInvalid ||
                        usernameRejected ||
                        emailInvalid ||
                        emailRejected ||
                        (proof && !password)
                      }
                    >
                      {t('Save changes', 'Simpan perubahan')}
                    </WorkingButton>
                  )}
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
        <div className="space-y-4 min-w-0">
          <Card>
            <CardHeader>
              <ProfileCover className="h-16 rounded-lg mb-2" />
              <CardTitle>{t('Profile preview', 'Pratinjau profil')}</CardTitle>
              <CardDescription>
                {t(
                  'This preview reflects your unsaved name and username.',
                  'Pratinjau menampilkan nama dan nama pengguna yang belum disimpan.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                <IdentityAvatar
                  name={name || profile.name}
                  className="size-12"
                />
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    {name || profile.name}
                  </p>
                  <p className="text-sm text-muted-foreground break-all">
                    {username || profile.username}
                  </p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground break-all">
                {profile.email}
              </p>
              {email !== profile.email && (
                <p className="text-xs break-all">
                  {t('Requested email', 'Email yang diajukan')}: {email}
                </p>
              )}
            </CardContent>
          </Card>
          <Alert role="status" className="bg-muted border p-4">
            <ShieldCheck aria-hidden="true" />
            <AlertTitle>
              {t('Email changes are protected', 'Perubahan email dilindungi')}
            </AlertTitle>
            <AlertDescription>
              {t(
                'You may be asked to confirm your identity. Until verification, your current email stays active.',
                'Anda mungkin diminta mengonfirmasi identitas. Hingga verifikasi, email saat ini tetap aktif.',
              )}
            </AlertDescription>
          </Alert>
        </div>
      </div>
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
                'Your profile changes have not been saved.',
                'Perubahan profil belum disimpan.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="account-action-row">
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
