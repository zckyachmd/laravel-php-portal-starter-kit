export const FILTER_REQUEST_DELAY = 300

/** A superseded query must not even start its HTTP request. */
export function waitForFilterStability(
  signal: AbortSignal,
  delay = FILTER_REQUEST_DELAY,
): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, delay)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export type FilterRequestState = {
  scope: string
  key: string
  generation: number
  waiting: boolean
}

export function nextFilterRequest(
  current: FilterRequestState,
  scope: string,
  key: string,
): FilterRequestState {
  if (current.scope === scope && current.key === key) return current
  return {
    scope,
    key,
    generation: current.generation + 1,
    waiting: current.scope === scope,
  }
}

export function settleFilterRequest(
  current: FilterRequestState,
  generation: number,
): FilterRequestState {
  return current.generation === generation && current.waiting
    ? { ...current, waiting: false }
    : current
}

/** Closing a filter read gate must detach the old observer even if the raw
 * input has not changed. Disabled TanStack queries alone may retain it. */
export function filteredObserverKey<TKey extends readonly unknown[]>(
  key: TKey,
  disabled: boolean,
): TKey {
  return disabled
    ? ([...key, { portalFilteredRead: 'disabled' }] as unknown as TKey)
    : key
}
