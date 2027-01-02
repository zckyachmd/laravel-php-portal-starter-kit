import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import { CircleAlert, Info, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthScreenLoading } from '@/components/shared/auth-screen-loading'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useIsMobile } from '@/hooks/use-mobile'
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
  BackAction,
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
  shouldRedirectBareInvitation,
  validateInvitationContinuation,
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

function InvitationCodeHelp({ description }: { description: string }) {
  const { t } = useAuthLanguage()
  const mobile = useIsMobile()
  const trigger = (
    <Button
      type="button"
      variant="text"
      size="icon"
      className="size-11 shrink-0 -my-2 -ml-4 justify-end pr-1 text-muted-foreground sm:size-7 sm:my-0 sm:-ml-1"
      aria-label={t('Invitation code help', 'Bantuan kode undangan')}
    >
      <Info className="size-4" aria-hidden="true" />
    </Button>
  )
  return mobile ? (
    <Popover modal>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        role="tooltip"
        side="bottom"
        collisionPadding={12}
        className="w-auto max-w-[min(20rem,calc(100vw-2rem))] bg-foreground p-2.5 text-xs text-background"
      >
        {description}
      </PopoverContent>
    </Popover>
  ) : (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent side="bottom" collisionPadding={12}>
          {description}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function InvitationLoading() {
  const { t } = useAuthLanguage()
  return (
    <AuthScreenLoading label={t('Checking invitation', 'Memeriksa undangan')} />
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
        title={t('Code unavailable', 'Kode tidak tersedia')}
        description={t(
          'This code cannot be used. Check the code or ask your organization for a new one.',
          'Kode ini tidak dapat digunakan. Periksa kode atau minta kode baru kepada organisasi Anda.',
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
  const [explicitLink, setExplicitLink] = useState(false)
  const { search } = useLocation()
  const continuation =
    validateInvitationContinuation(search).invitation === 'continue'

  useEffect(() => {
    function receive() {
      const fragment = takeInvitationFragment()
      if (fragment) {
        setExplicitLink(true)
        setIncoming(fragment)
      }
      setFragmentRead(true)
    }
    receive()
    window.addEventListener(invitationLinkEvent, receive)
    return () => window.removeEventListener(invitationLinkEvent, receive)
  }, [])

  const available = invitationAvailable(options.data) && !options.isError
  if (!options.isPending && !options.isError && !available && incoming)
    setIncoming(undefined)

  const redirectBare = shouldRedirectBareInvitation(
    session.state,
    fragmentRead,
    explicitLink || continuation,
  )

  return (
    <AuthLayout gate>
      {redirectBare ? (
        <>
          <Navigate to={sessionRoutes[session.state]} replace />
          <InvitationLoading />
        </>
      ) : !fragmentRead || options.isPending ? (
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

type AccountInvitationPresentation = {
  onDismiss: () => void
  trigger: RefObject<HTMLButtonElement | null>
  timezone: string
}

export function AccountInvitationDialog(
  presentation: AccountInvitationPresentation,
) {
  return (
    <InvitationFlow
      incoming={undefined}
      consume={() => {}}
      account={presentation}
    />
  )
}

function InvitationFlow({
  incoming,
  consume,
  account,
}: {
  account?: AccountInvitationPresentation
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
  const formId = useId()
  const codeHelp = t(
    'Paste the complete code. It is case-sensitive.',
    'Tempel seluruh kode. Huruf besar dan kecil berbeda.',
  )
  const [code, setCode] = useState('')
  // A failed transport may be retried only with this in-memory copy; it is
  // cleared on success, cancel, replacement, or route unmount.
  const [retryCode, setRetryCode] = useState<string>()
  const [prepared, setPrepared] = useState(false)
  const [mode, setMode] = useState<
    'entry' | 'prepared' | 'review' | 'unavailable' | 'done'
  >(account || incoming || !readyForReview(session) ? 'entry' : 'review')
  const [reviewAttempt, setReviewAttempt] = useState(0)
  const reviewRequestKey =
    !incoming && mode === 'review' && readyForReview(session)
      ? `${session.state}:${session.user?.id ?? ''}:${reviewAttempt}`
      : undefined
  const [reviewResult, setReviewResult] = useState<{
    key: typeof reviewRequestKey
    value: ReviewState
  }>({ key: reviewRequestKey, value: { state: 'loading' } })
  // A result belongs only to the request scope which created it. A new scope
  // starts loading immediately, even before the previous effect is aborted.
  const review: ReviewState =
    reviewResult.key === reviewRequestKey
      ? reviewResult.value
      : { state: 'loading' }
  function setReview(value: ReviewState) {
    setReviewResult({ key: reviewRequestKey, value })
  }
  const [declineOpen, setDeclineOpen] = useState(false)
  const [completed, setCompleted] = useState<'accept' | 'decline' | 'cancel'>()
  const completedKind = useRef<'personal' | 'join_code'>('personal')
  const handled = useRef(false)
  const busy =
    preparedAction.busy ||
    decisionAction.busy ||
    cancelAction.busy ||
    continuationAction.busy

  async function continueAfterPrepare(next: Session) {
    if (account && next.state === 'access_required') {
      await navigate({
        to: '/invitation',
        search: { invitation: 'continue' },
        replace: true,
      })
      return
    }
    if (next.state === 'guest') {
      setMode('prepared')
      return
    }
    if (readyForReview(next)) {
      if (!account)
        await navigate({
          to: '/invitation',
          search: { invitation: 'continue' },
          replace: true,
        })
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
    void preparedAction.run(
      async () => {
        await prepareInvitation(value)
        setRetryCode(undefined)
        setPrepared(true)
        // The generic prepare acknowledgement does not establish validity.
        const next = account ? session : await refresh()
        await continueAfterPrepare(next)
      },
      (error) => {
        if (
          account &&
          error instanceof ApiHttpError &&
          [401, 403].includes(error.status)
        ) {
          setCode('')
          setRetryCode(undefined)
        }
      },
    )
  }
  const receiveIncoming = useEffectEvent((fragment: InvitationFragment) => {
    consume()
    if (fragment.kind === 'invalid') {
      setCode('')
      setRetryCode(undefined)
      setReview({ state: 'unavailable' })
      setMode('unavailable')
      return
    }
    prepare(fragment.code)
  })

  useEffect(() => {
    if (!incoming) {
      handled.current = false
      return
    }
    if (handled.current || busy) return
    handled.current = true
    receiveIncoming(incoming)
  }, [incoming, busy])

  useEffect(() => {
    if (!reviewRequestKey) return
    const controller = new AbortController()
    void reviewInvitation(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted)
          setReviewResult({
            key: reviewRequestKey,
            value: { state: 'ready', review: value },
          })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        setReviewResult({
          key: reviewRequestKey,
          value: isUnavailable(error)
            ? { state: 'unavailable' }
            : { state: 'error', error },
        })
      },
    )
    return () => controller.abort()
  }, [reviewRequestKey])

  async function finish(outcome?: 'accept' | 'decline' | 'cancel') {
    const next = await refresh()
    if (
      account &&
      next.user?.id === session.user?.id &&
      (next.state === 'authenticated' || next.state === 'team_workspace')
    ) {
      account.onDismiss()
      if (outcome && outcome !== 'cancel') {
        notifyPortal({
          operationId: 'account.invitation',
          title:
            outcome === 'accept'
              ? completedKind.current === 'join_code'
                ? t('Team joined', 'Bergabung dengan tim')
                : t('Invitation accepted', 'Undangan diterima')
              : t('Invitation declined', 'Undangan ditolak'),
          description:
            outcome === 'accept'
              ? t(
                  'Your access has been updated.',
                  'Akses Anda telah diperbarui.',
                )
              : t('No access was granted.', 'Tidak ada akses yang diberikan.'),
          variant: 'success',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
      }
      return
    }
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
      if (account) {
        account.onDismiss()
        return
      }
      setCompleted('cancel')
      setMode('done')
      await finish()
    })
  }

  function decide(decision: 'accept' | 'decline') {
    if (review.state !== 'ready' || !readyForReview(session) || busy) return
    const { version, kind } = review.review
    completedKind.current = kind
    void decisionAction.run(
      async () => {
        await decideInvitation(decision, version)
        setReview({ state: 'unavailable' })
        setDeclineOpen(false)
        setCompleted(decision)
        setMode('done')
        // The server, not the offered role or frontend, resolves the next gate.
        await finish(decision)
      },
      (error) => {
        if (
          account &&
          error instanceof ApiHttpError &&
          [401, 403].includes(error.status)
        ) {
          setReview({ state: 'error', error })
          setDeclineOpen(false)
          setMode('review')
          return
        }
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

  const declineDialog = (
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
  )

  if (account) {
    const details =
      mode === 'review' && review.state === 'ready' ? review.review : undefined
    const checking =
      preparedAction.busy || (mode === 'review' && review.state === 'loading')
    const unavailable =
      mode === 'unavailable' ||
      (mode === 'review' && review.state === 'unavailable')
    const reviewError =
      mode === 'review' && review.state === 'error' ? review.error : undefined
    const done = mode === 'done'
    const title = details
      ? details.scope === 'team'
        ? t('Review team access', 'Tinjau akses tim')
        : t('Review application access', 'Tinjau akses aplikasi')
      : checking
        ? t('Review invitation', 'Tinjau undangan')
        : unavailable
          ? t('Code unavailable', 'Kode tidak tersedia')
          : reviewError
            ? t('Cannot review invitation', 'Tidak dapat meninjau undangan')
            : done
              ? t('Updating your access', 'Memperbarui akses Anda')
              : t('Enter invitation code', 'Masukkan kode undangan')
    const description = details
      ? t(
          details.kind === 'join_code'
            ? 'Confirm before joining.'
            : 'Confirm before accepting.',
          details.kind === 'join_code'
            ? 'Konfirmasi sebelum bergabung.'
            : 'Konfirmasi sebelum menerima.',
        )
      : unavailable
        ? t(
            'This invitation cannot be used. Check the code with your organization.',
            'Undangan ini tidak dapat digunakan. Periksa kode dengan organisasi Anda.',
          )
        : reviewError
          ? t(
              'Check your session or try again.',
              'Periksa sesi Anda atau coba lagi.',
            )
          : done
            ? t(
                'Refresh the access confirmed by the server.',
                'Perbarui akses yang dikonfirmasi server.',
              )
            : checking
              ? t(
                  'Checking your invitation against your account.',
                  'Memeriksa undangan terhadap akun Anda.',
                )
              : t(
                  'Use the code shared by your organization.',
                  'Gunakan kode yang dibagikan organisasi Anda.',
                )
    const expires =
      details &&
      new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: account.timezone,
      }).format(new Date(details.expires_at))
    const dismiss = () => {
      if (!busy && !done) cancel()
      else if (!busy && done)
        void continuationAction.run(() => finish(completed))
    }
    const retryReview = () => {
      if (
        reviewError instanceof ApiHttpError &&
        [401, 403].includes(reviewError.status)
      ) {
        void continuationAction.run(async () => {
          const next = await refresh()
          await continueAfterPrepare(next)
        })
      } else setReviewAttempt((value) => value + 1)
    }
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) dismiss()
        }}
      >
        <DialogContent
          size="standard"
          layout="scroll"
          showCloseButton={false}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            event.preventDefault()
            dismiss()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            account.trigger.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <Button
            aria-label={t('Close', 'Tutup')}
            variant="ghost"
            size="icon"
            className="absolute right-1 top-1 size-11"
            disabled={busy}
            onClick={dismiss}
          >
            <X aria-hidden="true" />
          </Button>
          <DialogBody className="space-y-4">
            {checking ? (
              <InvitationLoading />
            ) : details ? (
              <>
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold">
                    {details.scope === 'team'
                      ? (details.team_name?.slice(0, 1) ?? 'T')
                      : 'P'}
                  </div>
                  <div className="min-w-0">
                    <p className="break-words font-semibold">
                      {details.scope === 'team'
                        ? details.team_name
                        : t('Application', 'Aplikasi')}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {details.scope === 'team'
                        ? t('Team membership', 'Keanggotaan tim')
                        : t('Application access', 'Akses aplikasi')}
                    </p>
                  </div>
                </div>
                <dl className="divide-y rounded-lg border text-sm">
                  {[
                    [t('Role', 'Peran'), details.role_name],
                    [
                      t('Verified email', 'Email terverifikasi'),
                      session.user?.email ?? '—',
                    ],
                    [t('Expires', 'Kedaluwarsa'), expires],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 p-3"
                    >
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="break-words text-right font-medium">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {details.kind === 'personal' && (
                  <Button
                    variant="ghost"
                    className="min-h-11 whitespace-normal text-destructive"
                    disabled={busy}
                    onClick={() => setDeclineOpen(true)}
                  >
                    {t('Decline invitation', 'Tolak undangan')}
                  </Button>
                )}
              </>
            ) : unavailable ? (
              <Alert>
                <AlertDescription>
                  {t(
                    'Check the code or link with your organization and use the intended account.',
                    'Periksa kode atau tautan dengan organisasi Anda dan gunakan akun yang dituju.',
                  )}
                </AlertDescription>
              </Alert>
            ) : reviewError || done ? null : (
              <form id={formId} className="space-y-3" onSubmit={submit}>
                <div className="space-y-2">
                  <Label htmlFor="invitation-code">
                    {t('Invitation code', 'Kode undangan')}
                  </Label>
                  <Input
                    id="invitation-code"
                    type="password"
                    placeholder={t(
                      'Paste invitation code',
                      'Tempel kode undangan',
                    )}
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
              </form>
            )}
            <AuthError
              error={
                preparedAction.error ||
                reviewError ||
                decisionAction.error ||
                cancelAction.error ||
                continuationAction.error
              }
            />
          </DialogBody>
          <DialogFooter className="flex-col-reverse sm:flex-row">
            {!done && (
              <WorkingButton
                type="button"
                variant="outline"
                busy={cancelAction.busy}
                disabled={busy}
                className="min-h-11 whitespace-normal"
                onClick={cancel}
              >
                {t('Cancel', 'Batal')}
              </WorkingButton>
            )}
            {checking ? null : details ? (
              <WorkingButton
                busy={decisionAction.busy}
                disabled={busy}
                className="min-h-11 whitespace-normal"
                onClick={() => decide('accept')}
              >
                {details.kind === 'join_code'
                  ? t('Join team', 'Bergabung dengan tim')
                  : t('Accept invitation', 'Terima undangan')}
              </WorkingButton>
            ) : done ? (
              <WorkingButton
                busy={busy}
                className="min-h-11 whitespace-normal"
                onClick={() =>
                  void continuationAction.run(() => finish(completed))
                }
              >
                {t('Refresh access', 'Perbarui akses')}
              </WorkingButton>
            ) : unavailable ? (
              <Button
                className="min-h-11 whitespace-normal"
                disabled={busy}
                onClick={changeCode}
              >
                {t('Enter another code', 'Masukkan kode lain')}
              </Button>
            ) : reviewError ? (
              <WorkingButton
                busy={continuationAction.busy}
                disabled={busy}
                className="min-h-11 whitespace-normal"
                onClick={retryReview}
              >
                {t('Try again', 'Coba lagi')}
              </WorkingButton>
            ) : retryCode && preparedAction.error ? (
              <WorkingButton
                busy={preparedAction.busy}
                disabled={busy}
                className="min-h-11 whitespace-normal"
                onClick={() => prepare(retryCode)}
              >
                {t('Try again', 'Coba lagi')}
              </WorkingButton>
            ) : (
              <WorkingButton
                type="submit"
                form={formId}
                busy={preparedAction.busy}
                disabled={!validInvitationCode(code) || busy}
                className="min-h-11 whitespace-normal"
              >
                {t('Continue', 'Lanjutkan')}
              </WorkingButton>
            )}
          </DialogFooter>
          {declineDialog}
        </DialogContent>
      </Dialog>
    )
  }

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
            variant="text"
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
          <AuthHeading
            title={
              details.scope === 'team'
                ? t('Review team access', 'Tinjau akses tim')
                : t('Review application access', 'Tinjau akses aplikasi')
            }
            description={
              details.kind === 'join_code'
                ? t('Confirm before joining.', 'Konfirmasi sebelum bergabung.')
                : t('Confirm before accepting.', 'Konfirmasi sebelum menerima.')
            }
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
                {t('Verified email', 'Email terverifikasi')}
              </dt>
              <dd className="break-all font-medium">{session.user?.email}</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-muted-foreground">
                {t('Expires', 'Berakhir')}
              </dt>
              <dd>{expires}</dd>
            </div>
          </dl>
          <AuthError error={decisionAction.error || cancelAction.error} />
          <WorkingButton
            busy={decisionAction.busy}
            disabled={busy}
            className="min-h-11 w-full whitespace-normal"
            onClick={() => decide('accept')}
          >
            {details.kind === 'join_code'
              ? t('Join team', 'Bergabung dengan tim')
              : t('Accept invitation', 'Terima undangan')}
          </WorkingButton>
          <div
            className={
              details.kind === 'join_code'
                ? 'grid grid-cols-1 gap-2'
                : 'grid grid-cols-1 gap-2 sm:grid-cols-2'
            }
          >
            {details.kind === 'personal' && (
              <Button
                variant="outline"
                disabled={busy}
                className="min-h-11 whitespace-normal text-destructive"
                onClick={() => setDeclineOpen(true)}
              >
                {t('Decline invitation', 'Tolak undangan')}
              </Button>
            )}
            {cancelButton}
          </div>
          {declineDialog}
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
      {session.state === 'guest' && (
        <BackAction disabled={busy} onClick={cancel}>
          {t('Back to sign in', 'Kembali masuk')}
        </BackAction>
      )}
      <AuthHeading
        title={t('Enter invitation code', 'Masukkan kode undangan')}
        description={t(
          'Paste the invitation code shared by your organization. You can also open the link from your email.',
          'Tempel kode undangan yang dibagikan organisasi Anda. Anda juga dapat membuka tautan dari email.',
        )}
      />
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-2">
          <div className="flex items-center">
            <InvitationCodeHelp description={codeHelp} />
            <Label htmlFor="invitation-code">
              {t('Invitation code', 'Kode undangan')}
            </Label>
          </div>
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
          <p id="invitation-code-help" className="sr-only">
            {codeHelp}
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
      {session.state !== 'guest' && cancelButton}
    </>
  )
}
