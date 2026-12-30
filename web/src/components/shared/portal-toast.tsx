import { useEffect, useRef, type ReactNode } from 'react'
import {
  CheckCircle2,
  Info,
  X,
  XCircle,
  TriangleAlert,
  LoaderCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
type ToastVariant =
  'success' | 'info' | 'error' | 'warning' | 'plain' | 'loading'
export interface PortalToastOptions {
  title: string
  description?: string
  variant?: ToastVariant
  duration?: number | null
  onOpen?: () => void
  action?: { label: string; onSelect: () => void }
  operationId?: string
  dismissLabel?: string
}
const icons = {
  success: CheckCircle2,
  info: Info,
  error: XCircle,
  warning: TriangleAlert,
  loading: LoaderCircle,
}
export function TimedToast({
  id,
  title,
  description,
  variant = 'plain',
  duration = 6000,
  onOpen,
  action,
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
            variant === 'loading' && 'animate-spin motion-reduce:animate-none',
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
        <strong className="block text-[13px] leading-[1.4] font-semibold">
          {title}
        </strong>
        {description && (
          <span className="mt-0.5 block text-xs leading-[1.5] text-muted-foreground">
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
      {onOpen && !action ? (
        <button
          type="button"
          className="portal-toast-content text-left"
          onClick={() => {
            toast.dismiss(id)
            onOpen()
          }}
        >
          {contents}
        </button>
      ) : (
        <div
          className="portal-toast-content"
          role={variant === 'error' ? 'alert' : 'status'}
        >
          {contents}
          {action && (
            <button
              type="button"
              className="portal-toast-action"
              onClick={() => {
                toast.dismiss(id)
                action.onSelect()
              }}
            >
              {action.label}
            </button>
          )}
        </div>
      )}
      <button
        className="portal-toast-close"
        type="button"
        aria-label={dismissLabel}
        onClick={() => toast.dismiss(id)}
      >
        <X size={14} aria-hidden="true" />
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
