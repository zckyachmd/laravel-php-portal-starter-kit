import { createContext, useContext } from 'react'
import type { Session } from '../api/session-state'
export const sessionContext = createContext<Session | null>(null)
export function useSessionIdentity() {
  const session = useContext(sessionContext)
  if (!session) throw new Error('Auth session boundary required')
  return session
}
