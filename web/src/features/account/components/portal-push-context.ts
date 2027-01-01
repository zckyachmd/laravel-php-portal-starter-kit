import { createContext } from 'react'

export type PortalPushController = {
  available: boolean
  blocked: boolean
  testing: boolean
  restoring: boolean
  sendTest: () => Promise<void>
  menuEligible: boolean
  active: boolean
  enrolled: boolean
  busy: boolean
  message: string
  failed: boolean
  canDisable: boolean
  canEnable: boolean
  enable: () => Promise<void>
  disable: () => Promise<void>
  retry: () => void
}

export const PushContext = createContext<PortalPushController | null>(null)
