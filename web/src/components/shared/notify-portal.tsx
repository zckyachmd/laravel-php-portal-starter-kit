import { toast } from 'sonner'
import { TimedToast, type PortalToastOptions } from './portal-toast'
/** Use Sonner's native stack, but own the timer for action surfaces so its visible progress matches dismissal. */
let sequence = 0
export function notifyPortal(options: PortalToastOptions) {
  // Let Sonner manage the stack. A transient mobile acknowledgment must not
  // silently discard an unrelated persistent, actionable notification.
  const revision = ++sequence
  return toast.custom(
    (id) => <TimedToast key={revision} id={id} {...options} />,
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
      dismissible: true,
      duration: Infinity,
      closeButton: false,
      unstyled: true,
    },
  )
}
