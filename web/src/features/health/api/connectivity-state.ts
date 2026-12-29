import type { PolicyRealtimeStatus } from '../../realtime/policy-realtime-status.ts'

export type ConnectivityState =
  'offline' | 'unavailable' | 'checking' | 'connected' | 'delayed' | 'online'

export function connectivityState({
  browserOnline,
  api,
  realtime,
}: {
  browserOnline: boolean
  api: 'checking' | 'available' | 'unavailable'
  realtime: PolicyRealtimeStatus
}): ConnectivityState {
  if (!browserOnline) return 'offline'
  if (api === 'unavailable') return 'unavailable'
  if (api === 'checking') return 'checking'
  if (realtime === 'checking' || realtime === 'connecting') return 'checking'
  if (realtime === 'connected') return 'connected'
  if (realtime === 'not-applicable') return 'online'
  return 'delayed'
}
