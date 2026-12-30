import { toast } from 'sonner'
import { TimedToast, type PortalToastOptions } from './portal-toast'
import { portalToastPresentation } from './portal-toast-state'
/** Use Sonner's native stack, but own the timer for action surfaces so its visible progress matches dismissal. */
let sequence = 0
export function notifyPortal(options: PortalToastOptions) {
  // Let Sonner manage the stack. A transient mobile acknowledgment must not
  // silently discard an unrelated persistent, actionable notification.
  const revision = ++sequence
  const presentation = portalToastPresentation(options)
  return toast.custom(
    (id) => <TimedToast revision={revision} id={id} {...options} />,
    {
      id: options.operationId,
      // Native Sonner updates merge fields. Clear them when replacing a native
      // loading/action toast so the custom card never inherits old copy/actions.
      description: undefined,
      action: undefined,
      cancel: undefined,
      icon: null,
      onDismiss: undefined,
      onAutoClose: undefined,
      dismissible: presentation.dismissible,
      richColors: false,
      invert: false,
      style: undefined,
      className: undefined,
      classNames: undefined,
      descriptionClassName: undefined,
      actionButtonStyle: undefined,
      cancelButtonStyle: undefined,
      duration: Infinity,
      closeButton: false,
      unstyled: true,
    },
  )
}
