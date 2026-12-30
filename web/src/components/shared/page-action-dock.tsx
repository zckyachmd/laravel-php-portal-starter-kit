import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronUp, Pin, PinOff } from 'lucide-react'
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
  const [localMode, setLocalMode] = useState<DockMode>('auto')
  const [autoCollapsed, setAutoCollapsed] = useState(false)
  const dockRef = useRef<HTMLElement>(null)
  const keyboardReveal = useRef(false)
  const preserveEnd = useRef(false)
  const mode = controlledMode ?? localMode
  const forcedOpen = dirty || !valid || busy || conflict || loading
  const mustExpand = forcedOpen || mode === 'pinned' || !enabled
  const [previousMustExpand, setPreviousMustExpand] = useState(mustExpand)
  if (previousMustExpand !== mustExpand) {
    setPreviousMustExpand(mustExpand)
    if (mustExpand && autoCollapsed) setAutoCollapsed(false)
  }
  const collapsed = mode === 'auto' && !forcedOpen && autoCollapsed
  useEffect(() => {
    if (mustExpand || !portal?.scrollport) return
    const scrollport = portal.scrollport
    let previous = scrollport.scrollTop
    let downward = 0
    const onScroll = () => {
      const top = Math.max(0, scrollport.scrollTop)
      const bottom = scrollport.scrollHeight - scrollport.clientHeight
      const delta = top - previous
      previous = top
      if (dockRef.current?.contains(document.activeElement)) return
      if (delta < -1 || bottom - top < 64 || top <= 0) {
        downward = 0
        if (autoCollapsed && bottom - top <= 2) preserveEnd.current = true
        setAutoCollapsed(false)
      } else if (delta > 0) {
        downward += delta
        if (downward >= 18) {
          setAutoCollapsed(true)
          downward = 0
        }
      }
    }
    scrollport.addEventListener('scroll', onScroll, { passive: true })
    return () => scrollport.removeEventListener('scroll', onScroll)
  }, [portal?.scrollport, mustExpand, autoCollapsed])
  useLayoutEffect(() => {
    if (!collapsed && preserveEnd.current && portal?.scrollport) {
      preserveEnd.current = false
      portal.scrollport.scrollTo({
        top: portal.scrollport.scrollHeight,
        behavior: 'instant',
      })
    }
  }, [collapsed, portal?.scrollport])
  useLayoutEffect(() => {
    if (!collapsed && keyboardReveal.current) {
      keyboardReveal.current = false
      dockRef.current
        ?.querySelector<HTMLElement>(
          '[data-slot="page-action-right"] button:not(:disabled), [data-slot="page-action-mode"] button:not(:disabled)',
        )
        ?.focus({ preventScroll: true })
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
    setLocalMode(next)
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
      {collapsed ? (
        <button
          type="button"
          className="page-action-reveal"
          aria-expanded={false}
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
      ) : (
        <>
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
          {loading ? (
            <div className="page-action-mode">
              <Skeleton className="size-11 rounded-md" />
            </div>
          ) : (
            <div className="page-action-mode" data-slot="page-action-mode">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant={mode === 'pinned' ? 'secondary' : 'outline'}
                      size="icon"
                      className="size-11 shrink-0"
                      aria-label={
                        mode === 'pinned'
                          ? labels.unpinActions
                          : labels.pinActions
                      }
                      aria-pressed={mode === 'pinned'}
                      onClick={toggleMode}
                    >
                      {mode === 'pinned' ? (
                        <PinOff aria-hidden="true" />
                      ) : (
                        <Pin aria-hidden="true" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top">
                    {mode === 'pinned'
                      ? labels.unpinActions
                      : labels.pinActions}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          )}
        </>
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
