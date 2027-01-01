import { useNavigate, useRouter } from '@tanstack/react-router'
import {
  exportExpiryState,
  formatExportExpiry,
} from '../api/export-expiry-state'
import { useExportExpiryClock } from './use-export-expiry-clock'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, useLayoutEffect, useEffect } from 'react'
import {
  Bell,
  Download,
  KeyRound,
  LockKeyhole,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react'
import type { PortalInbox } from '@/components/shared/portal-shell'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import {
  notificationAction,
  notificationRouteOpened,
  chatNoticeTarget,
  type ChatNoticeContext,
  type ChatNoticeQuickOpen,
} from '../api/notification-action-state'
import {
  accountInboxPrefix,
  useAccountInboxPages,
} from '../api/account-inbox-query'
import { useExportFeedback } from './export-feedback-context'
import { markAccountNotificationsRead } from '../api/account-notifications'
import {
  notificationContent,
  exportReadyTitle,
  announcementScopeLabel,
} from '../api/notification-content'

export function useAccountInbox(
  accountId: string,
  activeIdentity: React.RefObject<string>,
  timezone: string | undefined,
  navigate: () => void | Promise<unknown>,
  chatContext: ChatNoticeContext,
  quickChatOpen: React.RefObject<ChatNoticeQuickOpen | null>,
): PortalInbox {
  const { t, language } = useAuthLanguage()
  const client = useQueryClient()
  const navigateNoticeDestination = useNavigate()
  const router = useRouter()
  const chatContextRef = useRef(chatContext)
  useLayoutEffect(() => {
    chatContextRef.current = chatContext
  }, [chatContext])
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [opened, setOpened] = useState(false)
  const [relativeNow, setRelativeNow] = useState(() => Date.now())
  useEffect(() => {
    if (!opened) return
    const tick = () => setRelativeNow(Date.now())
    const timer = window.setInterval(tick, 60000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [opened])
  const running = useRef(false)
  const session = useSessionIdentity()
  const feedback = useExportFeedback()
  const prefix = accountInboxPrefix(accountId)
  const query = useAccountInboxPages(
    accountId,
    authBoundaryIdentity(session),
    unreadOnly,
    !!accountId && feedback?.available === true,
  )
  async function mark(noticeId?: string) {
    if (running.current || activeIdentity.current !== accountId || !accountId)
      return false
    running.current = true
    setBusy(true)
    try {
      await markAccountNotificationsRead(noticeId)
      if (activeIdentity.current !== accountId) return false
      await client.invalidateQueries({ queryKey: prefix })
      return activeIdentity.current === accountId
    } catch {
      if (activeIdentity.current === accountId)
        notifyPortal({
          title: t(
            'Could not update notifications',
            'Notifikasi gagal diperbarui',
          ),
          operationId: 'account.notifications.read',
          variant: 'error',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  const records = [
    ...new Map(
      (query.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ]
  const now = useExportExpiryClock(
    records.flatMap((item) => [item.download_expires_at, item.news_expires_at]),
  )
  function format(instant: string) {
    const options: Intl.DateTimeFormatOptions = {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    }
    try {
      return new Intl.DateTimeFormat(
        language === 'id' ? 'id-ID' : 'en-US',
        options,
      ).format(new Date(instant))
    } catch {
      return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
        ...options,
        timeZone: 'UTC',
      }).format(new Date(instant))
    }
  }
  function relative(instant: string) {
    const elapsed = Math.max(
      0,
      (Math.max(relativeNow, now) - Date.parse(instant)) / 1000,
    )
    if (elapsed < 60) return t('Now', 'Baru saja')
    const locale = language === 'id' ? 'id-ID' : 'en-US'
    const formatter = new Intl.RelativeTimeFormat(locale, {
      style: 'narrow',
      numeric: 'auto',
    })
    if (elapsed < 3600)
      return formatter.format(-Math.floor(elapsed / 60), 'minute')
    if (elapsed < 86400)
      return formatter.format(-Math.floor(elapsed / 3600), 'hour')
    if (elapsed < 604800)
      return formatter.format(-Math.floor(elapsed / 86400), 'day')
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        timeZone: timezone,
      }).format(new Date(instant))
    } catch {
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(instant))
    }
  }
  const icons: Record<string, typeof Bell> = {
    'account.authenticator_activated': ShieldCheck,
    'account.recovery_codes_replaced': KeyRound,
    'account.password_changed': LockKeyhole,
    'account.authenticator_reset_by_admin': ShieldAlert,
    'account.passkeys_removed_by_admin': ShieldAlert,
    'account.push_test': Bell,
    'account.export_ready': Download,
    'account.news_published': Megaphone,
    'account.chat_message': MessageSquare,
  }
  return {
    items: records.map((item) => {
      const content = notificationContent(item.type, t)
      const identity = authBoundaryIdentity(session)
      const admitted = !query.isError && feedback?.available === true
      const expiryState = exportExpiryState(
        item.download_expires_at,
        item.download_available === true,
        now,
      )
      const announcementCurrent =
        admitted &&
        item.news_available === true &&
        (!item.news_expires_at || Date.parse(item.news_expires_at) > now)
      const action = notificationAction(
        {
          ...item,
          download_available: expiryState === 'available',
          news_available: announcementCurrent,
        },
        admitted,
      )
      const expiry = item.download_expires_at
        ? formatExportExpiry(item.download_expires_at, language, timezone)
        : undefined
      const formatLabel =
        action === 'download' ? item.export_format?.toUpperCase() : undefined
      const exportDescription =
        action === 'download'
          ? [
              formatLabel,
              expiry
                ? t(`Expires ${expiry}`, `Berlaku hingga ${expiry}`)
                : content.description,
            ]
              .filter(Boolean)
              .join(' · ')
          : expiryState === 'expired' && expiry
            ? t(`Expired ${expiry}`, `Kedaluwarsa ${expiry}`)
            : expiry
              ? t(
                  `Download unavailable · Expires ${expiry}`,
                  `Unduhan tidak tersedia · Berlaku hingga ${expiry}`,
                )
              : t(
                  'This export has expired or is no longer available.',
                  'Ekspor ini kedaluwarsa atau tidak lagi tersedia.',
                )
      const currentContext = JSON.stringify(chatContext)
      const current = () =>
        activeIdentity.current === accountId &&
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) ===
          identity
      const isChat = item.type === 'account.chat_message'
      const chatTarget = isChat
        ? chatNoticeTarget(item, session, chatContext, admitted)
        : null
      const unavailable =
        (item.type === 'account.export_ready' && action !== 'download') ||
        (item.type === 'account.news_published' && !announcementCurrent) ||
        (isChat && !chatTarget)
      const acknowledgeOnly =
        item.type === 'account.push_test' ||
        (item.type === 'account.export_ready' && action !== 'download') ||
        (item.type === 'account.news_published' && !announcementCurrent)
      const expired =
        (item.type === 'account.export_ready' && expiryState === 'expired') ||
        (item.type === 'account.news_published' &&
          !!item.news_expires_at &&
          Date.parse(item.news_expires_at) <= now)
      const actionDisabled =
        !admitted ||
        (isChat && !chatTarget) ||
        (acknowledgeOnly && item.read_at !== null)
      const ack = async () => {
        if (item.read_at === null) await mark(item.id)
      }
      const matchesRoute = (
        pathname: string,
        search: Record<string, unknown> = {},
      ) => notificationRouteOpened(pathname, search, router.state.location)
      return {
        id: item.id,
        title:
          item.type === 'account.export_ready'
            ? expiryState === 'expired'
              ? t('Export expired', 'Ekspor kedaluwarsa')
              : action !== 'download'
                ? t('Export unavailable', 'Ekspor tidak tersedia')
                : exportReadyTitle(item.export_feature, t)
            : item.type === 'account.news_published'
              ? announcementCurrent
                ? (item.news_title ?? content.title)
                : expired
                  ? t('Announcement expired', 'Pengumuman kedaluwarsa')
                  : t('Announcement unavailable', 'Pengumuman tidak tersedia')
              : content.title,
        description:
          item.type === 'account.export_ready'
            ? exportDescription
            : item.type === 'account.news_published' && !announcementCurrent
              ? t(
                  'This announcement is no longer available.',
                  'Pengumuman ini tidak lagi tersedia.',
                )
              : isChat && !chatTarget
                ? item.chat_available === true
                  ? t(
                      'Open the conversation from its authorized workspace.',
                      'Buka percakapan dari ruang kerja yang sesuai.',
                    )
                  : t(
                      'This conversation is no longer available.',
                      'Percakapan ini tidak lagi tersedia.',
                    )
                : content.description,
        actionDisabled,
        severity: unavailable ? 'info' : content.severity,
        contextLabel: announcementCurrent
          ? announcementScopeLabel(item.news_scope_kind, t)
          : undefined,
        // Export and announcement titles already convey expiry/availability.
        statusLabel:
          isChat && unavailable
            ? t('Unavailable', 'Tidak tersedia')
            : undefined,
        actionLabel: actionDisabled
          ? undefined
          : action === 'download'
            ? t('Download', 'Unduh')
            : action === 'security'
              ? t('Review account security', 'Tinjau keamanan akun')
              : action === 'chat'
                ? t('Open chat', 'Buka chat')
                : item.type === 'account.news_published' && announcementCurrent
                  ? t('Read announcement', 'Baca pengumuman')
                  : t('Acknowledge notification', 'Akui notifikasi'),
        time: relative(item.created_at),
        timeLabel: format(item.created_at),
        dateTime: item.created_at,
        icon: icons[item.type],
        unread: item.read_at === null,
        onOpen: async () => {
          if (!current() || actionDisabled) return false
          if (action === 'download') return feedback?.download(item.id) ?? false
          if (acknowledgeOnly) {
            // Inbox-only/test/expired items have no destination. Acknowledge once; do not toast stale copy.
            await ack()
            return false
          }
          if (isChat) {
            if (JSON.stringify(chatContextRef.current) !== currentContext)
              return false
            const target = chatNoticeTarget(
              item,
              client.getQueryData<Session>(sessionKey),
              chatContextRef.current,
              admitted,
            )
            if (!target) return false
            if (quickChatOpen.current?.(target)) {
              await ack()
              return true
            }
            const search = {
              conversation: target.conversation,
              ...(target.kind ? { kind: target.kind } : {}),
            }
            if (target.teamId === null) {
              const location = router.buildLocation({ to: '/chat', search })
              await navigateNoticeDestination({ to: '/chat', search })
              if (!matchesRoute(location.pathname, search)) return false
            } else {
              const params = { teamId: target.teamId }
              const location = router.buildLocation({
                to: '/workspace/$teamId/chat',
                params,
                search,
              })
              await navigateNoticeDestination({
                to: '/workspace/$teamId/chat',
                params,
                search,
              })
              if (!matchesRoute(location.pathname, search)) return false
            }
            await ack()
            return true
          }
          if (
            item.type === 'account.news_published' &&
            announcementCurrent &&
            (!item.news_expires_at ||
              Date.parse(item.news_expires_at) > Date.now()) &&
            item.news_announcement_id
          ) {
            const search = { id: item.news_announcement_id }
            if (item.news_team_id) {
              const params = { teamId: item.news_team_id }
              const location = router.buildLocation({
                to: '/workspace/$teamId/announcements',
                params,
                search,
              })
              await navigateNoticeDestination({
                to: '/workspace/$teamId/announcements',
                params,
                search,
              })
              if (!matchesRoute(location.pathname, search)) return false
            } else if (session.state === 'authenticated') {
              const location = router.buildLocation({
                to: '/announcements',
                search,
              })
              await navigateNoticeDestination({ to: '/announcements', search })
              if (!matchesRoute(location.pathname, search)) return false
            } else return false
            await ack()
            return true
          }
          if (action === 'security') {
            const location = router.buildLocation({ to: '/account/security' })
            await navigate()
            if (!matchesRoute(location.pathname)) return false
            await ack()
            return true
          }
          return false
        },
      }
    }),
    unreadCount: query.isError ? undefined : query.data?.pages[0]?.unread_count,
    unreadOnly,
    onFilterChange: setUnreadOnly,
    onOpen: () => {
      setOpened(true)
      setRelativeNow(Date.now())
      void query.refetch()
    },
    onClose: () => setOpened(false),
    pending: query.isPending,
    failed: query.isError,
    busy: busy || query.isFetchingNextPage,
    onRetry: () => void query.refetch(),
    onMarkAll: () => void mark(),
    hasMore: query.hasNextPage,
    onLoadMore: () => void query.fetchNextPage(),
  }
}
