import { toast } from 'sonner'
import { TimedToast, type PortalToastOptions } from './portal-toast'
/** Use Sonner's native stack, but own the timer for action surfaces so its visible progress matches dismissal. */
let sequence = 0
export function notifyPortal(options: PortalToastOptions) {
  // Retain only the latest mobile feedback. Updating the same operation keeps
  // its identity and restarts the timer without a second notification.
  if (window.matchMedia('(max-width: 640px)').matches) {
    for (const active of toast.getToasts()) {
      if (active.id !== options.operationId) toast.dismiss(active.id)
    }
  }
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
