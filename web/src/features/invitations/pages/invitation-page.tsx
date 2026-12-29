import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { CircleAlert, MailCheck, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  AuthError,
  AuthHeading,
  AuthLayout,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
  useSessionRefresh,
  WorkingButton,
  SignOutButton,
} from '@/features/auth'
import { sessionRoutes, type Session } from '@/features/auth/api/session-state'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { ApiHttpError } from '@/services/api/client'
import {
  clearInvitation,
  decideInvitation,
  invitationAvailable,
  prepareInvitation,
  reviewInvitation,
  type InvitationReview,
} from '../api/invitation-client'
import {
  invitationLinkEvent,
  takeInvitationFragment,
  validInvitationCode,
  type InvitationFragment,
} from '../api/invitation-link'

const readyForReview = (session: Session) =>
  session.state === 'authenticated' ||
  session.state === 'access_required' ||
  session.state === 'team_workspace'

type ReviewState =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'error'; error: unknown }
  | { state: 'ready'; review: InvitationReview }

function isUnavailable(error: unknown) {
  return error instanceof ApiHttpError && [404, 409, 410].includes(error.status)
}

function InvitationLoading() {
  const { t } = useAuthLanguage()
  return (
    <div
      role="status"
      aria-label={t('Checking invitation', 'Memeriksa undangan')}
      className="space-y-4"
    >
      <Skeleton className="mx-auto size-11 rounded-lg" />
      <Skeleton className="h-7 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  )
}

function InvitationUnavailable({ children }: { children: ReactNode }) {
  const { t } = useAuthLanguage()
  return (
    <>
      <div className="flex size-11 items-center justify-center rounded-lg border bg-muted">
        <CircleAlert
          className="size-5 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
      <AuthHeading
        title={t('Invitation unavailable', 'Undangan tidak tersedia')}
        description={t(
          'This invitation cannot be used. Check the code or link with your organization and sign in to the intended account.',
          'Undangan ini tidak dapat digunakan. Periksa kode atau tautan dengan organisasi Anda dan masuk ke akun yang dituju.',
        )}
      />
      {children}
    </>
  )
}

export function InvitationPage() {
  const { t } = useAuthLanguage()
  const options = useAuthOptions()
  const session = useSessionIdentity()
  const navigate = useNavigate()
  const [incoming, setIncoming] = useState<InvitationFragment>()
  const [fragmentRead, setFragmentRead] = useState(false)

  useEffect(() => {
    function receive() {
      const fragment = takeInvitationFragment()
      if (fragment) setIncoming(fragment)
      setFragmentRead(true)
    }
    receive()
    window.addEventListener(invitationLinkEvent, receive)
    return () => window.removeEventListener(invitationLinkEvent, receive)
  }, [])

  const available = invitationAvailable(options.data) && !options.isError
  useEffect(() => {
    if (!options.isPending && !options.isError && !available)
      setIncoming(undefined)
  }, [available, options.isError, options.isPending])

  return (
    <AuthLayout gate>
      {!fragmentRead || options.isPending ? (
        <InvitationLoading />
      ) : options.isError ? (
        <>
          <AuthHeading
            title={t(
              'Cannot check invitation',
              'Tidak dapat memeriksa undangan',
            )}
            description={t(
              'The service is not responding. Try again without sharing your code.',
              'Layanan tidak merespons. Coba lagi tanpa membagikan kode Anda.',
            )}
          />
          <Button
            className="min-h-11 w-full"
            onClick={() => void options.refetch()}
          >
            {t('Try again', 'Coba lagi')}
          </Button>
          <Button
            variant="outline"
            className="min-h-11 w-full"
            onClick={() => {
              setIncoming(undefined)
              void navigate({ to: sessionRoutes[session.state], replace: true })
            }}
          >
            {t('Back', 'Kembali')}
          </Button>
        </>
      ) : !available ? (
        <InvitationUnavailable>
          <Button
            className="min-h-11 w-full"
            onClick={() =>
              void navigate({ to: sessionRoutes[session.state], replace: true })
            }
          >
            {t('Back', 'Kembali')}
          </Button>
        </InvitationUnavailable>
      ) : (
        <InvitationFlow
          incoming={incoming}
          consume={() => setIncoming(undefined)}
        />
      )}
    </AuthLayout>
  )
}

function InvitationFlow({
  incoming,
  consume,
}: {
  incoming: InvitationFragment | undefined
  consume: () => void
}) {
  const { t, language } = useAuthLanguage()
  const descriptor = useApplicationDescriptor()
  const session = useSessionIdentity()
  const refresh = useSessionRefresh()
  const navigate = useNavigate()
  const preparedAction = useAuthAction()
  const decisionAction = useAuthAction()
  const cancelAction = useAuthAction()
  const continuationAction = useAuthAction()
  const [code, setCode] = useState('')
  // A failed transport may be retried only with this in-memory copy; it is
  // cleared on success, cancel, replacement, or route unmount.
  const [retryCode, setRetryCode] = useState<string>()
  const [prepared, setPrepared] = useState(false)
  const [mode, setMode] = useState<
    'entry' | 'prepared' | 'review' | 'unavailable' | 'done'
  >(incoming || !readyForReview(session) ? 'entry' : 'review')
  const [review, setReview] = useState<ReviewState>({ state: 'loading' })
  const [reviewAttempt, setReviewAttempt] = useState(0)
  const [declineOpen, setDeclineOpen] = useState(false)
  const [completed, setCompleted] = useState<'accept' | 'decline' | 'cancel'>()
  const handled = useRef(false)
  const prepareRef = useRef<(code: string) => void>(() => {})
  const busy =
    preparedAction.busy ||
    decisionAction.busy ||
    cancelAction.busy ||
    continuationAction.busy

  async function continueAfterPrepare(next: Session) {
    if (next.state === 'guest') {
      setMode('prepared')
      return
    }
    if (readyForReview(next)) {
      setReview({ state: 'loading' })
      setReviewAttempt((value) => value + 1)
      setMode('review')
      return
    }
    await navigate({
      to: sessionRoutes[next.state],
      search: { invitation: 'continue' },
      replace: true,
    })
  }

  function prepare(value: string) {
    if (!validInvitationCode(value) || busy) return
    setCode('')
    setRetryCode(value)
    setPrepared(false)
    setMode('entry')
    setReview({ state: 'loading' })
    preparedAction.clear()
    void preparedAction.run(async () => {
      await prepareInvitation(value)
      setRetryCode(undefined)
      setPrepared(true)
      // The generic prepare acknowledgement does not establish validity.
      const next = await refresh()
      await continueAfterPrepare(next)
    })
  }
  prepareRef.current = prepare

  useEffect(() => {
    if (!incoming) {
      handled.current = false
      return
    }
    if (handled.current || busy) return
    handled.current = true
    consume()
    if (incoming.kind === 'invalid') {
      setCode('')
      setRetryCode(undefined)
      setReview({ state: 'unavailable' })
      setMode('unavailable')
      return
    }
    prepareRef.current(incoming.code)
  }, [incoming, consume, busy])

  useEffect(() => {
    if (incoming || mode !== 'review' || !readyForReview(session)) return
    const controller = new AbortController()
    setReview({ state: 'loading' })
    void reviewInvitation(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted)
          setReview({ state: 'ready', review: value })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (isUnavailable(error)) setReview({ state: 'unavailable' })
        else setReview({ state: 'error', error })
      },
    )
    return () => controller.abort()
    // Session boundary remounts children on an identity/capability change.
  }, [incoming, mode, reviewAttempt, session.state, session.user?.id])

  async function finish() {
    const next = await refresh()
    await navigate({
      to: sessionRoutes[next.state],
      replace: true,
    })
  }

  function cancel() {
    if (busy) return
    setCode('')
    setRetryCode(undefined)
    setPrepared(false)
    void cancelAction.run(async () => {
      await clearInvitation()
      setCompleted('cancel')
      setMode('done')
      await finish()
    })
  }

  function decide(decision: 'accept' | 'decline') {
    if (review.state !== 'ready' || !readyForReview(session) || busy) return
    const { version } = review.review
    void decisionAction.run(
      async () => {
        await decideInvitation(decision, version)
        setReview({ state: 'unavailable' })
        setDeclineOpen(false)
        setCompleted(decision)
        setMode('done')
        // The server, not the offered role or frontend, resolves the next gate.
        await finish()
      },
      (error) => {
        if (isUnavailable(error)) {
          setReview({ state: 'unavailable' })
          setDeclineOpen(false)
          setMode('unavailable')
        }
      },
    )
  }

  function changeCode() {
    if (busy) return
    setCode('')
    setRetryCode(undefined)
    setPrepared(false)
    setReview({ state: 'loading' })
    preparedAction.clear()
    decisionAction.clear()
    setMode('entry')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (validInvitationCode(code)) prepare(code)
  }

  const cancelButton = (
    <WorkingButton
      variant="outline"
      busy={cancelAction.busy}
      disabled={busy}
      className="min-h-11 w-full whitespace-normal"
      onClick={cancel}
    >
      {t('Cancel', 'Batal')}
    </WorkingButton>
  )

  if (mode === 'done')
    return (
      <>
        <div className="flex size-11 items-center justify-center rounded-lg border bg-muted">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </div>
        <AuthHeading
          title={
            completed === 'accept'
              ? t('Invitation accepted', 'Undangan diterima')
              : completed === 'decline'
                ? t('Invitation declined', 'Undangan ditolak')
                : t('Invitation closed', 'Undangan ditutup')
          }
          description={t(
            'Checking your current account access.',
            'Memeriksa akses akun Anda saat ini.',
          )}
        />
        <AuthError
          error={
            decisionAction.error ||
            cancelAction.error ||
            continuationAction.error
          }
        />
        <WorkingButton
          busy={busy}
          className="min-h-11 w-full"
          onClick={() => void continuationAction.run(finish)}
        >
          {t('Continue', 'Lanjutkan')}
        </WorkingButton>
      </>
    )

  if (incoming || preparedAction.busy) return <InvitationLoading />

  if (mode === 'prepared' && session.state === 'guest')
    return (
      <>
        <AuthHeading
          title={t('Continue with your account', 'Lanjutkan dengan akun Anda')}
          description={t(
            'Sign in to an existing account or create an account if the invitation allows it.',
            'Masuk dengan akun yang sudah ada atau buat akun jika undangan mengizinkan.',
          )}
        />
        <Alert>
          <ShieldCheck aria-hidden="true" />
          <AlertTitle>
            {t(
              'Identity verification required',
              'Verifikasi identitas diperlukan',
            )}
          </AlertTitle>
          <AlertDescription>
            {t(
              'We will check the invitation against your verified account. No access is granted yet.',
              'Kami akan memeriksa undangan terhadap akun terverifikasi Anda. Belum ada akses yang diberikan.',
            )}
          </AlertDescription>
        </Alert>
        <Button className="w-full min-h-11" asChild>
          <Link to="/login" search={{ invitation: 'continue' }}>
            {t('Sign in', 'Masuk')}
          </Link>
        </Button>
        <Button className="w-full min-h-11" variant="outline" asChild>
          <Link to="/register" search={{ invitation: 'continue' }}>
            {t('Create an account', 'Buat akun')}
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
          <span>
            {t('Do not want to continue?', 'Tidak ingin melanjutkan?')}
          </span>
          <WorkingButton
            variant="ghost"
            busy={cancelAction.busy}
            disabled={busy}
            className="min-h-11 shrink-0"
            onClick={cancel}
          >
            {t('Cancel invitation', 'Batalkan undangan')}
          </WorkingButton>
        </div>
        <AuthError error={cancelAction.error} />
      </>
    )

  if (mode === 'review' && readyForReview(session)) {
    if (review.state === 'loading') return <InvitationLoading />
    if (review.state === 'ready') {
      const details = review.review
      const expires = new Intl.DateTimeFormat(
        language === 'id' ? 'id-ID' : 'en-US',
        {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: descriptor.data?.default_timezone ?? 'UTC',
        },
      ).format(new Date(details.expires_at))
      return (
        <>
          <div className="flex size-11 items-center justify-center rounded-lg border bg-primary/10 text-primary">
            <MailCheck className="size-5" aria-hidden="true" />
          </div>
          <AuthHeading
            title={t('Review invitation', 'Tinjau undangan')}
            description={t(
              'Review the offered access before choosing whether to accept.',
              'Tinjau akses yang ditawarkan sebelum memilih untuk menerima.',
            )}
          />
          <dl className="space-y-3 rounded-lg border p-4 text-sm">
            <div className="min-w-0 space-y-1">
              <dt className="text-muted-foreground">
                {t('Access to', 'Akses ke')}
              </dt>
              <dd className="font-semibold [overflow-wrap:anywhere]">
                {details.scope === 'team'
                  ? details.team_name
                  : t('Application', 'Aplikasi')}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-muted-foreground">
                {t('Offered role', 'Peran yang ditawarkan')}
              </dt>
              <dd className="font-semibold [overflow-wrap:anywhere]">
                {details.role_name}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-muted-foreground">
                {t('Expires', 'Berakhir')}
              </dt>
              <dd>{expires}</dd>
            </div>
          </dl>
          <Alert>
            <ShieldCheck aria-hidden="true" />
            <AlertTitle>{t('You decide', 'Anda yang menentukan')}</AlertTitle>
            <AlertDescription>
              {t(
                'Access is not granted until you explicitly accept this invitation.',
                'Akses tidak diberikan sebelum Anda secara eksplisit menerima undangan ini.',
              )}
            </AlertDescription>
          </Alert>
          <AuthError error={decisionAction.error || cancelAction.error} />
          <WorkingButton
            busy={decisionAction.busy}
            disabled={busy}
            className="min-h-11 w-full whitespace-normal"
            onClick={() => decide('accept')}
          >
            {t('Accept invitation', 'Terima undangan')}
          </WorkingButton>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              variant="outline"
              disabled={busy}
              className="min-h-11 whitespace-normal text-destructive"
              onClick={() => setDeclineOpen(true)}
            >
              {t('Decline invitation', 'Tolak undangan')}
            </Button>
            {cancelButton}
          </div>
          <AlertDialog
            open={declineOpen}
            onOpenChange={(open) => !busy && setDeclineOpen(open)}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('Decline invitation?', 'Tolak undangan?')}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t(
                    'This invitation will no longer be usable. No access will be granted.',
                    'Undangan ini tidak dapat digunakan kembali. Tidak ada akses yang diberikan.',
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AuthError error={decisionAction.error} />
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>
                  {t('Keep invitation', 'Simpan undangan')}
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={busy}
                  className="min-h-11"
                  onClick={(event) => {
                    event.preventDefault()
                    decide('decline')
                  }}
                >
                  {t('Decline invitation', 'Tolak undangan')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )
    }
    if (review.state === 'error') {
      const interruptedGate =
        review.error instanceof ApiHttpError &&
        [401, 403].includes(review.error.status)
      return (
        <>
          <AuthHeading
            title={t(
              'Cannot review invitation',
              'Tidak dapat meninjau undangan',
            )}
            description={t(
              'Check your session or try again.',
              'Periksa sesi Anda atau coba lagi.',
            )}
          />
          <AuthError error={review.error} />
          <WorkingButton
            busy={continuationAction.busy}
            disabled={busy}
            className="min-h-11 w-full"
            onClick={() =>
              interruptedGate
                ? void continuationAction.run(async () => {
                    const next = await refresh()
                    await continueAfterPrepare(next)
                  })
                : setReviewAttempt((value) => value + 1)
            }
          >
            {t('Try again', 'Coba lagi')}
          </WorkingButton>
          {cancelButton}
          <AuthError error={cancelAction.error || continuationAction.error} />
        </>
      )
    }
  }

  if (
    mode === 'unavailable' ||
    (mode === 'review' && review.state === 'unavailable')
  )
    return (
      <InvitationUnavailable>
        <Button
          className="min-h-11 w-full"
          disabled={busy}
          onClick={changeCode}
        >
          {t('Enter another code', 'Masukkan kode lain')}
        </Button>
        {session.user && (
          <div className="space-y-1 border-t pt-3 text-sm">
            <p className="text-muted-foreground">
              {t(
                'Using a different account? Sign out and open the original link or enter the code again.',
                'Menggunakan akun lain? Keluar dan buka tautan asli atau masukkan kode kembali.',
              )}
            </p>
            <SignOutButton variant="outline" />
          </div>
        )}
        {cancelButton}
        <AuthError error={cancelAction.error} />
      </InvitationUnavailable>
    )

  return (
    <>
      <div className="flex size-11 items-center justify-center rounded-lg border bg-muted">
        <MailCheck className="size-5" aria-hidden="true" />
      </div>
      <AuthHeading
        title={t('Enter invitation code', 'Masukkan kode undangan')}
        description={t(
          'Paste the invitation code shared by your organization. You can also open the link from your email.',
          'Tempel kode undangan yang dibagikan organisasi Anda. Anda juga dapat membuka tautan dari email.',
        )}
      />
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-2">
          <Label htmlFor="invitation-code">
            {t('Invitation code', 'Kode undangan')}
          </Label>
          <Input
            id="invitation-code"
            type="password"
            placeholder={t('Paste invitation code', 'Tempel kode undangan')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            value={code}
            onChange={(event) => {
              setCode(event.target.value.trim())
              setRetryCode(undefined)
              setPrepared(false)
              preparedAction.clear()
            }}
            disabled={busy}
            className="min-h-11"
            aria-describedby="invitation-code-help"
          />
          <p
            id="invitation-code-help"
            className="text-sm text-muted-foreground"
          >
            {t(
              'Paste the complete code. It is case-sensitive.',
              'Tempel seluruh kode. Huruf besar dan kecil berbeda.',
            )}
          </p>
        </div>
        <AuthError
          error={
            preparedAction.error ||
            cancelAction.error ||
            continuationAction.error
          }
        />
        {prepared && preparedAction.error ? (
          <WorkingButton
            type="button"
            busy={continuationAction.busy}
            disabled={busy}
            className="min-h-11 w-full"
            onClick={() =>
              void continuationAction.run(async () => {
                const next = await refresh()
                await continueAfterPrepare(next)
              })
            }
          >
            {t('Continue', 'Lanjutkan')}
          </WorkingButton>
        ) : retryCode && preparedAction.error ? (
          <WorkingButton
            type="button"
            busy={preparedAction.busy}
            disabled={busy}
            className="min-h-11 w-full"
            onClick={() => prepare(retryCode)}
          >
            {t('Try again', 'Coba lagi')}
          </WorkingButton>
        ) : (
          <WorkingButton
            type="submit"
            busy={preparedAction.busy}
            disabled={!validInvitationCode(code) || busy}
            className="min-h-11 w-full"
          >
            {t('Continue', 'Lanjutkan')}
          </WorkingButton>
        )}
      </form>
      {session.state === 'guest' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm text-muted-foreground">
          <span>{t('Already have an account?', 'Sudah punya akun?')}</span>
          <WorkingButton
            variant="ghost"
            className="min-h-11 shrink-0"
            busy={cancelAction.busy}
            disabled={busy}
            onClick={cancel}
          >
            {t('Sign in', 'Masuk')}
          </WorkingButton>
        </div>
      ) : (
        cancelButton
      )}
    </>
  )
}
