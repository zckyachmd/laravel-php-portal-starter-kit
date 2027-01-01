import { createContext, useContext } from 'react'
import type { Session } from '../api/session-state'
export const sessionContext = createContext<Session | null>(null)
export function useSessionIdentity() {
  const session = useContext(sessionContext)
  if (!session) throw new Error('Auth session boundary required')
  return session
}

const logoutContext = createContext<(() => void) | null>(null)
export const LogoutProvider = logoutContext.Provider
export function useLogout() {
  const signout = useContext(logoutContext)
  if (!signout) throw new Error('Auth session boundary required')
  return signout
}
