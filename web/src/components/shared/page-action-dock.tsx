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
import { ChevronUp, Lock, LockOpen } from 'lucide-react'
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
  dockAutoAvailable,
  DOCK_SETTLE_MS,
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
      data-state={state}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {count !== undefined && (
        <span className="page-action-count">{count}</span>
      )}
      <div className="page-action-status-copy">
        <span className="page-action-status-title">{title}</span>
        {state !== 'clean' && (
          <span className="page-action-status-detail" data-state={state}>
            <span aria-hidden="true" className="page-action-status-dot" />
            <span>{detail}</span>
          </span>
        )}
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
  const [autoAvailable, setAutoAvailable] = useState(false)
  const dockRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const revealRef = useRef<HTMLButtonElement>(null)
  const lockRef = useRef<HTMLButtonElement>(null)
  const contentId = useId()
  const keyboardReveal = useRef(false)
  const preserveEnd = useRef(false)
  const transitionTop = useRef<number | null>(null)
  const tracker = useRef<DockScrollTracker | null>(null)
  const settleTimer = useRef<number | null>(null)
  const expandedHostHeight = useRef<number | null>(null)
  const lastWidth = useRef<number | null>(null)
  const previousCollapsed = useRef(false)
  const scrollport = portal?.scrollport
  const mode = controlledMode ?? localMode
  const forcedOpen = dirty || !valid || busy || conflict || loading
  const mustExpand =
    forcedOpen || mode === 'pinned' || !enabled || !autoAvailable
  // Clear latent Auto collapse when a safety condition or an explicit lock opens the dock.
  // Clearing the condition must not resurrect a stale collapsed state.
  if (mustExpand && autoCollapsed) setAutoCollapsed(false)
  const collapsed = !mustExpand && autoCollapsed

  const cancelGesture = () => {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current)
    settleTimer.current = null
  }
  const focusInDock = () => {
    const focus = document.activeElement
    return Boolean(
      focus &&
      (contentRef.current?.contains(focus) ||
        revealRef.current?.contains(focus) ||
        lockRef.current?.contains(focus)),
    )
  }
  const measureAvailability = useEffectEvent(() => {
    if (!scrollport || !enabled || !portal?.host) return
    const hostHeight = portal.host.offsetHeight
    if (!collapsed) expandedHostHeight.current = hostHeight
    const sample = dockScrollSample(scrollport)
    const expandedViewport = Math.max(
      1,
      sample.viewport + hostHeight - (expandedHostHeight.current ?? hostHeight),
    )
    const next = dockAutoAvailable(
      { ...sample, viewport: expandedViewport },
      autoAvailable,
    )
    if (next !== autoAvailable) setAutoAvailable(next)
  })
  const settleScroll = useEffectEvent(
    (decision: ReturnType<typeof nextDockScroll>) => {
      settleTimer.current = null
      if (!scrollport) return
      const sample = dockScrollSample(scrollport)
      tracker.current = { sample, travel: 0 }
      if (
        mustExpand ||
        focusInDock() ||
        !decision.action ||
        Math.abs(sample.top - decision.tracker.sample.top) > 1 ||
        sample.viewport !== decision.tracker.sample.viewport ||
        sample.content !== decision.tracker.sample.content
      )
        return
      transitionTop.current = sample.top
      if (decision.action === 'collapse') setAutoCollapsed(true)
      else {
        preserveEnd.current = decision.preserveEnd
        setAutoCollapsed(false)
      }
    },
  )
  const observeScroll = useEffectEvent(() => {
    if (!scrollport) return
    cancelGesture()
    const blocked = mustExpand || focusInDock()
    const decision = nextDockScroll(
      tracker.current,
      dockScrollSample(scrollport),
      collapsed,
      blocked,
      Math.max(64, (dockRef.current?.offsetHeight ?? 44) - 44 + 64 + 8),
    )
    tracker.current = decision.tracker
    // Trackpad/touch momentum can reverse many times before settling. Nothing
    // changes height during that burst; small gestures expire independently.
    if (!blocked)
      settleTimer.current = window.setTimeout(
        () => settleScroll(decision),
        DOCK_SETTLE_MS,
      )
  })
  const observeGeometry = useEffectEvent(() => {
    if (!scrollport) return
    const sample = dockScrollSample(scrollport)
    const before = tracker.current?.sample
    const width = scrollport.clientWidth
    if (
      lastWidth.current !== null &&
      lastWidth.current !== width &&
      collapsed
    ) {
      // Re-measure the real expanded layout after a responsive breakpoint.
      setAutoCollapsed(false)
    }
    lastWidth.current = width
    if (
      !before ||
      before.viewport !== sample.viewport ||
      before.content !== sample.content
    ) {
      cancelGesture()
      tracker.current = { sample, travel: 0 }
    }
    measureAvailability()
  })
  useEffect(() => {
    if (!scrollport || !enabled) return
    const onScroll = () => observeScroll()
    const onGeometry = () => observeGeometry()
    scrollport.addEventListener('scroll', onScroll, { passive: true })
    const resize = new ResizeObserver(onGeometry)
    resize.observe(scrollport)
    if (scrollport.firstElementChild)
      resize.observe(scrollport.firstElementChild)
    if (portal?.host) resize.observe(portal.host)
    return () => {
      scrollport.removeEventListener('scroll', onScroll)
      resize.disconnect()
      cancelGesture()
    }
  }, [scrollport, enabled, portal?.host])
  useLayoutEffect(() => {
    cancelGesture()
    if (!scrollport || !enabled) {
      tracker.current = null
      preserveEnd.current = false
      transitionTop.current = null
      previousCollapsed.current = false
      expandedHostHeight.current = null
      lastWidth.current = null
      return
    }
    const wasAtEnd =
      tracker.current &&
      tracker.current.sample.content === scrollport.scrollHeight &&
      dockDistanceFromEnd(tracker.current.sample) <= 2
    if (previousCollapsed.current !== collapsed) {
      const top =
        !collapsed && (preserveEnd.current || wasAtEnd)
          ? Math.max(0, scrollport.scrollHeight - scrollport.clientHeight)
          : transitionTop.current
      // A single layout change may resize the scrollport; keep the content at
      // the same scroll anchor. Do not interrupt native scroll momentum when
      // the browser has already preserved the position.
      if (top !== null && Math.abs(scrollport.scrollTop - top) > 1)
        scrollport.scrollTo({ top, behavior: 'instant' })
      transitionTop.current = null
    }
    // Rebase after the sibling's height changed before any resulting scroll
    // event can be mistaken for user travel. The scroll listener stays attached.
    tracker.current = { sample: dockScrollSample(scrollport), travel: 0 }
    preserveEnd.current = false
    previousCollapsed.current = collapsed
    measureAvailability()
  }, [collapsed, mustExpand, scrollport, enabled, autoAvailable])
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
    cancelGesture()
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
      data-auto-available={autoAvailable}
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
            cancelGesture()
            keyboardReveal.current = event.detail === 0
            if (scrollport)
              transitionTop.current = dockScrollSample(scrollport).top
            setAutoCollapsed(false)
          }}
        >
          <span className="page-action-handle">
            <ChevronUp aria-hidden="true" />
            {labels.showActions}
          </span>
        </button>
      )}
      {!collapsed && autoAvailable && (
        <div className="page-action-mode" data-slot="page-action-mode">
          {loading ? (
            <Skeleton className="size-11 rounded-md" />
          ) : (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="text"
                    size="icon"
                    className="page-action-lock size-11 shrink-0"
                    aria-label={
                      mode === 'pinned'
                        ? labels.unpinActions
                        : labels.pinActions
                    }
                    aria-pressed={mode === 'pinned'}
                    aria-controls={contentId}
                    ref={lockRef}
                    onClick={(event) => {
                      // Pointer unlock is explicit permission to Auto-hide; keyboard focus stays safe.
                      if (mode === 'pinned' && event.detail > 0)
                        event.currentTarget.blur()
                      toggleMode()
                    }}
                  >
                    {mode === 'pinned' ? (
                      <Lock aria-hidden="true" className="size-[18px]" />
                    ) : (
                      <LockOpen aria-hidden="true" className="size-[18px]" />
                    )}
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
