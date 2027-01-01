import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionLabels,
  pageActionState,
  pageActionDetail,
} from '@/components/shared/page-action-dock-state'
import { usePasskeySupport } from '@/features/auth/api/use-passkey-support'
import { AccountFactorProof } from '../components/account-factor-proof'
import {
  resolveAccountProofMethod,
  isAccountPasswordProofError,
  type AccountProofMethod,
} from '../components/account-factor-proof-state'
import { useState, useRef, useEffect, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import './account-presentation.css'
import {
  profileUsernameLabel,
  validPolicyUsername,
} from '../api/username-policy'
import { blocksAccountDraftNavigation } from '../components/account-draft-navigation'
import {
  Link,
  useNavigate,
  useSearch,
  useBlocker,
} from '@tanstack/react-router'
import { Mail, Pencil } from 'lucide-react'
import {
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
  confirmPassword,
  useAuthOptions,
  verifyPasskey,
  PasskeyErrorNotice,
} from '@/features/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertAction,
} from '@/components/ui/alert'
import { VerifiedEmailMark } from '@/components/shared/verified-email-mark'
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
import { AccountAccessSection } from '../components/account-access-section'
import {
  useAccountProfile,
  useAccountSecurity,
  useAccountPasskeys,
  useAccountPreferences,
} from '../api/account-queries'
import { commitOwnProfilePresentation } from '../api/profile-presentation'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '../../auth/api/session-state'
import {
  updateProfile,
  resendPendingEmail,
  cancelPendingEmail,
} from '../api/account-client'
import type { AccountProfile } from '@/services/api/generated/accountProfile'
import type { AccountProfileCoverTemplate } from '@/services/api/generated/accountProfileCoverTemplate'
import {
  ProfileCover,
  ProfileCoverEditor,
} from '../components/profile-cover-editor'
import { OwnAvatar } from '../components/own-avatar'
import { ProfileAvatarEditor } from '../components/profile-avatar-editor'
import { avatarDraftDirty } from '../components/avatar-state'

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
  const devicePasskeysSupported = usePasskeySupport(
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const passkeys = useAccountPasskeys(
    id,
    !options.isError && options.data?.passkeys_enabled === true,
  )
  const prefs = useAccountPreferences(id)
  return {
    profile,
    passwordEnabled: security.data?.password_enabled === true,
    passkeyEligible:
      !options.isError &&
      options.data?.passkeys_enabled === true &&
      !passkeys.isError &&
      !!passkeys.data?.passkeys.length &&
      devicePasskeysSupported,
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
              'Your email address has been verified. Manage your address in Edit profile.',
              'Alamat email Anda telah terverifikasi. Kelola alamat di Edit profil.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {!ctx.profile.data || ctx.profile.isError ? (
        <AccountPending
          variant="profile"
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
      <AccountAccessSection
        timezone={ctx.timezone}
        denied={
          ctx.profile.error instanceof ApiHttpError &&
          [401, 403].includes(ctx.profile.error.status)
        }
      />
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
  const [preferredProof, setPreferredProof] =
    useState<AccountProofMethod>('password')
  const proofMethod = resolveAccountProofMethod(
    preferredProof,
    passwordEnabled,
    passkeyEligible,
  )
  const invalidProof =
    proof &&
    proofMethod === 'password' &&
    isAccountPasswordProofError(action.error)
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
  const usernameLabel = profileUsernameLabel(profile.username)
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
      setPreferredProof('password')
      setProof(false)
      action.clear()
    }
  }
  function submit(method?: 'password' | 'passkey') {
    if (
      !operation ||
      (proof && (!method || (method === 'password' && !password)))
    )
      return
    const current = operation
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (method === 'password') await confirmPassword(password)
        if (current === 'resend') await resendPendingEmail()
        else await cancelPendingEmail()
        setOperation(null)
        setPassword('')
        setPreferredProof('password')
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
    <div className="space-y-4 min-w-0">
      <Card className="gap-0 py-0 shadow-sm">
        <ProfileCover cover={profile.cover} className="h-28 sm:h-44" />
        <div className="relative">
          <div className="account-profile-identity grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-y-4 px-4 pb-5 sm:px-7 sm:pb-6">
            <OwnAvatar
              name={profile.name}
              revision={profile.avatar.custom ? profile.avatar.revision : null}
              fallbackClassName="text-xl sm:text-2xl"
              className="-mt-8 sm:-mt-11 size-19 sm:size-25 border-4 border-card shadow-lg"
            />
            <div className="min-w-0 pt-3 sm:pt-4 space-y-1">
              <div className="flex items-center gap-1.5">
                <h2 className="account-profile-name min-w-0 text-xl sm:text-[1.625rem] font-semibold leading-tight tracking-tight break-words">
                  {profile.name}
                </h2>
                {profile.email_verified && (
                  <VerifiedEmailMark
                    profile
                    label={t('Email verified', 'Email terverifikasi')}
                  />
                )}
              </div>
              {usernameLabel && (
                <p className="text-xs sm:text-sm font-mono text-muted-foreground break-all">
                  {usernameLabel}
                </p>
              )}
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
          <AlertAction className="static grid w-full grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:flex lg:w-auto lg:shrink-0">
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
          <PasskeyErrorNotice
            error={
              invalidProof ||
              (proof &&
                action.error instanceof ApiHttpError &&
                action.error.status === 423)
                ? null
                : action.error
            }
          />
          {proof && (
            <AccountFactorProof
              passwordAvailable={passwordEnabled}
              passkeyAvailable={passkeyEligible}
              method={proofMethod}
              onMethodChange={(method) => {
                setPreferredProof(method)
                setPassword('')
                action.clear()
              }}
              password={password}
              onPasswordChange={(value) => {
                setPassword(value)
                action.clear()
              }}
              passwordId="pending-email-proof"
              passwordError={
                invalidProof
                  ? t(
                      'Current password is incorrect.',
                      'Kata sandi saat ini salah.',
                    )
                  : undefined
              }
              busy={action.busy}
            />
          )}
          <AlertDialogFooter className="account-action-row">
            <AlertDialogCancel disabled={action.busy}>
              {t('Back', 'Kembali')}
            </AlertDialogCancel>
            {(!proof || proofMethod) && (
              <WorkingButton
                busy={action.busy}
                variant={operation === 'cancel' ? 'destructive' : 'default'}
                className="min-h-11"
                disabled={proof && proofMethod === 'password' && !password}
                onClick={() =>
                  submit(proof ? (proofMethod ?? undefined) : undefined)
                }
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
      back={{
        to: '/account/profile',
        label: t('Back to profile', 'Kembali ke profil'),
      }}
      title={t('Edit profile', 'Edit profil')}
      description={t(
        'Update your name, username or request a change to your verified email.',
        'Perbarui nama, nama pengguna, atau ajukan perubahan email terverifikasi.',
      )}
    >
      <div>
        <h2 className="text-xl font-semibold">
          {t('Edit profile', 'Edit profil')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            'Update your personal information, profile photo and cover.',
            'Perbarui informasi pribadi, foto profil, dan sampul.',
          )}
        </p>
      </div>
      {!ctx.profile.data || ctx.profile.isError ? (
        <AccountPending
          variant="profile-edit"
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
  const client = useQueryClient()
  const session = useSessionIdentity()
  const action = useAuthAction()
  const [name, setName] = useState(profile.name)
  const [username, setUsername] = useState(profile.username)
  const [email, setEmail] = useState(profile.pending_email ?? profile.email)
  const [template, setTemplate] = useState<AccountProfileCoverTemplate>(
    profile.cover.template,
  )
  const [draftImage, setDraftImage] = useState<string | null>()
  const [avatarDraft, setAvatarDraft] = useState<string | null>()
  const [avatarEditing, setAvatarEditing] = useState(false)
  const [initialAvatarRevision] = useState(profile.avatar.revision)
  const [initialCoverRevision] = useState(profile.cover.revision)
  const avatarDirty = avatarDraftDirty(profile.avatar, avatarDraft)
  const avatarRejected =
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    action.error.validationFields.some((field) => field.startsWith('avatar'))
  const avatarUnavailable =
    typeof avatarDraft === 'string' && !profile.avatar.upload_available

  const coverDirty =
    draftImage !== undefined &&
    (draftImage !== null ||
      profile.cover.custom ||
      template !== profile.cover.template)
  const completedRef = useRef(false)
  const [completed, setCompleted] = useState(false)
  const [submittedConflict, setCoverConflict] = useState(false)
  const coverConflict =
    !completed &&
    (submittedConflict ||
      (avatarDirty && initialAvatarRevision !== profile.avatar.revision) ||
      (coverDirty && initialCoverRevision !== profile.cover.revision))

  const coverRejected =
    action.error instanceof ApiHttpError &&
    action.error.status === 422 &&
    action.error.validationFields.some((field) => field.startsWith('cover'))

  const usernameRejected =
    action.error instanceof ApiHttpError &&
    action.error.validationFields.includes('username')
  const usernameInvalid =
    username !== profile.username &&
    (!profile.username_policy.allow_username_edit ||
      !validPolicyUsername(username, profile.username_policy))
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
  const [preferredProof, setPreferredProof] =
    useState<AccountProofMethod>('password')
  const proofMethod = resolveAccountProofMethod(
    preferredProof,
    passwordEnabled,
    passkeyEligible,
  )
  const [proof, setProof] = useState(false)
  const invalidProof =
    proof &&
    proofMethod === 'password' &&
    isAccountPasswordProofError(action.error)
  const dirty =
    name !== profile.name ||
    username !== profile.username ||
    email !== (profile.pending_email ?? profile.email) ||
    coverDirty ||
    avatarDirty
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      blocksAccountDraftNavigation(
        (dirty || avatarEditing) && !completedRef.current,
        current.fullPath,
        next.fullPath,
      ),
    enableBeforeUnload: () => (dirty || avatarEditing) && !completedRef.current,
    withResolver: true,
  })
  function markCompleted(value: boolean) {
    completedRef.current = value
    setCompleted(value)
  }
  function submit(method?: 'password' | 'passkey') {
    if (
      !dirty ||
      coverConflict ||
      avatarUnavailable ||
      !name.trim() ||
      nameRejected ||
      usernameInvalid ||
      usernameRejected ||
      emailInvalid ||
      emailRejected ||
      (proof && (!method || (method === 'password' && !password)))
    )
      return
    void action.run(
      async () => {
        if (method === 'passkey') await verifyPasskey('confirm')
        else if (method === 'password') await confirmPassword(password)
        const next = await updateProfile({
          name: name.trim(),
          username: username.toLowerCase(),
          email: email.trim(),
          ...(coverDirty && draftImage !== undefined
            ? {
                cover: {
                  template,
                  image: draftImage,
                  expected_revision: initialCoverRevision,
                },
              }
            : {}),
          ...(avatarDirty && avatarDraft !== undefined
            ? {
                avatar: {
                  image: avatarDraft,
                  expected_revision: initialAvatarRevision,
                },
              }
            : {}),
        })
        markCompleted(true)
        setPassword('')
        let retained = await commitOwnProfilePresentation(client, session, next)
        // If an authoritative session check is already active, let it finish.
        // An own-profile receipt must not replace or cancel that check.
        const checking = client.getQueryCache().find({
          queryKey: sessionKey,
          exact: true,
        })
        if (!retained && checking?.state.fetchStatus === 'fetching') {
          try {
            await checking.promise
            retained = await commitOwnProfilePresentation(client, session, next)
          } catch {
            markCompleted(false)
            return
          }
        }
        if (!retained) {
          // A concurrent session/account change is not a presentation update.
          // Retain the existing strong reconciliation for that exceptional case.
          if (
            authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
            authBoundaryIdentity(session)
          ) {
            markCompleted(false)
            return
          }
          try {
            const verified = await refresh()
            if (
              verified.user?.id !== next.id ||
              (verified.state !== 'authenticated' &&
                verified.state !== 'team_workspace')
            ) {
              markCompleted(false)
              return
            }
          } catch {
            // The mutation is already committed; the session boundary owns
            // recovery and we must not report a false 'save failed'.
            markCompleted(false)
            return
          }
        }
        await navigate({ to: '/account/profile', ignoreBlocker: true })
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
      },
      (error) => {
        if (error instanceof ApiHttpError && error.status === 409) {
          setCoverConflict(true)
        } else if (error instanceof ApiHttpError && error.status === 423) {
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
          ([401, 403, 409, 423].includes(error.status) ||
            isAccountPasswordProofError(error) ||
            (error.status === 422 &&
              error.validationFields.some(
                (field) =>
                  field.startsWith('cover') || field.startsWith('avatar'),
              )))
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
  const dockState = pageActionState({
    dirty,
    busy: action.busy || avatarEditing || proof,
    conflict: coverConflict,
    valid:
      !!name.trim() &&
      !nameRejected &&
      !avatarUnavailable &&
      !usernameInvalid &&
      !usernameRejected &&
      !emailInvalid &&
      !emailRejected,
  })
  return (
    <PageActionLayout
      className="space-y-4 min-w-0"
      dirty={dirty}
      busy={action.busy || avatarEditing || proof}
      conflict={coverConflict}
      valid={
        !!name.trim() &&
        !nameRejected &&
        !avatarUnavailable &&
        !usernameInvalid &&
        !usernameRejected &&
        !emailInvalid &&
        !emailRejected
      }
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('Profile changes', 'Perubahan profil')}
          state={dockState}
          detail={pageActionDetail(t, dockState)}
        />
      }
      right={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={action.busy}
            onClick={() => void navigate({ to: '/account/profile' })}
          >
            {t('Cancel', 'Batal')}
          </Button>
          {(!proof || proofMethod) && (
            <WorkingButton
              type="submit"
              form="profile-edit-form"
              busy={action.busy}
              disabled={
                !dirty ||
                coverConflict ||
                avatarUnavailable ||
                !name.trim() ||
                nameRejected ||
                usernameInvalid ||
                usernameRejected ||
                emailInvalid ||
                emailRejected ||
                (proof && proofMethod === 'password' && !password)
              }
            >
              {t('Save changes', 'Simpan perubahan')}
            </WorkingButton>
          )}
        </>
      }
    >
      <form
        ref={formRef}
        id="profile-edit-form"
        className="space-y-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          submit(proof ? (proofMethod ?? undefined) : undefined)
        }}
      >
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <Card className="account-form-panel min-w-0">
            <CardHeader>
              <CardTitle>
                {t('Personal information', 'Informasi pribadi')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <PasskeyErrorNotice
                error={
                  !fieldOnly &&
                  !invalidProof &&
                  action.error instanceof ApiHttpError &&
                  [401, 403].includes(action.error.status)
                    ? action.error
                    : null
                }
              />
              <div className="grid gap-4">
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
                    maxLength={Math.max(
                      profile.username.length,
                      profile.username_policy.username_max_length,
                    )}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value.toLowerCase())
                      action.clear()
                    }}
                    required
                    disabled={
                      action.busy ||
                      !profile.username_policy.allow_username_edit
                    }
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
                      : !profile.username_policy.allow_username_edit
                        ? t(
                            'Username changes are disabled.',
                            'Perubahan nama pengguna dinonaktifkan.',
                          )
                        : profile.username_policy.username_min_length +
                          '–' +
                          profile.username_policy.username_max_length +
                          ' ' +
                          t(
                            'characters. Start with a letter or number. Allowed separators: ',
                            'karakter. Mulai dengan huruf atau angka. Pemisah yang diizinkan: ',
                          ) +
                          (profile.username_policy.username_allowed_separators
                            .map((x) =>
                              x === 'dot'
                                ? '.'
                                : x === 'underscore'
                                  ? '_'
                                  : '-',
                            )
                            .join(' ') || t('None', 'Tidak ada'))}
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
                {email === profile.email && (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Changing your email requires identity confirmation and verification.',
                      'Perubahan email memerlukan konfirmasi identitas dan verifikasi.',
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
              {proof && (
                <AccountFactorProof
                  passwordAvailable={passwordEnabled}
                  passkeyAvailable={passkeyEligible}
                  method={proofMethod}
                  onMethodChange={(method) => {
                    setPreferredProof(method)
                    setPassword('')
                    action.clear()
                  }}
                  password={password}
                  onPasswordChange={(value) => {
                    setPassword(value)
                    action.clear()
                  }}
                  passwordId="profile-proof"
                  passwordError={
                    invalidProof
                      ? t(
                          'Current password is incorrect.',
                          'Kata sandi saat ini salah.',
                        )
                      : undefined
                  }
                  busy={action.busy}
                />
              )}
            </CardContent>
          </Card>
          <Card className="account-form-panel min-w-0">
            <CardHeader>
              <CardTitle>{t('Cover & avatar', 'Sampul & avatar')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border">
                <ProfileCover
                  cover={profile.cover}
                  template={template}
                  draftImage={draftImage}
                  className="h-24 sm:h-28 rounded-t-lg"
                />
                <ProfileAvatarEditor
                  avatar={profile.avatar}
                  name={name || profile.name}
                  draft={avatarDraft}
                  disabled={action.busy || coverConflict}
                  onDialogActive={setAvatarEditing}
                  onChange={(next) => {
                    setAvatarDraft(next)
                    action.clear()
                  }}
                  error={
                    avatarUnavailable
                      ? t(
                          'Photo upload is unavailable. Remove the draft photo or cancel.',
                          'Unggahan foto tidak tersedia. Hapus draf foto atau batalkan.',
                        )
                      : avatarRejected
                        ? t(
                            'The photo could not be saved. Choose another image.',
                            'Foto gagal disimpan. Pilih gambar lain.',
                          )
                        : undefined
                  }
                />
              </div>
              <ProfileCoverEditor
                cover={profile.cover}
                template={template}
                draftImage={draftImage}
                onChange={(nextTemplate, nextImage) => {
                  setTemplate(nextTemplate)
                  setDraftImage(nextImage)
                  if (!coverConflict) action.clear()
                }}
                disabled={action.busy || coverConflict}
                error={
                  coverConflict
                    ? t(
                        'Saved profile media changed. Reopen the editor before saving again.',
                        'Media profil tersimpan berubah. Buka ulang editor sebelum menyimpan.',
                      )
                    : coverRejected
                      ? t(
                          'The cover could not be saved. Try a different image or template.',
                          'Sampul gagal disimpan. Coba gambar atau templat lain.',
                        )
                      : undefined
                }
              />
            </CardContent>
          </Card>
        </div>
      </form>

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
    </PageActionLayout>
  )
}
