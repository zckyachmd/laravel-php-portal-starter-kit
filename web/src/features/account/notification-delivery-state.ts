import type { PortalNotificationPreferences } from './api/account-notification-preferences.ts'

/** The mandatory inbox is independent of optional, device-eligible browser delivery. */
export function optionalDeliveryState(
  preferences: PortalNotificationPreferences | undefined,
  categoryKey: 'announcements' | 'chat',
  devicePushActive: boolean,
) {
  const category = preferences?.categories.find(
    (item) => item.key === categoryKey,
  )
  const requiredInbox =
    category?.channels.some(
      (channel) =>
        channel.key === 'in_app' &&
        channel.enabled &&
        channel.available &&
        !channel.configurable,
    ) === true
  const browser = category?.channels.find(
    (channel) => channel.key === 'browser_push',
  )
  return {
    requiredInbox,
    optionalBrowser:
      requiredInbox &&
      devicePushActive &&
      browser?.available === true &&
      browser.configurable
        ? browser
        : null,
  }
}

export function announcementDeliveryState(
  preferences: PortalNotificationPreferences | undefined,
  devicePushActive: boolean,
) {
  return optionalDeliveryState(preferences, 'announcements', devicePushActive)
}
