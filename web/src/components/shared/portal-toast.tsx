import { useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { portalToastIcons } from './portal-toast-icons'
import {
  advanceToastClock,
  portalToastActionLayout,
  type PortalToastActionLayout,
  portalToastPresentation,
  portalToastDismissLabel,
  toastClockPaused,
  type PortalToastVariant,
} from './portal-toast-state'

type ToastAction = {
  label: string
  onSelect?: () => unknown
}
interface PortalToastBase {
  title: string
  description?: string
  duration?: number | null
  showIcon?: boolean
  dismissible?: boolean
  closeButton?: boolean
  onOpen?: () => unknown
  action?: ToastAction
  actionLayout?: PortalToastActionLayout
  cancel?: ToastAction
  dismissLabel?: string
}
export type PortalToastOptions = PortalToastBase &
  (
    | { variant: 'loading'; operationId: string }
    | { variant?: Exclude<PortalToastVariant, 'loading'>; operationId?: string }
  )
export function TimedToast({
  id,
  revision,
  title,
  description,
  variant,
  duration,
  showIcon,
  closeButton,
  dismissible,
  onOpen,
  action,
  actionLayout,
  cancel,
  dismissLabel,
  operationId,
}: { id: string | number; revision: number } & PortalToastOptions) {
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const selecting = useRef(false)
  const activeRevision = useRef(revision)
  const mounted = useRef(true)
  const [actionPending, setActionPending] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)
  const [actionRevision, setActionRevision] = useState(revision)
  if (actionRevision !== revision) {
    setActionRevision(revision)
    setActionPending(false)
    setActionFailed(false)
  }
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useLayoutEffect(() => {
    activeRevision.current = revision
    selecting.current = false
  }, [revision])
  const language =
    typeof document === 'undefined' ? undefined : document.documentElement.lang
  const localizedDismiss = dismissLabel ?? portalToastDismissLabel(language)
  const indonesian = language?.toLowerCase().split('-')[0] === 'id'
  const presentation = portalToastPresentation({
    variant,
    duration,
    showIcon,
    closeButton,
    dismissible,
  })
  const timedDuration = presentation.duration
  useLayoutEffect(() => {
    if (timedDuration === null) return
    let remain = timedDuration
    let last = performance.now()
    let frame = 0
    let touchHeld = false
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const mobile = window.matchMedia('(max-width: 640px)')
    const hover = window.matchMedia('(hover: hover)')
    const element = root.current
    if (bar.current) bar.current.style.transform = 'scaleX(1)'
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
      const host = element?.closest<HTMLElement>('[data-sonner-toaster]')
      const item = element?.closest<HTMLElement>('[data-sonner-toast]')
      const paused = toastClockPaused({
        hidden: document.hidden,
        focused: !!host?.contains(document.activeElement),
        hovered: !!host?.matches(':hover') && hover.matches,
        touchHeld,
        mounted: item?.dataset.mounted === 'true',
        visible: item?.dataset.visible === 'true',
        front: item?.dataset.front === 'true',
        expanded: item?.dataset.expanded === 'true',
        mobile: mobile.matches,
      })
      remain = advanceToastClock(
        remain,
        now - last,
        paused || selecting.current,
      )
      last = now
      if (bar.current && !reducedMotion.matches)
        bar.current.style.transform = 'scaleX(' + remain / timedDuration + ')'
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
  }, [timedDuration, id, revision])
  const Icon =
    presentation.icon && presentation.variant !== 'plain'
      ? portalToastIcons[presentation.variant]
      : null
  const clickable = !!onOpen && !action && !cancel
  const contents = (
    <>
      {Icon && (
        <Icon
          className={cn(
            'portal-toast-icon',
            presentation.variant === 'loading' &&
              'animate-spin motion-reduce:animate-none',
          )}
          aria-hidden="true"
        />
      )}
      <span className="portal-toast-message">
        <strong className="portal-toast-title">{title}</strong>
        {description && (
          <span className="portal-toast-description">{description}</span>
        )}
      </span>
    </>
  )
  const select = async (callback?: ToastAction['onSelect']) => {
    if (selecting.current) return
    selecting.current = true
    const selectedRevision = activeRevision.current
    const stillCurrent = () =>
      mounted.current && selectedRevision === activeRevision.current
    setActionFailed(false)
    try {
      const result = callback?.()
      if (
        result !== null &&
        (typeof result === 'object' || typeof result === 'function') &&
        typeof (result as PromiseLike<unknown>).then === 'function'
      ) {
        setActionPending(true)
        if ((await (result as PromiseLike<unknown>)) === false) {
          if (stillCurrent()) setActionFailed(true)
          return
        }
      }
      if (stillCurrent()) toast.dismiss(id)
    } catch {
      if (stillCurrent()) setActionFailed(true)
    } finally {
      if (stillCurrent()) {
        selecting.current = false
        setActionPending(false)
      }
    }
  }
  return (
    <div
      className="portal-toast"
      ref={root}
      data-portal-operation={operationId}
      aria-busy={actionPending || undefined}
      data-portal-variant={presentation.variant}
      data-portal-close={presentation.closeButton || undefined}
      data-portal-action-layout={portalToastActionLayout({
        requested: actionLayout,
        hasActions: !!(action || cancel),
        closeButton: presentation.closeButton,
      })}
    >
      {clickable ? (
        <button
          type="button"
          className="portal-toast-content text-left"
          disabled={actionPending}
          onClick={() => void select(onOpen)}
        >
          {contents}
        </button>
      ) : (
        <div className="portal-toast-content">{contents}</div>
      )}
      {(action || cancel) && (
        <div className="portal-toast-actions">
          {cancel && (
            <Button
              type="button"
              variant="text"
              size="xs"
              className="portal-toast-action"
              disabled={actionPending}
              onClick={() => void select(cancel.onSelect)}
            >
              {cancel.label}
            </Button>
          )}
          {action && (
            <Button
              type="button"
              size="xs"
              className="portal-toast-action"
              disabled={actionPending}
              onClick={() => void select(action.onSelect)}
            >
              {action.label}
            </Button>
          )}
        </div>
      )}
      {actionPending && (
        <span className="portal-toast-action-status" role="status">
          {indonesian ? 'Memproses…' : 'Processing…'}
        </span>
      )}
      {actionFailed && (
        <span
          className="portal-toast-action-status text-destructive"
          role="status"
        >
          {indonesian
            ? 'Tindakan belum selesai. Coba lagi.'
            : 'Action was not completed. Try again.'}
        </span>
      )}
      {presentation.closeButton && (
        <Button
          variant="text"
          size="icon-xs"
          className="portal-toast-close"
          type="button"
          aria-label={localizedDismiss}
          onClick={() => toast.dismiss(id)}
        >
          <X size={14} aria-hidden="true" />
        </Button>
      )}
      {timedDuration !== null && (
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
