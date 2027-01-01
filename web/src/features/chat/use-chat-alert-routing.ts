import { useEffect, useState } from 'react'
import { subscribeChatInvalidation } from '@/features/realtime/chat-invalidation'
import { ApiHttpError, getJson } from '../../services/api/client'
import { decodeChatAlertSummary } from './chat-alert-state'

const POLL_MS = 30000
const MIN_READ_INTERVAL = 2500

export function useChatAlertRouting({
  identity,
  scopes,
  team,
}: {
  identity: string
  scopes: readonly string[]
  team?: string
}) {
  const scopeKey = JSON.stringify([...new Set(scopes)].sort())
  const [result, setResult] = useState({ key: '', count: 0 })
  const key = identity + ':' + scopeKey + ':' + (team ?? '')
  useEffect(() => {
    if (!identity) return
    const authorized: string[] = JSON.parse(scopeKey)
    if (!authorized.length) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let disposed = false
    let nextAllowedAt = 0
    let lastVerifiedAt = 0
    let invalidationPending = false
    const clear = () => {
      setResult({ key, count: 0 })
    }
    function schedule(delay = POLL_MS) {
      clearTimeout(timer)
      if (!disposed)
        timer = setTimeout(
          () => void read(),
          Math.max(delay, nextAllowedAt - Date.now()),
        )
    }
    async function read() {
      if (
        disposed ||
        !navigator.onLine ||
        document.visibilityState !== 'visible'
      )
        return
      if (controller) {
        invalidationPending = true
        return
      }
      controller = new AbortController()
      const active = controller
      const signal = active.signal
      invalidationPending = false
      nextAllowedAt = Date.now() + MIN_READ_INTERVAL
      try {
        const path = ('/api/v1/account/chat-alerts' +
          (team
            ? '?team=' + encodeURIComponent(team)
            : '')) as `/api/v1/${string}`
        const result = await getJson(
          path,
          (value) => decodeChatAlertSummary(value, authorized),
          signal,
          'no-store',
        )
        if (disposed || signal.aborted) return
        lastVerifiedAt = Date.now()
        setResult({ key, count: result.count })
      } catch (error) {
        if (!disposed && !signal.aborted) {
          if (error instanceof ApiHttpError && error.status === 429) {
            nextAllowedAt =
              Date.now() +
              Math.max(POLL_MS, (error.retryAfterSeconds ?? 0) * 1000)
            // Briefly retain the last authorized badge instead of flickering
            // to zero. Foreground delivery has its own receipt arbitration.
            if (Date.now() - lastVerifiedAt > POLL_MS * 1.5) clear()
          } else clear()
        }
      } finally {
        if (controller === active) {
          controller = undefined
          if (!disposed && !signal.aborted)
            schedule(invalidationPending ? 150 : POLL_MS)
        }
      }
    }
    const invalidated = () => {
      if (controller) invalidationPending = true
      else schedule(150)
    }
    function cancelRead() {
      controller?.abort()
      controller = undefined
      invalidationPending = false
    }
    const blur = () => {
      cancelRead()
      schedule(150)
    }
    const resume = () => {
      if (document.visibilityState !== 'visible') {
        cancelRead()
        clearTimeout(timer)
        clear()
      } else schedule(150)
    }
    const offline = () => {
      cancelRead()
      clearTimeout(timer)
      clear()
    }
    const refocus = () => {
      cancelRead()
      resume()
    }
    const unsub = subscribeChatInvalidation(invalidated)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', refocus)
    window.addEventListener('blur', blur)
    window.addEventListener('online', resume)
    window.addEventListener('offline', offline)
    schedule(0)
    return () => {
      disposed = true
      cancelRead()
      clearTimeout(timer)
      unsub()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', refocus)
      window.removeEventListener('blur', blur)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', offline)
    }
  }, [identity, scopeKey, key, team])
  return result.key === key ? result.count : 0
}
