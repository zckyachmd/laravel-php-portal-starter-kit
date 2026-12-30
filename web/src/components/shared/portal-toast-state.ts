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
