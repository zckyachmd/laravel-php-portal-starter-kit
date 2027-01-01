import {
  exportExpiryState,
  formatExportExpiry,
} from '../api/export-expiry-state'
import {
  ExportFeedbackContext,
  type AnnouncementReadersExportRequest,
  type ExportRequest,
  type OperationsExportRequest,
} from './export-feedback-context'
import {
  exportFeedbackBoundaryChanged,
  resolveExportFeedbackCompletion,
  type ExportFeedbackCompletion,
} from '../api/export-feedback-lifecycle'
import { useExportExpiryClock } from './use-export-expiry-clock'
import { useAccountPreferences } from '../api/account-queries'
import {
  useCallback,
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
import { exportReadyTitle } from '../api/notification-content'
import {
  createAnnouncementReadersExport,
  getAnnouncementReadersExport,
} from '@/features/announcements/api/announcement-client'
import {
  createLogExport,
  getLogExport,
  type ExportJob,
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
type Tracked = (
  | (Pick<OperationsExportRequest, 'scope' | 'kind'> & { source: 'operations' })
  | (Pick<AnnouncementReadersExportRequest, 'announcementId' | 'teamId'> & {
      source: 'announcement-readers'
    })
) & {
  job: ExportJob
  identity: string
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
  const [completion, setCompletion] = useState<ExportFeedbackCompletion | null>(
    null,
  )
  const [boundary, setBoundary] = useState({ identity, available })
  // Adjust the provider's own state before rendering descendants. No stale
  // request or queued job survives a new availability/authority boundary.
  if (exportFeedbackBoundaryChanged(boundary, { identity, available })) {
    setBoundary({ identity, available })
    setTracked(null)
    setRequesting(false)
    setCompletion(null)
  }
  const consumedCompletion = useRef<ExportFeedbackCompletion | null>(null)
  const running = useRef(false),
    generation = useRef(0),
    active = useRef(false),
    cursor = useRef<ExportNoticeCursor | null>(null),
    previousIdentity = useRef(identity)
  const readyIds = useRef(new Set<string>()),
    downloads = useRef(new Map<string, AbortController>())
  const live = useCallback(
    (epoch: number) =>
      active.current &&
      generation.current === epoch &&
      authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) ===
        identity,
    [client, identity],
  )
  const refreshInbox = useCallback(
    () =>
      void client.invalidateQueries({
        queryKey: accountInboxPrefix(accountId),
      }),
    [client, accountId],
  )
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
    }
    if (!available) {
      clearFeedback()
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
    queryFn: ({ signal }) => {
      const current = tracked!
      return current.source === 'announcement-readers'
        ? getAnnouncementReadersExport(
            current.teamId,
            current.announcementId,
            current.job.id,
            current.job.format,
            signal,
          )
        : getLogExport(
            current.scope,
            current.kind,
            current.job.id,
            signal,
            current.job.format,
          )
    },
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
      const job =
        'announcementId' in input
          ? await createAnnouncementReadersExport(
              input.teamId,
              input.announcementId,
              input.format,
            )
          : await createLogExport(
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
        setTracked(
          'announcementId' in input
            ? {
                source: 'announcement-readers',
                teamId: input.teamId,
                announcementId: input.announcementId,
                job,
                identity,
              }
            : {
                source: 'operations',
                scope: input.scope,
                kind: input.kind,
                job,
                identity,
              },
        )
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
  // Query state is authoritative. Capture one terminal result before clearing
  // the tracked job; the effect below performs only the external feedback.
  const terminal = resolveExportFeedbackCompletion(
    { identity, available },
    tracked?.identity,
    status.data?.state,
    status.isError,
  )
  if (terminal) {
    setTracked(null)
    setCompletion(terminal)
  }
  useEffect(() => {
    if (
      !available ||
      !completion ||
      completion.identity !== identity ||
      !live(generation.current) ||
      consumedCompletion.current === completion
    )
      return
    consumedCompletion.current = completion
    if (completion.outcome === 'ready') {
      refreshInbox()
    } else if (completion.outcome === 'failed') {
      notifyPortal({
        title: t(
          'Export could not be completed',
          'Ekspor tidak dapat diselesaikan',
        ),
        variant: 'error',
        operationId: requestToast,
      })
    } else {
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
  }, [available, completion, identity, live, refreshInbox, t])
  useEffect(() => {
    if (!tracked || !available || tracked.identity !== identity) return
    const epoch = generation.current
    const expire = window.setTimeout(
      () => {
        if (!live(epoch)) return
        setTracked((current) => (current === tracked ? null : current))
        refreshInbox()
      },
      Math.max(0, Date.parse(tracked.job.expires_at) - Date.now()),
    )
    return () => window.clearTimeout(expire)
  }, [tracked, available, identity, live, refreshInbox])
  const download = useCallback(
    async (noticeId: string): Promise<boolean> => {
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
            title: t(
              'Export no longer available',
              'Ekspor tidak lagi tersedia',
            ),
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
    },
    [live, t, refreshInbox],
  )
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
        title: exportReadyTitle(item.export_feature, t),
        description: [
          item.export_format?.toUpperCase(),
          expiry
            ? t(
                `Available in Notifications until ${expiry}.`,
                `Tersedia di Notifikasi hingga ${expiry}.`,
              )
            : t(
                'Your private result is available in Notifications.',
                'Hasil privat Anda tersedia di Notifikasi.',
              ),
        ]
          .filter(Boolean)
          .join(' · '),
        variant: 'success',
        operationId: readyToast(item.id),
        duration: 10000,
        action: {
          label: t('Download', 'Unduh'),
          onSelect: () => download(item.id),
        },
      })
    }
  }, [
    available,
    inbox.data?.pages,
    inbox.dataUpdatedAt,
    inbox.isSuccess,
    inbox.isFetching,
    expiryNow,
    download,
    language,
    timezone,
    t,
  ])
  return (
    <ExportFeedbackContext.Provider
      value={{ request, requesting, available, download }}
    >
      {children}
    </ExportFeedbackContext.Provider>
  )
}
