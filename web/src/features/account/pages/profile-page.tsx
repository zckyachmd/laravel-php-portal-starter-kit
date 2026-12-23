import { useState, useRef, type FormEvent } from 'react'
import { validUsername } from '../../auth/api/session-state'
import {
  Link,
  useNavigate,
  useSearch,
  useBlocker,
} from '@tanstack/react-router'
import { Mail, UserRound, Pencil, ArrowLeft, ShieldCheck } from 'lucide-react'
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
import { Alert, AlertDescription } from '@/components/ui/alert'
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
  const [notice, setNotice] = useState<'resend' | 'cancel' | null>(null)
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
        setNotice(current)
        await onChanged()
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
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center min-w-0 gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent">
              <UserRound aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <CardTitle className="break-words">{profile.name}</CardTitle>
              <CardDescription className="break-all">
                {profile.email}
              </CardDescription>
            </div>
          </div>
          <Button asChild variant="outline">
            <Link to="/account/profile/edit">
              <Pencil aria-hidden="true" />
              {t('Edit profile', 'Edit profil')}
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-5 sm:grid-cols-2 border-t pt-5">
            <div>
              <dt className="text-sm text-muted-foreground">
                {t('Full name', 'Nama lengkap')}
              </dt>
              <dd className="mt-1 font-medium break-words">{profile.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t('Username', 'Nama pengguna')}
              </dt>
              <dd className="mt-1 font-medium break-all">{profile.username}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {t('Primary email', 'Email utama')}
              </dt>
              <dd className="mt-1 font-medium break-all">{profile.email}</dd>
              <Badge variant="secondary" className="mt-2">
                {profile.email_verified
                  ? t('Verified', 'Terverifikasi')
                  : t('Not verified', 'Belum terverifikasi')}
              </Badge>
            </div>
            {profile.profile_updated_at && (
              <div>
                <dt className="text-sm text-muted-foreground">
                  {t('Last updated', 'Terakhir diperbarui')}
                </dt>
                <dd className="mt-1 font-medium">
                  {date(profile.profile_updated_at)}
                </dd>
              </div>
            )}
          </dl>
          {notice && (
            <Alert role="status">
              <AlertDescription>
                {notice === 'resend'
                  ? t(
                      'Verification request accepted. Check the new address inbox.',
                      'Permintaan verifikasi diterima. Periksa kotak masuk email baru.',
                    )
                  : t(
                      'Pending change cancelled.',
                      'Perubahan tertunda dibatalkan.',
                    )}
              </AlertDescription>
            </Alert>
          )}
          {profile.pending_email && (
            <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <Mail
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="font-medium">
                  {t('Email change pending', 'Perubahan email tertunda')}
                </p>
                <Badge variant="outline">
                  {t('Awaiting verification', 'Menunggu verifikasi')}
                </Badge>
              </div>
              <p className="break-all text-sm font-medium">
                {profile.pending_email}
              </p>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Your current verified email remains active until the new address is verified.',
                  'Email terverifikasi saat ini tetap aktif hingga alamat baru diverifikasi.',
                )}
              </p>
              {profile.pending_email_expires_at && (
                <p className="text-xs text-muted-foreground">
                  {t('Link expiry', 'Tautan kedaluwarsa')}:{' '}
                  {date(profile.pending_email_expires_at)}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setOperation('resend')
                    setNotice(null)
                  }}
                >
                  {t('Resend verification', 'Kirim ulang verifikasi')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setOperation('cancel')
                    setNotice(null)
                  }}
                  className="text-destructive"
                >
                  {t('Cancel change', 'Batalkan perubahan')}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex gap-2 items-center">
            <ShieldCheck className="size-4" aria-hidden="true" />
            {t('Identity & verification', 'Identitas dan verifikasi')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            {t(
              'Your name is used throughout the portal. Updating your sign-in email requires fresh authentication and verification.',
              'Nama Anda digunakan di seluruh portal. Mengubah email masuk memerlukan autentikasi dan verifikasi ulang.',
            )}
          </p>
          <p>
            {t(
              'Personal account settings do not change application access or roles.',
              'Pengaturan akun pribadi tidak mengubah akses atau peran aplikasi.',
            )}
          </p>
        </CardContent>
      </Card>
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
              busy={action.busy}
              onClick={() => submit('passkey')}
            >
              {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
            </WorkingButton>
          )}
          <AlertDialogFooter>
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
  const usernameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('username')
  const usernameInvalid = !validUsername(username)
  const [email, setEmail] = useState(profile.pending_email ?? profile.email)
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState(false)
  const completed = useRef(false)
  const dirty =
    name !== profile.name ||
    username !== profile.username ||
    email !== (profile.pending_email ?? profile.email)
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) =>
      dirty &&
      !completed.current &&
      next.pathname !== '/login' &&
      next.pathname !== '/verify-email' &&
      next.pathname !== '/mfa-enrollment' &&
      next.pathname !== '/mfa-recovery' &&
      next.pathname !== '/passkey-challenge' &&
      next.pathname !== '/access-required',
    enableBeforeUnload: () => dirty && !completed.current,
    withResolver: true,
  })
  function submit(method?: 'password' | 'passkey') {
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (method === 'password') await confirmPassword(password)
        await updateProfile({
          name: name.trim(),
          username: username.toLowerCase(),
          email: email.trim(),
        })
        completed.current = true
        setPassword('')
        await refresh()
        await navigate({ to: '/account/profile', ignoreBlocker: true })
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
    <>
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/account/profile">
          <ArrowLeft aria-hidden="true" />
          {t('Back to profile', 'Kembali ke profil')}
        </Link>
      </Button>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>
              {t('Personal information', 'Informasi pribadi')}
            </CardTitle>
            <CardDescription>
              {t(
                'Changes to your email are verified before becoming active.',
                'Perubahan email diverifikasi sebelum menjadi aktif.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event: FormEvent) => {
                event.preventDefault()
                submit(proof ? 'password' : undefined)
              }}
            >
              <PasskeyErrorNotice
                error={usernameRejected ? null : action.error}
              />
              <div className="space-y-2">
                <Label htmlFor="profile-name">
                  {t('Full name', 'Nama lengkap')}
                </Label>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={255}
                  disabled={action.busy}
                />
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
              <div className="space-y-2">
                <Label htmlFor="profile-email">
                  {t('Email address', 'Alamat email')}
                </Label>
                <Input
                  id="profile-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  disabled={action.busy}
                />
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
                  busy={action.busy}
                  disabled={!dirty || usernameInvalid || usernameRejected}
                  onClick={() => submit('passkey')}
                >
                  {t('Confirm with passkey', 'Konfirmasi dengan passkey')}
                </WorkingButton>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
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
                      usernameInvalid ||
                      usernameRejected ||
                      !email.trim() ||
                      (proof && !password)
                    }
                  >
                    {t('Save changes', 'Simpan perubahan')}
                  </WorkingButton>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('Profile preview', 'Pratinjau profil')}</CardTitle>
            <CardDescription>
              {t(
                'This preview reflects your unsaved name and username.',
                'Pratinjau menampilkan nama dan nama pengguna yang belum disimpan.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <span className="grid size-12 place-items-center rounded-xl bg-accent">
              <UserRound aria-hidden="true" />
            </span>
            <p className="font-medium break-words">{name || profile.name}</p>
            <p className="text-sm text-muted-foreground break-all">
              {username || profile.username}
            </p>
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
