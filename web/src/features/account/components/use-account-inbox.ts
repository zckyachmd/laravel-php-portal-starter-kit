import { useNavigate } from '@tanstack/react-router'
import {
  exportExpiryState,
  formatExportExpiry,
} from '../api/export-expiry-state'
import { useExportExpiryClock } from './use-export-expiry-clock'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import {
  Bell,
  Download,
  KeyRound,
  LockKeyhole,
  Megaphone,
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
import { notificationAction } from '../api/notification-action-state'
import {
  accountInboxPrefix,
  useAccountInboxPages,
} from '../api/account-inbox-query'
import { useExportFeedback } from './export-feedback'
import { markAccountNotificationsRead } from '../api/account-notifications'

export function useAccountInbox(
  accountId: string,
  activeIdentity: React.RefObject<string>,
  timezone: string | undefined,
  navigate: () => void,
): PortalInbox {
  const { t, language } = useAuthLanguage()
  const client = useQueryClient()
  const navigateNews = useNavigate()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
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
  const labels = {
    'account.authenticator_activated': [
      t('Authenticator activated', 'Autentikator diaktifkan'),
      t(
        'Your authenticator is now active.',
        'Autentikator akun Anda kini aktif.',
      ),
    ],
    'account.recovery_codes_replaced': [
      t('Recovery codes replaced', 'Kode pemulihan diganti'),
      t(
        'Your recovery code set was renewed.',
        'Kode pemulihan akun Anda diperbarui.',
      ),
    ],
    'account.authenticator_reset_by_admin': [
      t(
        'Authenticator reset by administrator',
        'Autentikator direset oleh administrator',
      ),
      t(
        'Your authenticator was reset and sessions ended. Sign in with your retained passkey and review account security.',
        'Autentikator Anda direset dan sesi diakhiri. Masuk dengan passkey yang dipertahankan dan tinjau keamanan akun.',
      ),
    ],
    'account.passkeys_removed_by_admin': [
      t(
        'Passkeys removed by administrator',
        'Passkey dihapus oleh administrator',
      ),
      t(
        'Your passkeys were removed and sessions ended. Sign in with your password and authenticator.',
        'Passkey Anda dihapus dan sesi diakhiri. Masuk dengan kata sandi dan autentikator.',
      ),
    ],
    'account.news_published': [
      t('New announcement', 'Pengumuman baru'),
      t(
        'A new announcement is available in Announcements.',
        'Pengumuman baru tersedia di Pengumuman.',
      ),
    ],
    'account.export_ready': [
      t('Export ready', 'Ekspor siap'),
      t(
        'An export you requested has finished.',
        'Ekspor yang Anda minta telah selesai.',
      ),
    ],
    'account.push_test': [
      t('Test notification', 'Notifikasi uji coba'),
      t(
        'You requested a browser notification test.',
        'Anda meminta uji coba notifikasi browser.',
      ),
    ],
    'account.password_changed': [
      t('Password changed', 'Kata sandi diubah'),
      t(
        'Your account password was updated.',
        'Kata sandi akun Anda diperbarui.',
      ),
    ],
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
    records.map((item) => item.download_expires_at),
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
    const elapsed = Math.max(0, (Date.now() - Date.parse(instant)) / 1000)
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
  }
  return {
    items: records.map((item) => {
      const identity = authBoundaryIdentity(session)
      const admitted = !query.isError && feedback?.available === true
      const expiryState = exportExpiryState(
        item.download_expires_at,
        item.download_available === true,
        now,
      )
      const action = notificationAction(
        { ...item, download_available: expiryState === 'available' },
        admitted,
      )
      const expiry = item.download_expires_at
        ? formatExportExpiry(item.download_expires_at, language, timezone)
        : undefined
      const exportDescription =
        action === 'download'
          ? expiry
            ? t(`Expires ${expiry}`, `Berlaku hingga ${expiry}`)
            : labels[item.type][1]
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
      const current = () =>
        activeIdentity.current === accountId &&
        authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) ===
          identity
      return {
        id: item.id,
        title:
          item.type === 'account.export_ready'
            ? expiryState === 'expired'
              ? t('Export expired', 'Ekspor kedaluwarsa')
              : action !== 'download'
                ? t('Export unavailable', 'Ekspor tidak tersedia')
                : labels[item.type][0]
            : labels[item.type][0],
        description:
          item.type === 'account.export_ready'
            ? exportDescription
            : item.type === 'account.news_published' &&
                item.news_available !== true
              ? t(
                  'This announcement is no longer available.',
                  'Pengumuman ini tidak lagi tersedia.',
                )
              : labels[item.type][1],
        actionDisabled: !admitted,
        actionLabel: !admitted
          ? undefined
          : action === 'download'
            ? t('Download', 'Unduh')
            : action === 'security'
              ? t('Review account security', 'Tinjau keamanan akun')
              : item.type === 'account.news_published' &&
                  item.news_available === true
                ? t('Read announcement', 'Baca pengumuman')
                : item.read_at === null
                  ? t('Mark as read', 'Tandai dibaca')
                  : t('View status', 'Lihat status'),
        time: relative(item.created_at),
        timeLabel: format(item.created_at),
        icon: icons[item.type],
        unread: item.read_at === null,
        onOpen: async () => {
          if (!current() || !admitted) return false
          if (action === 'download') return feedback?.download(item.id) ?? false
          if (item.read_at === null && !(await mark(item.id))) return false
          if (!current()) return false
          if (
            item.type === 'account.news_published' &&
            item.news_available === true &&
            item.news_announcement_id
          ) {
            if (item.news_team_id)
              void navigateNews({
                to: '/workspace/$teamId/news',
                params: { teamId: item.news_team_id },
                search: { id: item.news_announcement_id },
              })
            else if (session.state === 'authenticated')
              void navigateNews({
                to: '/news',
                search: { id: item.news_announcement_id },
              })
            else return false
            return true
          }
          if (action === 'security') {
            navigate()
            return true
          }
          // Test/expired notices have no destination; acknowledgment leaves the inbox visible.
          if (item.read_at !== null)
            notifyPortal({
              title:
                action === 'acknowledge'
                  ? labels[item.type][0]
                  : t(
                      'Export no longer available',
                      'Ekspor tidak lagi tersedia',
                    ),
              description:
                action === 'acknowledge'
                  ? labels[item.type][1]
                  : exportDescription,
              variant: 'info',
              operationId: 'account.notification-status:' + item.id,
            })
          return false
        },
      }
    }),
    unreadCount: query.isError ? undefined : query.data?.pages[0]?.unread_count,
    unreadOnly,
    onFilterChange: setUnreadOnly,
    onOpen: () => void query.refetch(),
    pending: query.isPending,
    failed: query.isError,
    busy: busy || query.isFetchingNextPage,
    onRetry: () => void query.refetch(),
    onMarkAll: () => void mark(),
    hasMore: query.hasNextPage,
    onLoadMore: () => void query.fetchNextPage(),
  }
}
