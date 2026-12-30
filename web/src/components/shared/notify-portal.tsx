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
      duration: Infinity,
      closeButton: false,
      unstyled: true,
    },
  )
}
