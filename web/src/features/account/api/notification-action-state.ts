import type { PortalAccountNotification } from './account-notifications.ts'
export type NotificationAction =
  'download' | 'security' | 'acknowledge' | 'unavailable'
/** Only registered, admitted notification actions; never accept a URL or callback from a payload. */
export function notificationAction(
  notice: Pick<PortalAccountNotification, 'type' | 'download_available'>,
  admitted: boolean,
): NotificationAction {
  if (!admitted) return 'unavailable'
  switch (notice.type) {
    case 'account.export_ready':
      return notice.download_available === true ? 'download' : 'unavailable'
    case 'account.authenticator_activated':
    case 'account.recovery_codes_replaced':
    case 'account.authenticator_reset_by_admin':
    case 'account.passkeys_removed_by_admin':
    case 'account.password_changed':
      return 'security'
    case 'account.news_published':
    case 'account.push_test':
      return 'acknowledge'
  }
  return 'unavailable'
}
