import { createContext, useContext } from 'react'
import type { Session } from '../api/session-state'

export type RecoveryReceipt = {
  remaining: number
  total: number
  userId: string
}

export const recoveryReceiptContext = createContext<
  (receipt: RecoveryReceipt) => void
>(() => {
  throw new Error('Auth session boundary required')
})

export function useRecoveryReceipt() {
  return useContext(recoveryReceiptContext)
}

/** Only the visual receipt delay changes; server authentication lifetimes do not. */
export function recoveryReceiptDelayMs(remaining: number): number {
  return remaining <= 1 ? 15_000 : 7_500
}

/** A receipt never grants access: a freshly fetched fully authenticated session must match. */
export function canContinueToRecoverySecurity(
  receipt: RecoveryReceipt,
  session: Session,
): boolean {
  return (
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    session.user?.id === receipt.userId
  )
}
