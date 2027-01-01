import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  PolicyRealtimeStatusContext,
  type PolicyRealtimeStatus,
} from './policy-realtime-status'
import { useQueryClient } from '@tanstack/react-query'
import type Pusher from 'pusher-js'
import {
  getJson,
  assertPortalPrefix,
  ApiHttpError,
} from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'
import { publishTabSignal } from '@/services/api/tab-sync'
import { getSession } from '@/features/auth/api/auth-client'
import { sessionKey } from '@/features/auth/api/use-auth-session'
import type { Session } from '@/features/auth/api/session-state'
import {
  acceptPolicyVersion,
  decodeDiscovery,
  decodePolicyEvent,
  decodeAuthorizationRevision,
  decodeAnnouncementInvalidation,
  decodeApplicationPresentation,
  decodeChatInvalidation,
  nextRetryDelay,
  POLICY_PERMISSION,
  policyQueryKey,
  type PolicyTopic,
  type RealtimeDiscovery,
} from './policy-realtime-state'

import { emitChatInvalidation } from './chat-invalidation'
import { emitForegroundNotificationInvalidation } from './foreground-notification-invalidation'
import { createPresenceHeartbeat } from './presence-heartbeat'
import {
  decodePresenceEvent,
  postPresence,
  presenceQueryMatches,
  PRESENCE_REFRESH_MS,
} from './presence-state'

const DISCOVERY_PATH = '/api/v1/realtime/channel'
const AUTH_OPTIONS = ['auth', 'options'] as const
const REFRESH_MS = 30_000
const CHANNEL_CHECK_MS = 60_000

function sessionIdentity(s: Session | undefined) {
  return s
    ? [
        s.state,
        s.user?.id ?? '',
        ...[...s.capabilities].sort(),
        JSON.stringify(
          s.chat_access
            ? [
                s.chat_access.application,
                s.chat_access.settings,
                [...s.chat_access.teams].sort(),
              ]
            : null,
        ),
      ].join(':')
    : ''
}

/** Status describes the existing private subscription only. HTTP owns authorization. */
export function PolicyRealtimeBridge({
  session,
  onAuthorizationRevision,
  children,
}: {
  session: Session
  onAuthorizationRevision: (accountId: string, version: number) => void
  children: ReactNode
}) {
  const client = useQueryClient()
  const id = session.user?.id ?? ''
  const identity = sessionIdentity(session)
  const capabilitiesKey = [...session.capabilities].sort().join(',')
  const active =
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    !!id
  const tabId = useRef<{ accountId: string; value: string } | null>(null)
  // Realtime discovery and private channel authorization identify only the
  // admitted account/session and granted global policy topics. Workspace
  // navigation does not create a new channel or change its authority.
  const scopeKey = identity
  const [observed, setObserved] = useState<{
    scope: string
    state: PolicyRealtimeStatus
  } | null>(null)
  const status = !active
    ? 'not-applicable'
    : observed?.scope === scopeKey
      ? observed.state
      : 'checking'
  useEffect(() => {
    if (!active) {
      tabId.current = null
      return
    }
    const capabilities = capabilitiesKey.split(',')
    const topics = (Object.keys(POLICY_PERMISSION) as PolicyTopic[]).filter(
      (topic) => capabilities.includes(POLICY_PERMISSION[topic]),
    )
    let disposed = false
    let connected = false
    let connection: Pusher | undefined
    let descriptor: Extract<RealtimeDiscovery, { enabled: true }> | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let burst: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    let discovering = false
    let reconciling = false
    let endpointOff = false
    let presenceBurst: ReturnType<typeof setTimeout> | undefined
    let chatBurst: ReturnType<typeof setTimeout> | undefined
    let presenceVersion = 0
    let announcementVersion = 0
    let presentationVersion = 0
    let heartbeat: ReturnType<typeof createPresenceHeartbeat> | undefined
    const abort = new AbortController()
    const highest = new Map<PolicyTopic, number>()
    const pending = new Set<PolicyTopic>()

    const visible = () => document.visibilityState === 'visible'
    const focused = () => visible() && document.hasFocus()
    const current = () =>
      !disposed &&
      sessionIdentity(client.getQueryData<Session>(sessionKey)) === identity
    function publish(state: PolicyRealtimeStatus) {
      if (current()) setObserved({ scope: scopeKey, state })
    }
    publish('checking')
    const activePolicy = () =>
      topics.some(
        (topic) =>
          (client
            .getQueryCache()
            .find({ queryKey: policyQueryKey(id, topic), exact: true })
            ?.getObserversCount() ?? 0) > 0,
      )
    function refreshPresentation() {
      if (!current()) return
      void client.invalidateQueries(
        {
          queryKey: ['application', 'presentation'],
          exact: true,
          refetchType: 'active',
        },
        { cancelRefetch: false },
      )
      void client.invalidateQueries(
        { queryKey: ['account', id, 'preferences'], refetchType: 'active' },
        { cancelRefetch: false },
      )
      void client.invalidateQueries(
        { queryKey: ['account', id, 'profile'], refetchType: 'active' },
        { cancelRefetch: false },
      )
    }
    function invalidate(selected: readonly PolicyTopic[]) {
      if (!current()) return
      for (const topic of selected)
        void client.invalidateQueries({
          queryKey: policyQueryKey(id, topic),
          exact: true,
          refetchType: 'active',
        })
      if (selected.includes('application-policy')) refreshPresentation()
      if (selected.includes('access-policy') || selected.includes('mfa-policy'))
        void client.invalidateQueries({
          queryKey: AUTH_OPTIONS,
          exact: true,
          refetchType: 'active',
        })
    }
    // Do not turn a periodic session check into a route-level query spinner.
    // Publish only a genuinely changed authoritative boundary into the cache.
    async function reconcile() {
      if (!current() || reconciling) return
      reconciling = true
      try {
        const next = await getSession(abort.signal, true)
        if (!current()) return
        const prev = client.getQueryData<Session>(sessionKey)
        if (
          next.user &&
          prev?.user?.id === next.user.id &&
          next.user.access_revision < prev.user.access_revision
        )
          return
        if (
          sessionIdentity(next) !== identity ||
          next.user?.access_revision !== prev?.user?.access_revision ||
          next.mfa_required !== prev?.mfa_required
        ) {
          if (sessionIdentity(next) !== identity) closeConnection()
          client.setQueryData(sessionKey, next)
        }
      } catch (error) {
        if (
          current() &&
          error instanceof ApiHttpError &&
          (error.status === 401 || error.status === 403)
        )
          void client.invalidateQueries({ queryKey: sessionKey, exact: true })
      } finally {
        reconciling = false
      }
    }
    function privateReadsVisible() {
      return (
        focused() &&
        navigator.onLine &&
        document.documentElement.dataset.portalCheckingSession !== 'true'
      )
    }
    function refreshPresence() {
      if (!current() || endpointOff || !privateReadsVisible()) return
      void client.invalidateQueries(
        {
          predicate: (query) =>
            presenceQueryMatches(query.queryKey, id, capabilities) &&
            query.isActive() &&
            query.state.fetchStatus === 'idle',
          refetchType: 'active',
        },
        { cancelRefetch: false },
      )
    }
    function startHeartbeat() {
      heartbeat?.stop()
      if (!globalThis.crypto?.randomUUID) return
      if (tabId.current?.accountId !== id)
        tabId.current = { accountId: id, value: crypto.randomUUID() }
      const clientId = tabId.current.value
      heartbeat = createPresenceHeartbeat({
        focused,
        eligible: () =>
          current() &&
          connected &&
          connection?.connection.state === 'connected' &&
          navigator.onLine,
        send: (focused, signal) => postPresence(clientId, focused, signal),
        onError: (error) => {
          if (
            error instanceof ApiHttpError &&
            [401, 403, 419].includes(error.status)
          ) {
            heartbeat?.stop()
            void reconcile()
          }
        },
      })
      heartbeat.start()
    }
    function focusChanged() {
      heartbeat?.changed()
    }
    function closeConnection() {
      connected = false
      heartbeat?.stop()
      heartbeat = undefined
      const existing = connection
      connection = undefined
      descriptor = undefined
      if (existing) {
        existing.connection.unbind_all()
        existing.channels.all().forEach((channel) => channel.unbind_all())
        existing.disconnect()
      }
    }
    function schedule() {
      if (!current() || retry || endpointOff || !focused() || !navigator.onLine)
        return
      retry = setTimeout(() => {
        retry = undefined
        void connect()
      }, nextRetryDelay(attempts++))
    }
    function disconnected() {
      closeConnection()
      publish('degraded')
      schedule()
    }
    async function discover() {
      return getJson(
        DISCOVERY_PATH,
        (value) => decodeDiscovery(value, window.location.origin),
        abort.signal,
        'no-store',
      )
    }
    function received(value: unknown) {
      if (!current() || !connected) return
      const authorization = decodeAuthorizationRevision(value)
      if (authorization !== null) {
        onAuthorizationRevision(id, authorization)
        return
      }
      if (decodeChatInvalidation(value)) {
        if (!chatBurst && privateReadsVisible()) {
          chatBurst = setTimeout(() => {
            chatBurst = undefined
            if (current() && connected && privateReadsVisible()) {
              emitChatInvalidation()
              emitForegroundNotificationInvalidation()
              // Chat read markers drive its own launcher, not the general notification bell.
              publishTabSignal('chat')
            }
          }, 150)
        }
        return
      }
      const presentation = decodeApplicationPresentation(value)
      if (presentation !== null) {
        if (presentation > presentationVersion) {
          presentationVersion = presentation
          refreshPresentation()
          publishTabSignal('application')
        }
        return
      }
      const news = decodeAnnouncementInvalidation(value)
      if (news !== null) {
        if (news <= announcementVersion) return
        announcementVersion = news
        if (privateReadsVisible()) emitForegroundNotificationInvalidation()
        // A revoked reader can receive this neutral recheck on its own prior channel.
        // Clear potentially stale content and destinations before refetch, never grant access.
        void client.resetQueries({ queryKey: ['news', id] })
        void client.resetQueries({ queryKey: ['account', id, 'notifications'] })
        void client.invalidateQueries({
          queryKey: ['account', id, 'notification-preferences'],
        })
        return
      }
      const version = decodePresenceEvent(value)
      if (version !== null) {
        if (version <= presenceVersion) return
        presenceVersion = version
        if (!presenceBurst)
          presenceBurst = setTimeout(() => {
            presenceBurst = undefined
            refreshPresence()
          }, 1000)
        return
      }
      const event = decodePolicyEvent(value, capabilities)
      if (!event || !acceptPolicyVersion(highest, event)) return
      pending.add(event.topic)
      if (burst) return
      burst = setTimeout(() => {
        burst = undefined
        const selected = [...pending]
        pending.clear()
        invalidate(selected)
        if (selected.includes('application-policy'))
          publishTabSignal('application')
        void reconcile()
      }, 150)
    }
    async function connect() {
      if (
        !current() ||
        discovering ||
        connection ||
        !focused() ||
        !navigator.onLine
      )
        return
      discovering = true
      try {
        const next = await discover()
        if (!current()) return
        if (!next.enabled) {
          endpointOff = true
          publish('not-applicable')
          return
        }
        endpointOff = false
        if (typeof window.WebSocket !== 'function') {
          publish('degraded')
          return
        }
        publish('connecting')
        const { default: OfficialPusher } = await import('pusher-js')
        if (!current()) return
        OfficialPusher.logToConsole = false
        const { transport } = next
        const secure = transport.scheme === 'https'
        const instance = new OfficialPusher(transport.key, {
          cluster: 'mt1', // Required by SDK; never used as a host fallback.
          wsHost: transport.host,
          wsPort: transport.port,
          wssPort: transport.port,
          wsPath: transport.path,
          forceTLS: secure,
          httpHost: transport.host,
          httpPort: transport.port,
          httpsPort: transport.port,
          statsHost: transport.host,
          enableStats: false,
          disableStats: true,
          enabledTransports: ['ws', 'wss'],
          disabledTransports: ['sockjs', 'xhr_polling', 'xhr_streaming'],
          unavailableTimeout: 8_000,
          channelAuthorization: {
            customHandler: (params, callback) => {
              if (
                !current() ||
                params.channelName !== next.channel ||
                !/^[0-9]{1,20}\.[0-9]{1,20}$/.test(params.socketId)
              ) {
                callback(new Error('Private channel unavailable'), null)
                return
              }
              void (async () => {
                const response = await sessionMutation(
                  DISCOVERY_PATH,
                  'POST',
                  { channel_name: next.channel, socket_id: params.socketId },
                  [200],
                )
                assertPortalPrefix(response)
                const result: unknown = await response.json()
                const auth =
                  result &&
                  typeof result === 'object' &&
                  Object.keys(result).length === 1 &&
                  'auth' in result
                    ? result.auth
                    : null
                if (
                  !current() ||
                  connection !== instance ||
                  typeof auth !== 'string' ||
                  !auth.startsWith(`${transport.key}:`) ||
                  !/^[a-f0-9]{64}$/.test(auth.slice(transport.key.length + 1))
                )
                  throw new Error('Private channel unavailable')
                callback(null, { auth })
              })().catch((error: unknown) => {
                callback(new Error('Private channel unavailable'), null)
                if (
                  current() &&
                  error instanceof ApiHttpError &&
                  (error.status === 401 || error.status === 403)
                ) {
                  endpointOff = true
                  closeConnection()
                  publish('not-applicable')
                  void reconcile()
                }
              })
            },
          },
        })
        connection = instance
        descriptor = next
        const channel = instance.subscribe(next.channel)
        channel.bind('portal.invalidate', received)
        channel.bind('pusher:subscription_succeeded', () => {
          if (!current() || connection !== instance) return
          connected = true
          publish('connected')
          attempts = 0
          invalidate(topics)
          if (!topics.includes('application-policy')) refreshPresentation()
          startHeartbeat()
          refreshPresence()
          void reconcile()
        })
        channel.bind('pusher:subscription_error', () => {
          if (connection === instance) disconnected()
        })
        instance.connection.bind(
          'state_change',
          ({ current: state }: { current: string }) => {
            if (
              connection === instance &&
              ['failed', 'unavailable', 'disconnected'].includes(state)
            )
              disconnected()
          },
        )
        instance.connection.bind('error', () => {
          if (connection === instance) disconnected()
        })
      } catch (error) {
        if (
          current() &&
          error instanceof ApiHttpError &&
          (error.status === 401 || error.status === 403)
        ) {
          endpointOff = true
          publish('not-applicable')
          void reconcile()
        } else {
          publish('degraded')
          schedule()
        }
      } finally {
        discovering = false
      }
    }
    const refreshTimer = setInterval(() => {
      if (!current() || !focused()) return
      if (activePolicy()) invalidate(topics)
      void reconcile()
    }, REFRESH_MS)
    const presenceTimer = setInterval(refreshPresence, PRESENCE_REFRESH_MS)
    const channelTimer = setInterval(() => {
      if (!current() || !focused() || discovering) return
      if (!connection) {
        endpointOff = false
        void connect()
        return
      }
      // A credential proof may rotate the session while the same identity stays.
      void discover()
        .then((next) => {
          if (!current() || !connection) return
          if (
            !next.enabled ||
            next.channel !== descriptor?.channel ||
            JSON.stringify(next.transport) !==
              JSON.stringify(descriptor?.transport)
          ) {
            closeConnection()
            endpointOff = !next.enabled
            publish(next.enabled ? 'connecting' : 'not-applicable')
            if (next.enabled) void connect()
          }
        })
        .catch(() => {
          if (current()) disconnected()
        })
    }, CHANNEL_CHECK_MS)
    function resume() {
      focusChanged()
      if (!current() || !focused()) return
      invalidate(topics)
      if (!topics.includes('application-policy')) refreshPresentation()
      refreshPresence()
      void reconcile()
      if (!connection) {
        endpointOff = false
        if (retry) {
          clearTimeout(retry)
          retry = undefined
        }
        void connect()
      }
    }
    function offline() {
      if (!current()) return
      if (retry) {
        clearTimeout(retry)
        retry = undefined
      }
      closeConnection()
      if (!endpointOff) publish('degraded')
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    window.addEventListener('blur', focusChanged)
    window.addEventListener('online', resume)
    window.addEventListener('offline', offline)
    void connect()
    return () => {
      disposed = true
      abort.abort()
      if (retry) clearTimeout(retry)
      if (burst) clearTimeout(burst)
      if (presenceBurst) clearTimeout(presenceBurst)
      if (chatBurst) clearTimeout(chatBurst)
      clearInterval(presenceTimer)
      clearInterval(refreshTimer)
      clearInterval(channelTimer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
      window.removeEventListener('blur', focusChanged)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', offline)
      closeConnection()
    }
  }, [
    active,
    id,
    identity,
    capabilitiesKey,
    client,
    scopeKey,
    onAuthorizationRevision,
  ])
  return (
    <PolicyRealtimeStatusContext.Provider value={status}>
      {children}
    </PolicyRealtimeStatusContext.Provider>
  )
}
