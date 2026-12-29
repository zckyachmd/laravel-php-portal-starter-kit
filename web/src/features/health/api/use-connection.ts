import { useSyncExternalStore } from 'react'
import { usePolicyRealtimeStatus } from '@/features/realtime/policy-realtime-status'
import { connectivityState } from './connectivity-state'
import { useHealth } from './use-health'

function subscribe(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

export function useBrowserOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  )
}

export function useConnectionSnapshot() {
  const health = useHealth(true)
  const browserOnline = useBrowserOnline()
  const realtime = usePolicyRealtimeStatus()
  const api = health.isError
    ? 'unavailable'
    : health.isSuccess && health.fetchStatus !== 'paused'
      ? 'available'
      : 'checking'
  return { browserOnline, api, realtime } as const
}

export function useMeasuredConnection() {
  return connectivityState(useConnectionSnapshot())
}
