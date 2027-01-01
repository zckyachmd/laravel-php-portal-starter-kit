import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { usePolicyRealtimeStatus } from '@/features/realtime/policy-realtime-status'
import {
  getChatTyping,
  setChatTyping,
  type ChatDirectoryEntry,
  type ChatTyping,
} from '../api/chat-client'

/** Transient hint only: no draft text, persistence or fallback to inferred presence. */
export function useChatTyping(
  team: string | undefined,
  entry: ChatDirectoryEntry | undefined,
  authority: string | undefined,
) {
  const realtime = usePolicyRealtimeStatus()
  const admitted =
    !!entry &&
    !entry.requiresReadmission &&
    !!entry.epoch &&
    !!authority &&
    realtime === 'connected'
  const key = admitted
    ? `${authority}:${entry.kind}:${entry.id}:${entry.epoch}:${entry.kind === 'direct' ? '' : entry.roster}`
    : undefined
  const [observed, setObserved] = useState<{
    key: string
    value: ChatTyping
  } | null>(null)
  const canSend = entry?.canSend ?? false
  const observationScope = JSON.stringify([key, team, canSend])
  const [observedScope, setObservedScope] = useState(observationScope)
  if (observedScope !== observationScope) {
    setObservedScope(observationScope)
    setObserved(null)
  }
  const current = useRef({ entry, key })
  useLayoutEffect(() => {
    current.current = { entry, key }
  }, [entry, key])
  const writer = useRef<(active: boolean) => void>(() => {})
  const activity = useCallback((active: boolean) => writer.current(active), [])
  useEffect(() => {
    const initialEntry = current.current.entry
    if (!key || !initialEntry) return
    const room: ChatDirectoryEntry = initialEntry
    const typingKey = key
    let closed = false
    let readTimer: ReturnType<typeof setTimeout> | undefined
    let expiryTimer: ReturnType<typeof setTimeout> | undefined
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let lastActive = 0
    let signaled = false
    let writing = false
    let desired: boolean | null = null
    const clientId = crypto.randomUUID()
    const visible = () =>
      document.visibilityState === 'visible' &&
      document.hasFocus() &&
      navigator.onLine
    async function write(active: boolean) {
      if (
        closed ||
        current.current.key !== key ||
        !canSend ||
        !navigator.onLine
      )
        return
      if (writing) {
        desired = active
        return
      }
      writing = true
      try {
        await setChatTyping(
          team,
          room,
          clientId,
          active,
          AbortSignal.timeout(2500),
        )
      } catch {
        /* No retry of an old signal. */
      } finally {
        writing = false
        const next = desired
        desired = null
        if (next !== null && next !== active) void write(next)
      }
    }
    function stop() {
      clearTimeout(idleTimer)
      if (signaled) {
        signaled = false
        void write(false)
      }
    }
    writer.current = (active) => {
      if (!active || !visible()) {
        stop()
        return
      }
      if (!canSend) return
      clearTimeout(idleTimer)
      const now = Date.now()
      if (!signaled || now - lastActive >= 2500) {
        signaled = true
        lastActive = now
        void write(true)
      }
      idleTimer = setTimeout(stop, 3500)
    }
    async function read() {
      if (closed) return
      if (!visible()) {
        setObserved(null)
        readTimer = setTimeout(read, 4000)
        return
      }
      controller = new AbortController()
      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(3000),
        ])
        const value = await getChatTyping(team, room, signal)
        if (
          !closed &&
          !signal.aborted &&
          current.current.key === key &&
          visible()
        ) {
          clearTimeout(expiryTimer)
          setObserved(value.count ? { key: typingKey, value } : null)
          expiryTimer = setTimeout(() => setObserved(null), value.expiresIn)
        }
      } catch {
        if (!closed) setObserved(null)
      } finally {
        if (!closed) readTimer = setTimeout(read, 4000)
      }
    }
    function hide() {
      stop()
      controller?.abort()
      clearTimeout(expiryTimer)
      setObserved(null)
    }
    void read()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('blur', hide)
    window.addEventListener('offline', hide)
    return () => {
      stop()
      closed = true
      writer.current = () => {}
      controller?.abort()
      clearTimeout(readTimer)
      clearTimeout(expiryTimer)
      clearTimeout(idleTimer)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('blur', hide)
      window.removeEventListener('offline', hide)
    }
    // Revalidate exact scope, kind and participant window; routine directory polling does not restart timers.
  }, [key, team, canSend])
  return {
    value: observed?.key === key ? observed?.value : undefined,
    activity,
  }
}
