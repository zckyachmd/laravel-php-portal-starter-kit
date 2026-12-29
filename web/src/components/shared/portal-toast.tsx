import { useEffect, useRef, type ReactNode } from 'react'
import { CheckCircle2, Info, X, XCircle, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
type ToastVariant = 'success' | 'info' | 'error' | 'warning' | 'plain'
export interface PortalToastOptions {
  title: string
  description?: string
  variant?: ToastVariant
  duration?: number | null
  onOpen?: () => void
  operationId?: string
  dismissLabel?: string
}
const icons = {
  success: CheckCircle2,
  info: Info,
  error: XCircle,
  warning: TriangleAlert,
}
export function TimedToast({
  id,
  title,
  description,
  variant = 'plain',
  duration = 6000,
  onOpen,
  dismissLabel = 'Dismiss notification',
  operationId,
}: { id: string | number } & PortalToastOptions) {
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (duration === null || duration <= 0) return
    let remain = duration
    let last = performance.now()
    let frame = 0
    let touchHeld = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const element = root.current
    const touchStart = (event: PointerEvent) => {
      if (event.pointerType === 'touch') touchHeld = true
    }
    const touchEnd = () => {
      touchHeld = false
    }
    element?.addEventListener('pointerdown', touchStart)
    window.addEventListener('pointerup', touchEnd)
    window.addEventListener('pointercancel', touchEnd)
    const reset = () => {
      last = performance.now()
      touchHeld = false
    }
    const tick = (now: number) => {
      const host = root.current?.closest('[data-sonner-toaster]')
      const paused =
        document.hidden ||
        touchHeld ||
        !!host?.matches(':hover') ||
        !!host?.contains(document.activeElement)
      if (!paused) remain = Math.max(0, remain - (now - last))
      last = now
      if (bar.current && !reducedMotion.matches)
        bar.current.style.transform = 'scaleX(' + remain / duration + ')'
      if (remain <= 0) {
        toast.dismiss(id)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    document.addEventListener('visibilitychange', reset)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', reset)
      element?.removeEventListener('pointerdown', touchStart)
      window.removeEventListener('pointerup', touchEnd)
      window.removeEventListener('pointercancel', touchEnd)
    }
  }, [duration, id])
  const Icon = variant === 'plain' ? null : icons[variant]
  const contents: ReactNode = (
    <>
      {Icon && (
        <Icon
          aria-hidden="true"
          className={cn(
            'mt-0.5 size-4 shrink-0',
            variant === 'success'
              ? 'text-success'
              : variant === 'error'
                ? 'text-destructive'
                : variant === 'warning'
                  ? 'text-warning'
                  : 'text-sidebar-primary',
          )}
        />
      )}
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-medium">{title}</strong>
        {description && (
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {description}
          </span>
        )}
      </span>
    </>
  )
  return (
    <div
      className="portal-toast"
      ref={root}
      data-portal-operation={operationId}
    >
      {onOpen ? (
        <button
          type="button"
          className="portal-toast-content text-left [@media(hover:none)]:!pr-12"
          onClick={() => {
            toast.dismiss(id)
            onOpen()
          }}
        >
          {contents}
        </button>
      ) : (
        <div
          className="portal-toast-content [@media(hover:none)]:!pr-12"
          role={variant === 'error' ? 'alert' : 'status'}
        >
          {contents}
        </div>
      )}
      <button
        className="portal-toast-close [@media(hover:none)]:!size-11 [@media(hover:none)]:!right-0 [@media(hover:none)]:!top-0"
        type="button"
        aria-label={dismissLabel}
        onClick={() => toast.dismiss(id)}
      >
        <X size={12} aria-hidden="true" />
      </button>
      {duration !== null && duration > 0 && (
        <div
          className="portal-toast-timer motion-reduce:hidden"
          aria-hidden="true"
        >
          <div ref={bar} />
        </div>
      )}
    </div>
  )
}
