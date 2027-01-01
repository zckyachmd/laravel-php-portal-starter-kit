import type {
  ExportNoticeFeature,
  PortalAccountNotification,
} from './account-notifications.ts'

type Translate = (english: string, indonesian: string) => string
export type NoticeContent = {
  title: string
  description: string
  category: 'security' | 'exports' | 'announcements' | 'chat' | 'test'
  severity: 'success' | 'info' | 'warning'
  action: 'security' | 'download' | 'announcement' | 'chat' | 'acknowledge'
}

/** Only semantic intent; current source authorization decides whether an action is available. */
export function notificationContent(
  type: PortalAccountNotification['type'],
  t: Translate,
): NoticeContent {
  switch (type) {
    case 'account.authenticator_activated':
      return {
        title: t('Authenticator activated', 'Autentikator diaktifkan'),
        description: t(
          'Your authenticator is now active.',
          'Autentikator akun Anda kini aktif.',
        ),
        category: 'security',
        severity: 'info',
        action: 'security',
      }
    case 'account.recovery_codes_replaced':
      return {
        title: t('Recovery codes replaced', 'Kode pemulihan diganti'),
        description: t(
          'Your recovery code set was renewed.',
          'Kode pemulihan akun Anda diperbarui.',
        ),
        category: 'security',
        severity: 'info',
        action: 'security',
      }
    case 'account.password_changed':
      return {
        title: t('Password changed', 'Kata sandi diubah'),
        description: t(
          'Your account password was updated.',
          'Kata sandi akun Anda diperbarui.',
        ),
        category: 'security',
        severity: 'info',
        action: 'security',
      }
    case 'account.authenticator_reset_by_admin':
      return {
        title: t(
          'Authenticator reset by administrator',
          'Autentikator direset oleh administrator',
        ),
        description: t(
          'Your sessions ended. Sign in with your retained passkey and review account security.',
          'Sesi Anda diakhiri. Masuk dengan passkey yang dipertahankan dan tinjau keamanan akun.',
        ),
        category: 'security',
        severity: 'warning',
        action: 'security',
      }
    case 'account.passkeys_removed_by_admin':
      return {
        title: t(
          'Passkeys removed by administrator',
          'Passkey dihapus oleh administrator',
        ),
        description: t(
          'Your sessions ended. Sign in with your password and authenticator.',
          'Sesi Anda diakhiri. Masuk dengan kata sandi dan autentikator.',
        ),
        category: 'security',
        severity: 'warning',
        action: 'security',
      }
    case 'account.export_ready':
      return {
        title: t('Export ready', 'Ekspor siap'),
        description: t(
          'An export you requested has finished.',
          'Ekspor yang Anda minta telah selesai.',
        ),
        category: 'exports',
        severity: 'success',
        action: 'download',
      }
    case 'account.news_published':
      return {
        title: t('New announcement', 'Pengumuman baru'),
        description: t(
          'A new announcement is available.',
          'Pengumuman baru tersedia.',
        ),
        category: 'announcements',
        severity: 'info',
        action: 'announcement',
      }
    case 'account.chat_message':
      return {
        title: t('New chat message', 'Pesan chat baru'),
        description: t(
          'A new chat message is available.',
          'Pesan chat baru tersedia.',
        ),
        category: 'chat',
        severity: 'info',
        action: 'chat',
      }
    case 'account.push_test':
      return {
        title: t('Test notification', 'Notifikasi uji coba'),
        description: t(
          'You requested a browser notification test.',
          'Anda meminta uji coba notifikasi browser.',
        ),
        category: 'test',
        severity: 'info',
        action: 'acknowledge',
      }
  }
}

export function exportFeatureLabel(
  feature: ExportNoticeFeature | undefined,
  t: Translate,
): string | undefined {
  switch (feature) {
    case 'logs.activity':
      return t('Activity log', 'Log aktivitas')
    case 'logs.audit':
      return t('Audit log', 'Log audit')
    case 'teams.activity':
      return t('Team activity', 'Aktivitas tim')
    case 'teams.audit':
      return t('Team audit', 'Audit tim')
    case 'announcements.readers':
      return t('Announcement readers', 'Pembaca pengumuman')
    default:
      return undefined
  }
}

export function announcementScopeLabel(
  scope: 'global' | 'teams' | undefined,
  t: Translate,
): string | undefined {
  return scope === 'global'
    ? t('Global announcement', 'Pengumuman global')
    : scope === 'teams'
      ? t('Team announcement', 'Pengumuman tim')
      : undefined
}

/** Authorized feature metadata is optional. Never infer a feature for an unavailable export. */
export function exportReadyTitle(
  feature: ExportNoticeFeature | undefined,
  t: Translate,
): string {
  const label = exportFeatureLabel(feature, t)
  return label
    ? t(`${label} export ready`, `Ekspor ${label} siap`)
    : notificationContent('account.export_ready', t).title
}
