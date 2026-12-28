import { createContext, useContext } from 'react'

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
