export const portalToastVariants = [
  'success',
  'info',
  'error',
  'warning',
  'plain',
  'loading',
] as const
export type PortalToastVariant = (typeof portalToastVariants)[number]

export function portalToastPresentation({
  variant = 'plain',
  duration,
  showIcon = true,
  dismissible,
  closeButton,
}: {
  variant?: PortalToastVariant
  duration?: number | null
  showIcon?: boolean
  dismissible?: boolean
  closeButton?: boolean
}) {
  const mayDismiss = dismissible ?? variant !== 'loading'
  const requestedDuration =
    duration === undefined ? (variant === 'loading' ? null : 6000) : duration
  const timedDuration =
    typeof requestedDuration === 'number' &&
    Number.isFinite(requestedDuration) &&
    requestedDuration > 0
      ? requestedDuration
      : null
  return {
    variant,
    duration: timedDuration,
    icon: showIcon && variant !== 'plain',
    dismissible: mayDismiss,
    closeButton: mayDismiss && (closeButton ?? variant !== 'loading'),
  }
}

export type PortalToastActionLayout = 'stacked' | 'compact'

/** Compact actions opt in only when the row has no reserved hover/touch close affordance. */
export function portalToastActionLayout({
  requested = 'stacked',
  hasActions,
  closeButton,
}: {
  requested?: PortalToastActionLayout
  hasActions: boolean
  closeButton: boolean
}): PortalToastActionLayout | undefined {
  if (!hasActions) return undefined
  return requested === 'compact' && !closeButton ? 'compact' : 'stacked'
}

export function toastClockPaused({
  hidden,
  focused,
  hovered,
  touchHeld,
  mounted,
  visible,
  front,
  expanded,
  mobile,
}: {
  hidden: boolean
  focused: boolean
  hovered: boolean
  touchHeld: boolean
  mounted: boolean
  visible: boolean
  front: boolean
  expanded: boolean
  mobile: boolean
}) {
  return (
    hidden ||
    focused ||
    hovered ||
    touchHeld ||
    !mounted ||
    !visible ||
    (!front && (mobile || !expanded))
  )
}

export function advanceToastClock(
  remaining: number,
  elapsed: number,
  paused: boolean,
) {
  return paused ? remaining : Math.max(0, remaining - Math.max(0, elapsed))
}

/** The app updates document language when authenticated preferences change. */
export function portalToastDismissLabel(language: string | undefined): string {
  return language?.toLowerCase().split('-')[0] === 'id'
    ? 'Tutup notifikasi'
    : 'Dismiss notification'
}
