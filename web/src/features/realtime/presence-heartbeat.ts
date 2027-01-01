import { PRESENCE_CHANGE_MS, PRESENCE_REFRESH_MS } from './presence-state.ts'
import { ApiHttpError } from '../../services/api/client.ts'

/** One in-memory tab identity, one in-flight pulse, no offline queue. */
export function createPresenceHeartbeat(deps: {
  focused: () => boolean
  eligible: () => boolean
  send: (focused: boolean, signal: AbortSignal) => Promise<boolean>
  onError: (error: unknown) => void
}) {
  let stopped = false
  let enabled = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let interval: ReturnType<typeof setInterval> | undefined
  let inFlight: AbortController | undefined
  let lastFocused: boolean | undefined
  let pending = false
  let retryAfter = 0

  function pulse(force = false) {
    if (stopped || !enabled || !deps.eligible() || Date.now() < retryAfter)
      return
    const focused = deps.focused()
    if (!force && lastFocused === focused) return
    if (inFlight) {
      pending = true
      return
    }
    const abort = new AbortController()
    inFlight = abort
    lastFocused = focused
    void deps
      .send(focused, abort.signal)
      .then((available) => {
        if (!stopped && !available) enabled = false
      })
      .catch((error: unknown) => {
        if (!stopped && !abort.signal.aborted) {
          if (error instanceof ApiHttpError && error.status === 429)
            retryAfter =
              Date.now() +
              Math.max(
                PRESENCE_REFRESH_MS,
                (error.retryAfterSeconds ?? 0) * 1000,
              )
          deps.onError(error)
        }
      })
      .finally(() => {
        if (inFlight !== abort) return
        inFlight = undefined
        if (pending) {
          pending = false
          pulse()
        }
      })
  }
  function changed() {
    if (stopped || !enabled) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      pulse()
    }, PRESENCE_CHANGE_MS)
  }
  function start() {
    if (stopped || interval) return
    pulse(true)
    interval = setInterval(() => pulse(true), PRESENCE_REFRESH_MS)
  }
  function stop() {
    stopped = true
    if (timer) clearTimeout(timer)
    if (interval) clearInterval(interval)
    inFlight?.abort()
    inFlight = undefined
  }
  return { start, changed, stop }
}
