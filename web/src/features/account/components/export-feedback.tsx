import type { ExportFormat } from '@/services/api/export-file'
import {
  exportExpiryState,
  formatExportExpiry,
} from '../api/export-expiry-state'
import { useExportExpiryClock } from './use-export-expiry-clock'
import { useAccountPreferences } from '../api/account-queries'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  createLogExport,
  getLogExport,
  type ExportColumn,
  type ExportJob,
  type LogFilters,
  type OperationsScope,
  type Projection,
} from '@/features/operations/api/operations-client'
import {
  accountInboxPrefix,
  useAccountInboxPages,
} from '../api/account-inbox-query'
import {
  downloadNotificationExport,
  getNotificationExport,
  markAccountNotificationsRead,
} from '../api/account-notifications'
import {
  exportNoticeEvents,
  type ExportNoticeCursor,
} from '../api/export-notice-state'
type ExportRequest = {
  accountId: string
  scope: OperationsScope
  kind: Projection
  filters: LogFilters
  columns: ExportColumn[]
  format: ExportFormat
}
type Tracked = Pick<ExportRequest, 'scope' | 'kind'> & {
  job: ExportJob
  identity: string
}
type ExportFeedback = {
  request: (input: ExportRequest) => Promise<void>
  requesting: boolean
  available: boolean
  download: (noticeId: string) => Promise<boolean>
}
const ExportFeedbackContext = createContext<ExportFeedback | null>(null)
export function useExportFeedback() {
  return useContext(ExportFeedbackContext)
}
const requestToast = 'operations-export-request'
const readyToast = (id: string) => 'operations-export-ready:' + id
const downloadToast = 'operations-export-download'

/** Mounted once above the console/team shells; scope and credentials remain server-authoritative. */
export function ExportFeedbackProvider({
  session,
  blocked,
  children,
}: {
  session: Session
  blocked: boolean
  children: ReactNode
}) {
  const { t, language } = useAuthLanguage(),
    client = useQueryClient()
  const accountId = session.user?.id ?? '',
    identity = authBoundaryIdentity(session),
    available =
      !!accountId &&
      !blocked &&
      (session.state === 'authenticated' || session.state === 'team_workspace')
  const [requesting, setRequesting] = useState(false),
    [tracked, setTracked] = useState<Tracked | null>(null)
  const running = useRef(false),
    generation = useRef(0),
    active = useRef(false),
    cursor = useRef<ExportNoticeCursor | null>(null),
    previousIdentity = useRef(identity)
  const readyIds = useRef(new Set<string>()),
    downloads = useRef(new Map<string, AbortController>())
  const prefix = accountInboxPrefix(accountId)
  const live = (epoch: number) =>
    active.current &&
    generation.current === epoch &&
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  const refreshInbox = () => void client.invalidateQueries({ queryKey: prefix })
  function clearFeedback() {
    active.current = false
    generation.current++
    running.current = false
    for (const controller of downloads.current.values()) controller.abort()
    downloads.current.clear()
    toast.dismiss(requestToast)
    toast.dismiss(downloadToast)
    for (const id of readyIds.current) toast.dismiss(readyToast(id))
    readyIds.current.clear()
  }
  useLayoutEffect(() => {
    if (previousIdentity.current !== identity) {
      previousIdentity.current = identity
      cursor.current = null
      setTracked(null)
      setRequesting(false)
    }
    if (!available) {
      clearFeedback()
      setTracked(null)
      setRequesting(false)
      return
    }
    active.current = true
    return clearFeedback
    // Ownership changes never retain old callbacks, requests, or actionable toasts.
  }, [available, identity])
  const inbox = useAccountInboxPages(accountId, identity, false, available)
  const preferences = useAccountPreferences(accountId, available)
  const timezone =
    preferences.isSuccess && !preferences.isError
      ? preferences.data.timezone
      : undefined
  const expiryNow = useExportExpiryClock(
    (inbox.data?.pages[0]?.items ?? []).map((item) => item.download_expires_at),
  )
  const status = useQuery({
    queryKey: [
      'account',
      accountId,
      'export-status',
      identity,
      tracked?.job.id,
    ],
    queryFn: ({ signal }) =>
      getLogExport(
        tracked!.scope,
        tracked!.kind,
        tracked!.job.id,
        signal,
        tracked!.job.format,
      ),
    enabled: available && tracked?.identity === identity,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (q) =>
      q.state.error || (q.state.data && q.state.data.state !== 'queued')
        ? false
        : 2000,
    refetchIntervalInBackground: false,
  })
  async function request(input: ExportRequest) {
    const epoch = generation.current
    if (!live(epoch) || input.accountId !== accountId || running.current) return
    if (
      tracked?.identity === identity &&
      tracked.job.state === 'queued' &&
      Date.parse(tracked.job.expires_at) > Date.now()
    ) {
      notifyPortal({
        title: t('An export is already processing', 'Ekspor sedang diproses'),
        description: t(
          'You will be notified when it is ready.',
          'Anda akan diberi tahu saat siap.',
        ),
        variant: 'info',
        operationId: requestToast,
      })
      return
    }
    running.current = true
    setRequesting(true)
    notifyPortal({
      title: t('Requesting export…', 'Meminta ekspor…'),
      variant: 'loading',
      duration: null,
      operationId: requestToast,
    })
    try {
      const job = await createLogExport(
        input.scope,
        input.kind,
        input.filters,
        input.columns,
        input.format,
      )
      if (!live(epoch)) return
      if (job.state === 'failed')
        notifyPortal({
          title: t(
            'Export could not be completed',
            'Ekspor tidak dapat diselesaikan',
          ),
          variant: 'error',
          operationId: requestToast,
        })
      else if (job.state === 'ready') {
        notifyPortal({
          title: t('Export requested', 'Ekspor diminta'),
          description: t(
            'The result is available from Notifications.',
            'Hasil tersedia dari Notifikasi.',
          ),
          variant: 'success',
          operationId: requestToast,
        })
        refreshInbox()
      } else {
        setTracked({ scope: input.scope, kind: input.kind, job, identity })
        notifyPortal({
          title: t('Export queued', 'Ekspor masuk antrean'),
          description: t(
            'We will notify you when the result is ready.',
            'Anda akan diberi tahu saat hasil siap.',
          ),
          variant: 'success',
          operationId: requestToast,
        })
      }
    } catch (error) {
      if (live(epoch))
        notifyPortal({
          title:
            error instanceof ApiHttpError && error.status === 409
              ? t('An export is already processing', 'Ekspor sedang diproses')
              : t('Export unavailable', 'Ekspor tidak tersedia'),
          description:
            error instanceof ApiHttpError && error.status === 409
              ? t(
                  'Wait for the current export to finish.',
                  'Tunggu ekspor saat ini selesai.',
                )
              : t(
                  'Check your filters or access and try again.',
                  'Periksa filter atau akses sebelum mencoba lagi.',
                ),
          variant:
            error instanceof ApiHttpError && error.status === 409
              ? 'info'
              : 'error',
          operationId: requestToast,
        })
    } finally {
      if (generation.current === epoch) {
        running.current = false
        setRequesting(false)
      }
    }
  }
  useEffect(() => {
    if (
      !available ||
      !tracked ||
      tracked.identity !== identity ||
      !active.current
    )
      return
    if (status.data?.state === 'ready') {
      setTracked(null)
      refreshInbox()
    } else if (status.data?.state === 'failed') {
      setTracked(null)
      notifyPortal({
        title: t(
          'Export could not be completed',
          'Ekspor tidak dapat diselesaikan',
        ),
        variant: 'error',
        operationId: requestToast,
      })
    } else if (status.isError) {
      setTracked(null)
      notifyPortal({
        title: t(
          'Could not check export status',
          'Status ekspor gagal diperiksa',
        ),
        description: t(
          'Check Notifications for a ready result.',
          'Periksa Notifikasi jika hasil sudah siap.',
        ),
        variant: 'warning',
        operationId: requestToast,
      })
    }
  }, [available, tracked, status.data, status.isError])
  useEffect(() => {
    if (!tracked || !available || tracked.identity !== identity) return
    const expire = window.setTimeout(
      () => {
        setTracked(null)
        refreshInbox()
      },
      Math.max(0, Date.parse(tracked.job.expires_at) - Date.now()),
    )
    return () => window.clearTimeout(expire)
  }, [tracked, available])
  async function download(noticeId: string): Promise<boolean> {
    const epoch = generation.current
    if (!live(epoch) || downloads.current.has(noticeId)) return false
    const controller = new AbortController()
    downloads.current.set(noticeId, controller)
    try {
      const blob = await getNotificationExport(noticeId, controller.signal)
      if (!live(epoch) || controller.signal.aborted) return false
      downloadNotificationExport(blob)
      notifyPortal({
        title: t('Download started', 'Unduhan dimulai'),
        variant: 'success',
        operationId: downloadToast,
      })
      try {
        await markAccountNotificationsRead(noticeId)
      } catch {
        /* The download succeeded; read state can be updated independently. */
      }
      if (live(epoch)) refreshInbox()
      return true
    } catch {
      if (live(epoch) && !controller.signal.aborted) {
        notifyPortal({
          title: t('Export no longer available', 'Ekspor tidak lagi tersedia'),
          description: t(
            'It may have expired or your access may have changed.',
            'Ekspor mungkin kedaluwarsa atau akses Anda berubah.',
          ),
          variant: 'error',
          operationId: downloadToast,
        })
        refreshInbox()
      }
      return false
    } finally {
      if (downloads.current.get(noticeId) === controller)
        downloads.current.delete(noticeId)
    }
  }
  useEffect(() => {
    if (!available || !inbox.isSuccess || inbox.isFetching || !active.current)
      return
    const items = inbox.data.pages[0]?.items ?? []
    const result = exportNoticeEvents(cursor.current, items)
    cursor.current = result.cursor
    const eligible = new Set(
      items
        .filter(
          (i) =>
            i.type === 'account.export_ready' &&
            exportExpiryState(
              i.download_expires_at,
              i.download_available === true,
              expiryNow,
            ) === 'available',
        )
        .map((i) => i.id),
    )
    for (const id of readyIds.current)
      if (!eligible.has(id)) {
        toast.dismiss(readyToast(id))
        readyIds.current.delete(id)
      }
    // First hydration is silent. A burst is bounded; the inbox still contains every owned event.
    for (const item of result.fresh
      .filter((item) => eligible.has(item.id))
      .slice(-3)) {
      const expiry = item.download_expires_at
        ? formatExportExpiry(item.download_expires_at, language, timezone)
        : undefined
      readyIds.current.add(item.id)
      notifyPortal({
        title: t('Export ready', 'Ekspor siap'),
        description: expiry
          ? t(
              `Available in Notifications until ${expiry}.`,
              `Tersedia di Notifikasi hingga ${expiry}.`,
            )
          : t(
              'Your private result is available in Notifications.',
              'Hasil privat Anda tersedia di Notifikasi.',
            ),
        variant: 'success',
        operationId: readyToast(item.id),
        duration: 10000,
        action: {
          label: t('Download', 'Unduh'),
          onSelect: () => void download(item.id),
        },
      })
    }
  }, [
    available,
    inbox.dataUpdatedAt,
    inbox.isSuccess,
    inbox.isFetching,
    expiryNow,
  ])
  return (
    <ExportFeedbackContext.Provider
      value={{ request, requesting, available, download }}
    >
      {children}
    </ExportFeedbackContext.Provider>
  )
}
