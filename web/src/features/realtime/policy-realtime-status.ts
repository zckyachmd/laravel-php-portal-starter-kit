import { createContext, useContext } from 'react'

export type PolicyRealtimeStatus =
  'not-applicable' | 'checking' | 'connecting' | 'connected' | 'degraded'

export const PolicyRealtimeStatusContext =
  createContext<PolicyRealtimeStatus>('not-applicable')

export function usePolicyRealtimeStatus() {
  return useContext(PolicyRealtimeStatusContext)
}
