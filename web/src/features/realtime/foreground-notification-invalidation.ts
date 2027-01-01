// Only the private subscription emits this signal. Polling, focus restoration
// and local/cross-tab read updates must not initiate new foreground delivery.
const listeners = new Set<() => void>()

export function subscribeForegroundNotificationInvalidation(
  listener: () => void,
) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitForegroundNotificationInvalidation() {
  for (const listener of [...listeners]) listener()
}
