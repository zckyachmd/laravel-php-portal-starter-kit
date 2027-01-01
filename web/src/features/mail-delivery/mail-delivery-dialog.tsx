import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Clock,
  CheckCircle2,
  Lock,
  Search,
} from 'lucide-react'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Timeline,
  TimelineItem,
  TimelineIndicator,
  TimelineConnector,
  TimelineContent,
} from '@/components/ui/timeline'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import {
  useAuthLanguage,
  AuthError,
  PasswordField,
  WorkingButton,
  useAuthAction,
} from '@/features/auth'
import { operationDateTime } from '@/features/operations/operations-format'
import {
  getMailDelivery,
  getMailPreview,
  getMailRecipients,
  getPrivateMailRecipients,
  revealMailRecipient,
  reissueMail,
  type MailDetail,
  type MailPreview,
  type MailRecipientPage,
} from './mail-delivery-client'
import { MailStatus } from './mail-status'
import { mailFailureLabel, mailSourceLabel } from './mail-delivery-format'

type Action =
  | { kind: 'reveal'; recipientId: string }
  | { kind: 'bcc'; page: number; search?: string }
  | { kind: 'retry' | 'resend' }
type RecipientKind = 'to' | 'cc' | 'bcc'
function PreviewPane({ preview }: { preview: MailPreview }) {
  const { t } = useAuthLanguage()
  const [part, setPart] = useState<'html' | 'text'>('html')
  return (
    <section className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          {t('Message preview', 'Pratinjau pesan')}
        </h3>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden />
          {t('Private links hidden', 'Tautan pribadi disembunyikan')}
        </span>
      </div>
      <Tabs
        value={part}
        onValueChange={(value) => {
          if (value === 'html' || value === 'text') setPart(value)
        }}
        className="gap-0 overflow-hidden rounded-lg border bg-card"
      >
        <TabsList variant="line" className="w-full justify-start border-b px-2">
          <TabsTrigger value="html">HTML</TabsTrigger>
          <TabsTrigger value="text">{t('Text', 'Teks')}</TabsTrigger>
        </TabsList>
        <TabsContent value="html" className="m-0 min-w-0">
          <iframe
            title={t('Redacted HTML email', 'Email HTML tersamarkan')}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={preview.html}
            className="block h-[min(480px,55dvh)] w-full border-0 bg-[#f3f2ee]"
          />
        </TabsContent>
        <TabsContent value="text" className="m-0 min-w-0">
          <pre className="max-h-[min(480px,55dvh)] overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed">
            {preview.text}
          </pre>
        </TabsContent>
      </Tabs>
    </section>
  )
}

/** Preview remains local to the active tab and is never placed in query storage. */
function PreviewTab({ id, available }: { id: string; available: boolean }) {
  const { t } = useAuthLanguage()
  const [preview, setPreview] = useState<MailPreview | null>(null)
  const [load, setLoad] = useState(0)
  const [status, setStatus] = useState<'pending' | 'error' | 'idle'>('pending')
  useEffect(() => {
    if (!available) return
    let active = true
    const clear = () => {
      if (document.hidden) {
        active = false
        setPreview(null)
        setStatus('idle')
      }
    }
    document.addEventListener('visibilitychange', clear)
    void getMailPreview(id)
      .then((result) => {
        if (
          active &&
          !document.hidden &&
          Date.parse(result.expires_at) > Date.now()
        )
          setPreview(result)
        if (active) setStatus('idle')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
      document.removeEventListener('visibilitychange', clear)
    }
  }, [id, available, load])
  useEffect(() => {
    if (!preview) return
    const timer = window.setTimeout(
      () => setPreview(null),
      Math.max(
        0,
        Math.min(300000, Date.parse(preview.expires_at) - Date.now()),
      ),
    )
    return () => window.clearTimeout(timer)
  }, [preview])
  if (preview && available) return <PreviewPane preview={preview} />
  if (available && status === 'pending')
    return (
      <section
        role="status"
        aria-busy="true"
        aria-label={t('Loading message preview', 'Memuat pratinjau pesan')}
        className="min-w-0 space-y-2"
      >
        <div
          aria-hidden="true"
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-32" />
        </div>
        <div
          aria-hidden="true"
          className="overflow-hidden rounded-lg border bg-card"
        >
          <div className="flex gap-3 border-b px-2 py-2">
            <Skeleton className="h-6 w-12" />
            <Skeleton className="h-6 w-12" />
          </div>
          <div className="grid h-[min(480px,55dvh)] place-items-center bg-muted/40 p-4">
            <div className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-4 sm:p-6">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-10 w-28" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
        </div>
      </section>
    )
  return (
    <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground space-y-3">
      <p role="status">
        {!available
          ? t(
              'The retained preview is unavailable or has expired.',
              'Pratinjau tidak tersedia atau telah kedaluwarsa.',
            )
          : status === 'error'
            ? t(
                'Unable to load the message preview.',
                'Pratinjau pesan tidak dapat dimuat.',
              )
            : t(
                'Reload the redacted preview to continue.',
                'Muat ulang pratinjau tersamarkan untuk melanjutkan.',
              )}
      </p>
      {available && (
        <Button
          variant="outline"
          onClick={() => {
            setStatus('pending')
            setLoad((value) => value + 1)
          }}
        >
          {t('Reload preview', 'Muat ulang pratinjau')}
        </Button>
      )}
    </div>
  )
}

function RecipientPasswordDialog({
  title,
  authorityReady,
  onClose,
  onConfirm,
}: {
  title: string
  authorityReady: boolean
  onClose: () => void
  onConfirm: (password: string) => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const [password, setPassword] = useState('')
  const action = useAuthAction()
  useEffect(() => {
    const clear = () => {
      if (document.hidden) setPassword('')
    }
    document.addEventListener('visibilitychange', clear)
    return () => document.removeEventListener('visibilitychange', clear)
  }, [])
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.busy) onClose()
      }}
    >
      <DialogContent size="compact">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t(
              'Confirm your current password. This access is recorded in the audit history.',
              'Konfirmasi kata sandi saat ini. Akses ini dicatat dalam riwayat audit.',
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!password || !authorityReady || action.busy) return
            const value = password
            setPassword('')
            void action.run(() => onConfirm(value))
          }}
        >
          <PasswordField
            id="mail-recipient-password"
            value={password}
            onChange={setPassword}
            label={t('Confirm password', 'Konfirmasi kata sandi')}
            disabled={action.busy}
          />
          <AuthError error={action.error} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={action.busy}
              onClick={onClose}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <WorkingButton
              type="submit"
              busy={action.busy}
              disabled={!password || !authorityReady}
            >
              {title}
            </WorkingButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeliveryHistory({
  history,
  timezone,
  language,
}: {
  history: MailDetail['history']
  timezone: string
  language: 'en' | 'id'
}) {
  const { t } = useAuthLanguage()
  const names = {
    requested: t('Request accepted', 'Permintaan diterima'),
    queued: t('Queued for delivery', 'Masuk antrean pengiriman'),
    processing: t('Processing', 'Diproses'),
    accepted: t('SMTP accepted', 'Diterima SMTP'),
    failed: t('Failed', 'Gagal'),
    uncertain: t('Acceptance uncertain', 'Penerimaan belum pasti'),
    skipped: t('Skipped', 'Dilewati'),
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
      <p className="shrink-0 text-sm text-muted-foreground">
        {t(
          'Recorded events, latest first. SMTP acceptance does not mean delivery to the recipient inbox.',
          'Peristiwa tercatat, terbaru dahulu. Penerimaan SMTP tidak berarti pesan masuk kotak masuk penerima.',
        )}
      </p>
      <div
        tabIndex={0}
        role="region"
        aria-label={t(
          'Scrollable delivery history',
          'Riwayat pengiriman yang dapat digulir',
        )}
        data-slot="mail-history-scroll"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md pr-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset outline-none"
      >
        <Timeline aria-label={t('Delivery history', 'Riwayat pengiriman')}>
          {[...history].reverse().map((event, index) => (
            <TimelineItem
              key={`${event.event}:${event.attempt ?? '-'}:${index}`}
            >
              {index < history.length - 1 && <TimelineConnector />}
              <TimelineIndicator>
                {event.event === 'accepted' ? (
                  <CheckCircle2 className="size-4 text-success" aria-hidden />
                ) : (
                  <Clock className="size-4" aria-hidden />
                )}
              </TimelineIndicator>
              <TimelineContent>
                <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-3">
                  <h3 className="text-sm font-semibold">
                    {names[event.event]}
                    {event.attempt !== null && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {t('Attempt', 'Percobaan')} {event.attempt}
                      </span>
                    )}
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    {event.at === null
                      ? t('Time not recorded', 'Waktu tidak tercatat')
                      : operationDateTime(event.at, timezone, language)}
                  </span>
                </div>
                {mailFailureLabel(event.failure_code, t) && (
                  <p className="text-sm text-muted-foreground">
                    {mailFailureLabel(event.failure_code, t)}
                  </p>
                )}
              </TimelineContent>
            </TimelineItem>
          ))}
        </Timeline>
      </div>
    </section>
  )
}

function RecipientGroup({
  kind,
  data,
  canReveal,
  revealed,
  onReveal,
  onPage,
  onSearch,
  busy = false,
}: {
  kind: RecipientKind
  data: MailRecipientPage
  canReveal: boolean
  revealed: { id: string; address: string } | null
  onReveal: (id: string) => void
  onPage: (page: number) => void
  onSearch: (search: string) => void
  busy?: boolean
}) {
  const { t } = useAuthLanguage()
  const [expanded, setExpanded] = useState(kind === 'to')
  const [search, setSearch] = useState('')
  const pages = Math.max(1, Math.ceil(data.total / data.per_page))
  return (
    <div
      className="min-w-0 overflow-hidden rounded-lg border bg-card"
      aria-busy={busy}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex min-h-11 w-full items-center gap-2 bg-muted/30 px-3 text-left text-sm"
      >
        {expanded ? (
          <ChevronDown className="size-4" aria-hidden />
        ) : (
          <ChevronRight className="size-4" aria-hidden />
        )}
        <span className="font-medium">{kind.toUpperCase()}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {data.total}
        </span>
      </button>
      {expanded && (
        <>
          {(data.total > data.per_page || search) && (
            <form
              className="flex min-w-0 gap-2 border-t p-2"
              onSubmit={(event) => {
                event.preventDefault()
                onSearch(search)
              }}
            >
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value.slice(0, 50))}
                placeholder={t(
                  'Search masked recipients',
                  'Cari penerima tersamarkan',
                )}
                aria-label={t(
                  'Search masked recipients',
                  'Cari penerima tersamarkan',
                )}
                controlSize="sm"
              />
              <Button
                type="submit"
                size="icon-sm"
                variant="outline"
                disabled={busy}
                aria-label={t('Search', 'Cari')}
              >
                <Search />
              </Button>
            </form>
          )}
          {data.data.length === 0 ? (
            <p className="border-t px-3 py-3 text-xs text-muted-foreground">
              {t('No recipients', 'Tidak ada penerima')}
            </p>
          ) : (
            <div className="divide-y border-t">
              {data.data.map((recipient) => (
                <div
                  key={recipient.id}
                  className="flex min-w-0 items-center gap-2 p-3"
                >
                  <span className="min-w-0 flex-1 break-all text-sm select-none">
                    {canReveal && revealed?.id === recipient.id
                      ? revealed.address
                      : recipient.masked_address}
                  </span>
                  {canReveal && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0 max-md:size-11"
                      aria-label={t(
                        'Reveal recipient',
                        'Lihat alamat penerima',
                      )}
                      disabled={busy}
                      onClick={() => onReveal(recipient.id)}
                    >
                      <Eye />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
          {pages > 1 && (
            <div className="flex min-h-11 items-center justify-between gap-2 border-t px-3">
              <span className="text-xs text-muted-foreground">
                {t('Page', 'Halaman')} {data.page} / {pages}
              </span>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Previous page', 'Halaman sebelumnya')}
                  disabled={busy || data.page <= 1}
                  onClick={() => onPage(data.page - 1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('Next page', 'Halaman berikutnya')}
                  disabled={busy || data.page >= pages}
                  onClick={() => onPage(data.page + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function MailDeliveryDialog({
  id,
  accountId,
  identity,
  timezone,
  onClose,
  onChanged,
}: {
  id: string
  accountId: string
  identity: string
  timezone: string
  onClose: () => void
  onChanged: (nextDeliveryId: string) => void
}) {
  const { t, language } = useAuthLanguage()
  const q = useQuery({
    queryKey: ['mail-delivery', identity, id],
    queryFn: ({ signal }) => getMailDelivery(id, signal),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const data = q.isError ? undefined : q.data
  const [tab, setTab] = useState('details')
  const [action, setAction] = useState<Action | null>(null)
  const [reason, setReason] = useState('')
  const [revealed, setRevealed] = useState<{
    id: string
    address: string
  } | null>(null)
  const [bcc, setBcc] = useState<MailRecipientPage | null>(null)
  const [bccSearch, setBccSearch] = useState('')
  const [toState, setToState] = useState({ page: 1, search: '' })
  const [ccState, setCcState] = useState({ page: 1, search: '' })
  const to = useQuery({
    queryKey: ['mail-delivery-recipients', identity, id, 'to', toState],
    queryFn: ({ signal }) =>
      getMailRecipients(
        id,
        'to',
        toState.page,
        toState.search || undefined,
        signal,
      ),
    enabled: !!data && (toState.page !== 1 || !!toState.search),
    retry: false,
    gcTime: 0,
  })
  const cc = useQuery({
    queryKey: ['mail-delivery-recipients', identity, id, 'cc', ccState],
    queryFn: ({ signal }) =>
      getMailRecipients(
        id,
        'cc',
        ccState.page,
        ccState.search || undefined,
        signal,
      ),
    enabled: !!data && (ccState.page !== 1 || !!ccState.search),
    retry: false,
    gcTime: 0,
  })
  const mounted = useRef(true)
  const privacyGeneration = useRef(0)
  useEffect(() => {
    mounted.current = true
    const invalidate = () => {
      privacyGeneration.current++
    }
    const clear = () => {
      if (document.hidden) {
        invalidate()
        setRevealed(null)
        setBcc(null)
        setAction(null)
      }
    }
    document.addEventListener('visibilitychange', clear)
    return () => {
      mounted.current = false
      invalidate()
      document.removeEventListener('visibilitychange', clear)
    }
  }, [])
  useEffect(() => {
    if (!revealed) return
    const timer = setTimeout(() => setRevealed(null), 30000)
    return () => clearTimeout(timer)
  }, [revealed])
  const privacyScope = [
    data?.can_reveal === true,
    data?.can_view_bcc === true,
  ].join(':')
  // Invalidate pending private requests at the authorization commit boundary,
  // before the browser can display results or an async response can be handled.
  useLayoutEffect(() => {
    privacyGeneration.current++
  }, [privacyScope])
  const [previousPrivacyScope, setPreviousPrivacyScope] = useState(privacyScope)
  if (privacyScope !== previousPrivacyScope) {
    // Discard private snapshots before rendering a changed authorization scope.
    setPreviousPrivacyScope(privacyScope)
    setRevealed(null)
    setBcc(null)
    setAction(null)
    setReason('')
  }
  function choose(next: Action) {
    setReason('')
    setRevealed(null)
    setAction(next)
  }
  const authorityReady =
    !!data &&
    (action?.kind === 'reveal'
      ? data.can_reveal
      : action?.kind === 'bcc'
        ? data.can_view_bcc
        : action?.kind === 'retry'
          ? data.can_retry && reason.trim().length >= 3
          : action?.kind === 'resend' &&
            data.can_resend &&
            reason.trim().length >= 3)
  const actionLabel =
    action?.kind === 'reveal'
      ? t('Reveal recipient', 'Lihat alamat penerima')
      : action?.kind === 'bcc'
        ? t('View private recipients', 'Lihat penerima pribadi')
        : action?.kind === 'retry'
          ? t('Retry email', 'Ulangi email')
          : t('Resend email', 'Kirim ulang email')
  const activeRecipientGroups = data && (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{t('Recipients', 'Penerima')}</h3>
      <p className="text-xs text-muted-foreground">
        {t(
          'Addresses are masked; an individual reveal requires permission and identity verification.',
          'Alamat disamarkan; melihat alamat memerlukan izin dan verifikasi identitas.',
        )}
      </p>
      {to.isError && <AuthError error={to.error} />}
      {cc.isError && <AuthError error={cc.error} />}
      {!to.isError && (to.data ?? data.recipients.to) && (
        <RecipientGroup
          kind="to"
          data={to.data ?? data.recipients.to}
          canReveal={data.can_reveal}
          revealed={revealed}
          onReveal={(recipientId) => choose({ kind: 'reveal', recipientId })}
          onPage={(page) => setToState((s) => ({ ...s, page }))}
          onSearch={(search) => setToState({ page: 1, search })}
          busy={to.isFetching}
        />
      )}
      {!cc.isError && (data.recipients.cc.total > 0 || !!ccState.search) && (
        <RecipientGroup
          kind="cc"
          data={cc.data ?? data.recipients.cc}
          canReveal={data.can_reveal}
          revealed={revealed}
          onReveal={(recipientId) => choose({ kind: 'reveal', recipientId })}
          onPage={(page) => setCcState((s) => ({ ...s, page }))}
          onSearch={(search) => setCcState({ page: 1, search })}
          busy={cc.isFetching}
        />
      )}
      {data.can_view_bcc &&
        (bcc ? (
          <RecipientGroup
            kind="bcc"
            data={bcc}
            canReveal={data.can_reveal}
            revealed={revealed}
            onReveal={(recipientId) => choose({ kind: 'reveal', recipientId })}
            onPage={(page) => choose({ kind: 'bcc', page, search: bccSearch })}
            onSearch={(search) => choose({ kind: 'bcc', page: 1, search })}
          />
        ) : (
          <Button
            variant="outline"
            className="w-full justify-start"
            onClick={() => choose({ kind: 'bcc', page: 1 })}
          >
            <Lock />
            {t('View private recipients', 'Lihat penerima pribadi')}
          </Button>
        ))}
    </div>
  )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size="wide"
        layout="scroll"
        className="h-[min(40rem,calc(100dvh-32px))]"
      >
        <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 sm:px-6 sm:pr-14">
          <DialogTitle className="min-w-0 text-lg leading-snug break-words">
            {data?.subject ??
              t('Email delivery details', 'Detail pengiriman email')}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {data ? (
                <>
                  <MailStatus state={data.state} />
                  <span>{mailSourceLabel(data.source, t)}</span>
                </>
              ) : (
                t('Email delivery record', 'Catatan pengiriman email')
              )}
            </div>
          </DialogDescription>
        </DialogHeader>
        {!data ? (
          q.isError ? (
            <DialogBody>
              <div className="space-y-3">
                <AuthError error={q.error} />
                <Button variant="outline" onClick={() => void q.refetch()}>
                  {t('Try again', 'Coba lagi')}
                </Button>
              </div>
            </DialogBody>
          ) : (
            <div
              role="status"
              aria-busy="true"
              aria-label={t('Loading email details', 'Memuat detail email')}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div
                aria-hidden="true"
                className="flex shrink-0 gap-4 border-b px-4 py-2 md:px-6"
              >
                <Skeleton className="h-6 w-14" />
                <Skeleton className="h-6 w-14" />
                <Skeleton className="h-6 w-14" />
              </div>
              <DialogBody className="space-y-5" aria-hidden="true">
                <div className="divide-y rounded-lg border bg-card">
                  <div className="grid grid-cols-2 gap-3 px-3 py-3 sm:px-4">
                    {[0, 1].map((i) => (
                      <div key={i} className="space-y-1">
                        <Skeleton className="h-3 w-20 max-w-full" />
                        <Skeleton className="h-5 w-28 max-w-full" />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1 px-3 py-3 sm:px-4">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-4 w-48 max-w-full" />
                  </div>
                </div>
                {[0, 1].map((i) => (
                  <div key={i} className="divide-y rounded-lg border bg-card">
                    <div className="flex items-center justify-between gap-2 px-3 py-3">
                      <Skeleton className="h-4 w-20" />
                      <Skeleton className="size-5" />
                    </div>
                    <div className="flex min-h-11 items-center gap-3 px-3 py-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="ml-auto size-6 shrink-0" />
                    </div>
                  </div>
                ))}
              </DialogBody>
            </div>
          )
        ) : (
          <Tabs
            value={tab}
            onValueChange={(next) => {
              privacyGeneration.current++
              setRevealed(null)
              setBcc(null)
              setTab(next)
            }}
            className="min-h-0 flex-1 gap-0 overflow-hidden"
          >
            <TabsList
              variant="line"
              className="w-full shrink-0 justify-start border-b px-4 md:px-6"
            >
              <TabsTrigger value="details">
                {t('Details', 'Detail')}
              </TabsTrigger>
              <TabsTrigger value="preview">
                {t('Preview', 'Pratinjau')}
              </TabsTrigger>
              <TabsTrigger value="history">
                {t('History', 'Riwayat')}
              </TabsTrigger>
            </TabsList>
            <TabsContent
              value="details"
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <DialogBody className="w-full space-y-5 overflow-visible">
                <div className="rounded-lg border bg-card divide-y">
                  <dl className="grid min-w-0 grid-cols-2 gap-3 px-3 py-3 sm:px-4">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs text-muted-foreground">
                        {t('Last update', 'Pembaruan terakhir')}
                      </dt>
                      <dd className="text-sm font-medium break-words">
                        {operationDateTime(data.updated_at, timezone, language)}
                      </dd>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <dt className="text-xs text-muted-foreground">
                        {t('Attempts', 'Percobaan')}
                      </dt>
                      <dd className="text-sm font-medium tabular-nums">
                        {data.attempt_count}
                      </dd>
                    </div>
                  </dl>
                  <dl className="min-w-0 px-3 py-3 sm:px-4">
                    <dt className="text-xs text-muted-foreground">
                      {t('Delivery reference', 'Referensi pengiriman')}
                    </dt>
                    <dd className="mt-1 font-mono text-xs break-all">
                      {data.id}
                    </dd>
                  </dl>
                </div>
                {activeRecipientGroups}
              </DialogBody>
            </TabsContent>
            <TabsContent
              value="preview"
              className="min-h-0 flex-1 overflow-y-auto"
            >
              <DialogBody className="mx-auto w-full max-w-4xl overflow-visible">
                {tab === 'preview' && (
                  <PreviewTab
                    key={`${identity}:${id}:${data.preview_available}`}
                    id={id}
                    available={data.preview_available}
                  />
                )}
              </DialogBody>
            </TabsContent>
            <TabsContent
              value="history"
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <DialogBody className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
                <DeliveryHistory
                  history={data.history}
                  timezone={timezone}
                  language={language}
                />
              </DialogBody>
            </TabsContent>
          </Tabs>
        )}
        {data && (data.can_retry || data.can_resend) && (
          <DialogFooter className="shrink-0 border-t px-4 py-3 md:px-6">
            <Button
              className="w-full sm:w-auto"
              onClick={() =>
                choose({ kind: data.can_retry ? 'retry' : 'resend' })
              }
            >
              {data.can_retry
                ? t('Retry email', 'Ulangi email')
                : t('Resend email', 'Kirim ulang email')}
            </Button>
          </DialogFooter>
        )}
        {action && (action.kind === 'reveal' || action.kind === 'bcc') && (
          <RecipientPasswordDialog
            key={
              action.kind +
              (action.kind === 'reveal' ? action.recipientId : action.page)
            }
            title={actionLabel}
            onClose={() => setAction(null)}
            authorityReady={authorityReady}
            onConfirm={async (password) => {
              if (!authorityReady) return
              const generation = privacyGeneration.current
              if (action.kind === 'reveal') {
                const address = await revealMailRecipient(
                  id,
                  action.recipientId,
                  password,
                )
                if (
                  mounted.current &&
                  generation === privacyGeneration.current &&
                  !document.hidden
                )
                  setRevealed({ id: action.recipientId, address })
              } else {
                const page = await getPrivateMailRecipients(
                  id,
                  password,
                  action.page,
                  action.search,
                )
                if (
                  mounted.current &&
                  generation === privacyGeneration.current &&
                  !document.hidden
                ) {
                  setBcc(page)
                  setBccSearch(action.search ?? '')
                }
              }
              if (mounted.current && generation === privacyGeneration.current)
                setAction(null)
            }}
          />
        )}
        {action && (action.kind === 'retry' || action.kind === 'resend') && (
          <AccessProofDialog
            accountId={accountId}
            title={actionLabel}
            actionLabel={actionLabel}
            description={t(
              'This creates a new invitation link and invalidates the previous link. Its original expiry is unchanged.',
              'Tindakan ini membuat tautan undangan baru dan membatalkan tautan sebelumnya. Masa kedaluwarsa awal tidak berubah.',
            )}
            summary={
              <label className="block space-y-1">
                <span className="font-medium">{t('Reason', 'Alasan')}</span>
                <Textarea
                  value={reason}
                  onChange={(event) =>
                    setReason(event.target.value.slice(0, 240))
                  }
                  placeholder={t(
                    'Explain why this action is needed',
                    'Jelaskan mengapa tindakan ini diperlukan',
                  )}
                  rows={3}
                  maxLength={240}
                />
              </label>
            }
            authorityReady={authorityReady}
            onClose={() => {
              setAction(null)
              setReason('')
            }}
            onError={(error) => {
              notifyPortal({
                operationId: 'mail-delivery:' + id,
                variant: 'error',
                title: t(
                  'Unable to complete this action',
                  'Tindakan tidak dapat diselesaikan',
                ),
                dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
              })
              if (error instanceof Error) void q.refetch()
            }}
            onCommit={async () => {
              if (!authorityReady) return
              const generation = privacyGeneration.current
              const nextDeliveryId = await reissueMail(
                id,
                action.kind,
                reason.trim(),
              )
              if (
                !mounted.current ||
                generation !== privacyGeneration.current ||
                document.hidden
              )
                return
              notifyPortal({
                operationId: 'mail-delivery:' + id,
                variant: 'success',
                title: t(
                  'Email queued for sending',
                  'Email masuk antrean pengiriman',
                ),
                dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
              })
              onChanged(nextDeliveryId)
              if (mounted.current) {
                setReason('')
                setAction(null)
              }
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
