import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  notificationHashIntent,
  notificationNativeIntent,
} from '../api/notification-open-intent'

/** A category-only hint; mounted in a current authenticated shell. Never trust route IDs or data from a push. */
export function useNativeNotificationIntent(
  identity: string,
  openChat: () => void,
) {
  const [state, setRequest] = useState({ identity: '', request: 0 })
  const current = useRef(openChat)
  useLayoutEffect(() => {
    current.current = openChat
  }, [openChat])
  useEffect(() => {
    if (!identity) return
    const open = (
      kind: 'security' | 'export' | 'announcement' | 'chat' | 'test',
    ) => {
      if (kind === 'chat') current.current()
      else
        setRequest((value) => ({
          identity,
          request: value.identity === identity ? value.request + 1 : 1,
        }))
    }
    const hash = notificationHashIntent(window.location.hash)
    if (hash) {
      // Consume only the reserved, allowlisted fragment; preserve path, query
      // and router history state. No private route/entity identifier is encoded.
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      )
      open(hash)
    }
    const received = (event: MessageEvent) => {
      if (
        !navigator.serviceWorker?.controller ||
        event.source !== navigator.serviceWorker.controller
      )
        return
      const kind = notificationNativeIntent(event.data)
      if (kind) open(kind)
    }
    navigator.serviceWorker?.addEventListener('message', received)
    return () =>
      navigator.serviceWorker?.removeEventListener('message', received)
  }, [identity])
  return state.identity === identity ? state.request : 0
}
