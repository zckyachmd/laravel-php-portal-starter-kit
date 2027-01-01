import { useSyncExternalStore } from 'react'

const changeEvent = 'portal:floating-chat-preference'
const fallback = new Map<string, boolean>()
const key = (account: string) => 'portal:chat:floating:' + account
const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify)
  window.addEventListener(changeEvent, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(changeEvent, notify)
  }
}

export function useFloatingChat(account: string) {
  const enabled = useSyncExternalStore(
    subscribe,
    () => {
      if (!account) return false
      try {
        return window.localStorage.getItem(key(account)) !== 'off'
      } catch {
        return fallback.get(account) ?? true
      }
    },
    () => false,
  )
  function setEnabled(value: boolean) {
    if (!account) return
    try {
      window.localStorage.setItem(key(account), value ? 'on' : 'off')
    } catch {
      fallback.set(account, value)
    }
    window.dispatchEvent(new Event(changeEvent))
  }
  return [enabled, setEnabled] as const
}
