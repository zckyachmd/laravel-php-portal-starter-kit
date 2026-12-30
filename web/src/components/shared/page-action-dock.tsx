import {
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronUp, Pin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import './page-action-dock.css'

import {
  PageActionDockHostContext,
  defaultLabels,
  defaultDockMode,
  dockDistanceFromEnd,
  dockScrollSample,
  nextDockScroll,
  type DockScrollTracker,
  type PageActionDockState,
  type DockMode,
  type Labels,
} from './page-action-dock-state'

export function PageActionStatus({
  count,
  title,
  detail,
  state,
}: {
  count?: number
  title: ReactNode
  detail: ReactNode
  state: PageActionDockState
}) {
  return (
    <div
      className="page-action-status"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {count !== undefined && (
        <span className="page-action-count">{count}</span>
      )}
      <div className="page-action-status-copy">
        <span className="page-action-status-title">{title}</span>
        <span className="page-action-status-detail" data-state={state}>
          <span aria-hidden="true" className="page-action-status-dot" />
          <span>{detail}</span>
        </span>
      </div>
    </div>
  )
}

type PageActionLayoutProps = {
  children: ReactNode
  left: ReactNode
  center?: ReactNode
  right: ReactNode
  dirty?: boolean
  busy?: boolean
  valid?: boolean
  conflict?: boolean
  loading?: boolean
  enabled?: boolean
  labels?: Labels
  mode?: DockMode
  onModeChange?: (mode: DockMode) => void
  className?: string
}

/** Actions render in a sibling of the existing shell scrollport, not on top of page content. */
export function PageActionLayout({
  children,
  left,
  center,
  right,
  dirty = false,
  busy = false,
  valid = true,
  conflict = false,
  loading = false,
  enabled = true,
  labels = defaultLabels,
  mode: controlledMode,
  onModeChange,
  className,
}: PageActionLayoutProps) {
  const portal = useContext(PageActionDockHostContext)
  const [localMode, setLocalMode] = useState<DockMode>(defaultDockMode)
  const [autoCollapsed, setAutoCollapsed] = useState(false)
  const dockRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const revealRef = useRef<HTMLButtonElement>(null)
  const pinRef = useRef<HTMLButtonElement>(null)
  const contentId = useId()
  const keyboardReveal = useRef(false)
  const preserveEnd = useRef(false)
  const tracker = useRef<DockScrollTracker | null>(null)
  const previousCollapsed = useRef(false)
  const scrollport = portal?.scrollport
  const mode = controlledMode ?? localMode
  const forcedOpen = dirty || !valid || busy || conflict || loading
  const mustExpand = forcedOpen || mode === 'pinned' || !enabled
  // Clear latent Auto collapse when a safety condition or an explicit pin opens the dock.
  // Clearing the condition must not resurrect a stale collapsed state.
  if (mustExpand && autoCollapsed) setAutoCollapsed(false)
  const collapsed = !mustExpand && autoCollapsed

  const observeScroll = useEffectEvent(() => {
    if (!scrollport) return
    const focus = document.activeElement
    const focusedAction = Boolean(
      focus &&
      (contentRef.current?.contains(focus) ||
        revealRef.current?.contains(focus) ||
        pinRef.current?.contains(focus)),
    )
    const decision = nextDockScroll(
      tracker.current,
      dockScrollSample(scrollport),
      collapsed,
      mustExpand || focusedAction,
    )
    tracker.current = decision.tracker
    if (decision.action === 'collapse') setAutoCollapsed(true)
    else if (decision.action === 'expand') {
      preserveEnd.current = decision.preserveEnd
      setAutoCollapsed(false)
    }
  })
  useEffect(() => {
    if (!scrollport || !enabled) return
    const onScroll = () => observeScroll()
    scrollport.addEventListener('scroll', onScroll, { passive: true })
    // A route or sibling can settle after the initial layout effect. Refresh the
    // geometry before the next deliberate scroll, not on each scroll event.
    const resize = new ResizeObserver(() => {
      const sample = dockScrollSample(scrollport)
      const before = tracker.current?.sample
      if (
        !before ||
        before.viewport !== sample.viewport ||
        before.content !== sample.content
      )
        tracker.current = { sample, travel: 0 }
    })
    resize.observe(scrollport)
    if (scrollport.firstElementChild)
      resize.observe(scrollport.firstElementChild)
    return () => {
      scrollport.removeEventListener('scroll', onScroll)
      resize.disconnect()
    }
  }, [scrollport, enabled])
  useLayoutEffect(() => {
    if (!scrollport || !enabled) {
      tracker.current = null
      preserveEnd.current = false
      previousCollapsed.current = false
      return
    }
    const wasAtEnd =
      tracker.current &&
      tracker.current.sample.content === scrollport.scrollHeight &&
      dockDistanceFromEnd(tracker.current.sample) <= 2
    if (
      !collapsed &&
      previousCollapsed.current &&
      (preserveEnd.current || wasAtEnd)
    ) {
      scrollport.scrollTo({ top: scrollport.scrollHeight, behavior: 'instant' })
    }
    // Rebase after the sibling's height changed before any resulting scroll
    // event can be mistaken for user travel. The scroll listener stays attached.
    tracker.current = { sample: dockScrollSample(scrollport), travel: 0 }
    preserveEnd.current = false
    previousCollapsed.current = collapsed
  }, [collapsed, mustExpand, scrollport, enabled])
  useLayoutEffect(() => {
    if (!collapsed && keyboardReveal.current) {
      keyboardReveal.current = false
      const target =
        dockRef.current?.querySelector<HTMLElement>(
          '[data-slot="page-action-right"] button:not(:disabled), [data-slot="page-action-right"] a[href], [data-slot="page-action-center"] button:not(:disabled)',
        ) ??
        dockRef.current?.querySelector<HTMLElement>(
          '[data-slot="page-action-mode"] button:not(:disabled)',
        )
      target?.focus({ preventScroll: true })
    }
  }, [collapsed])
  // Viewport keyboard can reduce the visual viewport without changing 100dvh on mobile browsers.
  useLayoutEffect(() => {
    if (!enabled || !portal?.host) return
    const panel = portal.host.parentElement
    const viewport = window.visualViewport
    if (!panel || !viewport) return
    const update = () => {
      if (viewport.scale === 1) {
        panel.style.setProperty(
          '--page-action-viewport-height',
          `${Math.min(window.innerHeight, viewport.height)}px`,
        )
      } else {
        panel.style.removeProperty('--page-action-viewport-height')
      }
    }
    update()
    viewport.addEventListener('resize', update)
    window.addEventListener('resize', update)
    return () => {
      viewport.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      panel.style.removeProperty('--page-action-viewport-height')
    }
  }, [enabled, portal?.host])
  const toggleMode = () => {
    const next = mode === 'auto' ? 'pinned' : 'auto'
    if (scrollport)
      tracker.current = { sample: dockScrollSample(scrollport), travel: 0 }
    if (controlledMode === undefined) setLocalMode(next)
    setAutoCollapsed(false)
    onModeChange?.(next)
  }
  const dock = enabled ? (
    <footer
      ref={dockRef}
      className={cn(
        'page-action-dock',
        collapsed ? 'page-action-dock-collapsed' : 'page-action-dock-expanded',
      )}
      data-slot="page-action-dock"
      data-mode={mode}
      data-collapsed={collapsed}
      data-loading={loading || undefined}
      aria-hidden={loading || undefined}
    >
      <div
        id={contentId}
        ref={contentRef}
        className="page-action-content"
        hidden={collapsed}
      >
        <div className="page-action-left" data-slot="page-action-left">
          {left}
        </div>
        {center != null && (
          <div className="page-action-center" data-slot="page-action-center">
            {center}
          </div>
        )}
        <div className="page-action-right" data-slot="page-action-right">
          {right}
        </div>
      </div>
      {collapsed && (
        <button
          ref={revealRef}
          type="button"
          className="page-action-reveal"
          aria-expanded={false}
          aria-controls={contentId}
          aria-label={labels.showActions}
          onClick={(event) => {
            keyboardReveal.current = event.detail === 0
            setAutoCollapsed(false)
          }}
        >
          <span className="page-action-handle">
            <ChevronUp aria-hidden="true" />
            {labels.showActions}
          </span>
        </button>
      )}
      {!collapsed && (
        <div className="page-action-mode" data-slot="page-action-mode">
          {loading ? (
            <Skeleton className="size-11 rounded-md" />
          ) : (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant={mode === 'pinned' ? 'secondary' : 'text'}
                    size="icon"
                    className="page-action-pin size-11 shrink-0"
                    aria-label={
                      mode === 'pinned'
                        ? labels.unpinActions
                        : labels.pinActions
                    }
                    aria-pressed={mode === 'pinned'}
                    aria-controls={contentId}
                    ref={pinRef}
                    onClick={(event) => {
                      // Pointer unpin is explicit permission to Auto-hide; keyboard focus stays safe.
                      if (mode === 'pinned' && event.detail > 0)
                        event.currentTarget.blur()
                      toggleMode()
                    }}
                  >
                    <Pin aria-hidden="true" className="size-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">
                  {mode === 'pinned' ? labels.unpinActions : labels.pinActions}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      )}
    </footer>
  ) : null
  return (
    <>
      <div className={cn('min-w-0', className)}>{children}</div>
      {portal
        ? portal.host && dock
          ? createPortal(dock, portal.host)
          : null
        : dock}
    </>
  )
}

export function PageActionLoadingLayout({
  children,
  enabled = true,
}: {
  children: ReactNode
  enabled?: boolean
}) {
  return (
    <PageActionLayout
      loading
      busy
      enabled={enabled}
      left={
        <div className="space-y-2">
          <Skeleton className="h-4 w-32 max-w-full" />
          <Skeleton className="h-3 w-24 max-w-full" />
        </div>
      }
      right={
        <>
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-32" />
        </>
      }
    >
      {children}
    </PageActionLayout>
  )
}
