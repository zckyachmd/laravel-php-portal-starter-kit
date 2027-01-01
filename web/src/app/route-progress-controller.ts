export const routeProgressRevealMs = 120

// Route lifecycle checkpoints, not estimated network transfer bytes.
export const routeProgressStage = {
  navigation: 20,
  loading: 35,
  loaded: 80,
  mounting: 90,
  resolved: 100,
} as const

export type RouteProgressStatus = {
  navigation: number
  progress: number
}

type Scheduler = {
  timeout: (callback: () => void, delay: number) => number
  cancelTimeout: (handle: number) => void
  frame: (callback: () => void) => number
  cancelFrame: (handle: number) => void
}

type Location = { href: string; pathname: string }

export function createRouteProgressController(
  scheduler: Scheduler,
  publish: (status: RouteProgressStatus | null) => void,
) {
  let target: Location | null = null
  let navigation = 0
  let progress: number = routeProgressStage.navigation
  let visible = false
  let reveal: number | null = null
  let frame: number | null = null
  let completion: number | null = null

  function clearTimers() {
    if (reveal !== null) scheduler.cancelTimeout(reveal)
    if (frame !== null) scheduler.cancelFrame(frame)
    if (completion !== null) scheduler.cancelTimeout(completion)
    reveal = frame = completion = null
  }

  function cancel() {
    clearTimers()
    target = null
    visible = false
    publish(null)
  }

  function begin(next: Location) {
    if (target?.href === next.href) return
    if (target?.pathname === next.pathname) {
      // Canonical query redirects belong to the same path navigation.
      target = next
      return
    }
    cancel()
    target = next
    progress = routeProgressStage.navigation
    const current = ++navigation

    // Short cached navigation need not flash a route indicator. Data skeletons
    // and the actual router remain entirely independent of this reveal timer.
    reveal = scheduler.timeout(() => {
      reveal = null
      if (!target || current !== navigation) return
      visible = true
      publish({ navigation: current, progress })
    }, routeProgressRevealMs)
  }

  function beforeNavigate(from: Location | undefined, next: Location) {
    if (!from || from.pathname !== next.pathname) {
      begin(next)
    } else if (target) {
      if (target.pathname === next.pathname) target = next
      else cancel() // Returned to the committed path, abandoning its successor.
    } else if (visible) {
      // A query-only update after commit must not inherit the previous completion bar.
      cancel()
    }
  }

  function advance(href: string, value: number) {
    if (target?.href !== href) return
    progress = Math.max(progress, value)
    if (visible) publish({ navigation, progress })
  }

  function finish(href: string) {
    if (target?.href !== href) return
    if (!visible) {
      // A warm route finished before the threshold. Never reveal it at 100%.
      cancel()
      return
    }
    advance(href, routeProgressStage.resolved)
    target = null
    const committed = navigation

    // Preserve the existing brief committed state only for a bar already
    // shown. Neither the router nor the content waits for these callbacks.
    frame = scheduler.frame(() => {
      frame = scheduler.frame(() => {
        frame = null
        completion = scheduler.timeout(() => {
          completion = null
          if (target === null && committed === navigation) {
            visible = false
            publish(null)
          }
        }, 100)
      })
    })
  }

  return {
    begin,
    beforeNavigate,
    advance,
    finish,
    dispose() {
      clearTimers()
      target = null
      visible = false
    },
  }
}
