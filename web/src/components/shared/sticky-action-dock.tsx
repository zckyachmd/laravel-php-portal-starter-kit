import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { PageActionDockHostContext } from './page-action-dock-state'
import { cn } from '@/lib/utils'
import './sticky-action-dock.css'

type StickyActionDockProps = {
  label: string
  leading?: ReactNode
  center?: ReactNode
  trailing?: ReactNode
  className?: string
  loading?: boolean
}

/** A normal-flow, opt-in page action surface. Slot content owns its own state and actions. */
export function StickyActionDock({
  label,
  leading,
  center,
  trailing,
  className,
  loading = false,
}: StickyActionDockProps) {
  if (leading == null && center == null && trailing == null) return null

  return (
    <div
      data-sticky-action-dock
      role="group"
      aria-label={label}
      aria-hidden={loading || undefined}
      data-loading={loading || undefined}
      className={cn('sticky-action-dock', className)}
    >
      <div className="sticky-action-dock-inner">
        {leading != null && (
          <div className="sticky-action-dock-leading" data-dock-slot="leading">
            {leading}
          </div>
        )}
        {center != null && (
          <div className="sticky-action-dock-center" data-dock-slot="center">
            {center}
          </div>
        )}
        {trailing != null && (
          <div
            className="sticky-action-dock-trailing"
            data-dock-slot="trailing"
          >
            {trailing}
          </div>
        )}
      </div>
    </div>
  )
}

/** Place inside the page scroll region; the dock remains in document order after the content. */
export function StickyActionLayout({
  children,
  className,
  contentClassName,
  enabled = true,
  reserveAccessorySpace = false,
  ...dock
}: StickyActionDockProps & {
  children: ReactNode
  contentClassName?: string
  enabled?: boolean
  reserveAccessorySpace?: boolean
}) {
  const layout = useRef<HTMLDivElement>(null)
  const reportStickyDock = useContext(
    PageActionDockHostContext,
  )?.reportStickyDock
  const hasActions =
    enabled &&
    (dock.leading != null || dock.center != null || dock.trailing != null)
  useLayoutEffect(() => {
    if (!hasActions || !reserveAccessorySpace || !reportStickyDock) return
    reportStickyDock(true)
    return () => reportStickyDock(false)
  }, [hasActions, reserveAccessorySpace, reportStickyDock])
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const container = layout.current
    if (!container || !viewport || !hasActions) return
    const update = () => {
      container.toggleAttribute(
        'data-sticky-flow',
        viewport.height <= 600 || viewport.scale > 1,
      )
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [hasActions])
  if (!hasActions) {
    return (
      <div className={cn('min-w-0', contentClassName, className)}>
        {children}
      </div>
    )
  }
  return (
    <div ref={layout} className={cn('sticky-action-layout', className)}>
      <div className={cn('sticky-action-layout-content', contentClassName)}>
        {children}
      </div>
      <StickyActionDock {...dock} />
    </div>
  )
}

/** Loading uses the same in-flow geometry and has no interactive actions. */
export function StickyActionLoadingLayout({
  children,
  label,
  enabled = true,
}: {
  children: ReactNode
  label: string
  enabled?: boolean
}) {
  return (
    <StickyActionLayout
      label={label}
      enabled={enabled}
      reserveAccessorySpace
      loading
      leading={<Skeleton className="h-4 w-32 max-w-full" />}
      trailing={
        <>
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-32" />
        </>
      }
    >
      {children}
    </StickyActionLayout>
  )
}
