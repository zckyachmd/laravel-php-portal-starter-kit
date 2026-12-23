import { toast } from 'sonner'
import { TimedToast, type PortalToastOptions } from './portal-toast'
/** Use Sonner's native stack, but own the timer for action surfaces so its visible progress matches dismissal. */
export function notifyPortal(options: PortalToastOptions) {
  return toast.custom((id) => <TimedToast id={id} {...options} />, {
    duration: Infinity,
    closeButton: false,
  })
}
