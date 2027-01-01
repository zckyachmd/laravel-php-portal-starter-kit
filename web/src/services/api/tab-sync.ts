import { validUserId } from '../../lib/user-id.ts'
export type TabSyncTopic =
  'session' | 'preferences' | 'delivery' | 'inbox' | 'chat' | 'application'
export type TabScope = { account: string; revision: number }
export type TabSignal = {
  version: 1
  topic: TabSyncTopic
  scope: TabScope | null
  nonce: string
}
const topics: readonly TabSyncTopic[] = [
  'session',
  'preferences',
  'delivery',
  'inbox',
  'chat',
  'application',
]
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function validTabScope(value: unknown): value is TabScope {
  if (!value || typeof value !== 'object') return false
  const x = value as Partial<TabScope>
  return (
    Object.keys(x).length === 2 &&
    typeof x.account === 'string' &&
    validUserId(x.account) &&
    Number.isSafeInteger(x.revision) &&
    x.revision! > 0
  )
}

export function decodeTabSignal(value: unknown): TabSignal | null {
  if (!value || typeof value !== 'object') return null
  const x = value as Partial<TabSignal>
  if (
    Object.keys(x).length !== 4 ||
    x.version !== 1 ||
    !topics.includes(x.topic as TabSyncTopic) ||
    typeof x.nonce !== 'string' ||
    !uuid.test(x.nonce)
  )
    return null
  if (
    x.topic === 'session' || x.topic === 'application'
      ? x.scope !== null
      : !validTabScope(x.scope)
  )
    return null
  return x as TabSignal
}

export function tabSignalMatches(
  signal: TabSignal,
  current: TabScope | null,
): boolean {
  return (
    signal.topic === 'session' ||
    signal.topic === 'application' ||
    (!!current &&
      signal.scope?.account === current.account &&
      signal.scope.revision === current.revision)
  )
}

export function mutationTabTopic(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
): TabSyncTopic | null {
  if (method === 'PATCH' && path === '/api/v1/settings/application')
    return 'application'
  if (method === 'PATCH' && path === '/api/v1/account/preferences')
    return 'preferences'
  if (method === 'PATCH' && path === '/api/v1/account/notification-preferences')
    return 'delivery'
  if (
    path === '/api/v1/account/web-push' &&
    (method === 'POST' || method === 'DELETE')
  )
    return 'delivery'
  if (
    method === 'POST' &&
    (path === '/api/v1/account/web-push/test' ||
      /^\/api\/v1\/account\/notifications\/(?:read-all|[0-9a-f-]{36}\/read)$/i.test(
        path,
      ))
  )
    return 'inbox'
  if (
    (method === 'POST' &&
      /^\/api\/v1\/(?:workspace\/[0-9a-f-]{36}\/)?chat\/direct-conversations\/[0-9a-f-]{36}\/read$/i.test(
        path,
      )) ||
    (method === 'POST' &&
      /^\/api\/v1\/workspace\/[0-9a-f-]{36}\/chat\/spaces\/[0-9a-f-]{36}\/read$/i.test(
        path,
      ))
  )
    return 'chat'
  if (
    /^\/api\/v1\/(?:workspace\/[0-9a-f-]{36}\/)?chat\/direct-conversations(?:\/[0-9a-f-]{36}\/(?:readmit|messages(?:\/[0-9a-f-]{36})?))?$/i.test(
      path,
    )
  )
    return 'chat'
  if (
    method === 'POST' &&
    /^\/api\/v1\/auth\/(?:login|logout|register|reset-password|two-factor-challenge|cancel-challenge|passkeys\/login|user\/(?:passkeys|confirmed-two-factor-authentication|two-factor-recovery-codes\/(?:acknowledge|finish)))$/.test(
      path,
    )
  )
    return 'session'
  if (
    method === 'PATCH' &&
    [
      '/api/v1/auth/user/required-password',
      '/api/v1/account/password',
    ].includes(path)
  )
    return 'session'
  if (
    method === 'DELETE' &&
    (/^\/api\/v1\/auth\/user\/two-factor-(?:authentication|enrollment)$/.test(
      path,
    ) ||
      /^\/api\/v1\/account\/(?:sessions\/[A-Za-z0-9]+|passkeys\/\d+)$/.test(
        path,
      ))
  )
    return 'session'
  if (method === 'POST' && path === '/api/v1/account/sessions/revoke-others')
    return 'session'
  if (
    /^\/api\/v1\/(?:roles\/\d+(?:\/(?:archive|restore))?|users\/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/(?:app-roles|status|reset-authenticator|remove-passkeys|revoke-sessions))$/.test(
      path,
    )
  )
    return 'session'
  return null
}

let scope: TabScope | null = null
export const getTabSyncScope = () => scope
export function setTabSyncScope(value: TabScope | null) {
  scope = validTabScope(value) ? { ...value } : null
}

export type TabTransport = {
  send: (signal: TabSignal) => void
  close: () => void
}
export type TabTransportHost = {
  openChannel?: (name: string) => {
    postMessage(value: unknown): void
    addEventListener(
      type: 'message',
      listener: (event: MessageEvent) => void,
    ): void
    close(): void
  }
  addStorage(listener: (event: StorageEvent) => void): void
  removeStorage(listener: (event: StorageEvent) => void): void
  write(key: string, value: string): void
  remove(key: string): void
}

/** Browser transport sends only a fixed topic and a non-secret account generation. Storage fallback is transient. */
export function createTabTransport(
  host: TabTransportHost,
  name: string,
  receive: (signal: TabSignal) => void,
): TabTransport {
  const accept = (value: unknown) => {
    const message = decodeTabSignal(value)
    if (message) receive(message)
  }
  try {
    const channel = host.openChannel?.(name)
    if (channel) {
      channel.addEventListener('message', (event) => accept(event.data))
      return {
        send: (signal) => channel.postMessage(signal),
        close: () => channel.close(),
      }
    }
  } catch {
    /* Storage events cover browsers without a usable channel. */
  }
  const key = name + ':signal'
  const storage = (event: StorageEvent) => {
    if (event.key !== key || !event.newValue || event.newValue.length > 256)
      return
    try {
      accept(JSON.parse(event.newValue))
    } catch {
      /* malformed event */
    }
  }
  host.addStorage(storage)
  return {
    send: (signal) => {
      try {
        host.write(key, JSON.stringify(signal))
        host.remove(key)
      } catch {
        /* optional browser storage */
      }
    },
    close: () => host.removeStorage(storage),
  }
}

let transport: TabTransport | null = null
const receivers = new Set<(signal: TabSignal) => void>()
function browserTransport(): TabTransport | null {
  if (typeof window === 'undefined') return null
  return createTabTransport(
    {
      openChannel:
        typeof BroadcastChannel === 'function'
          ? (name) => new BroadcastChannel(name)
          : undefined,
      addStorage: (listener) => window.addEventListener('storage', listener),
      removeStorage: (listener) =>
        window.removeEventListener('storage', listener),
      write: (key, value) => window.localStorage.setItem(key, value),
      remove: (key) => window.localStorage.removeItem(key),
    },
    'portal-tab-v1:' + (import.meta.env?.BASE_URL ?? '/'),
    (signal) => {
      for (const listener of receivers) listener(signal)
    },
  )
}
export function subscribeTabSignals(
  listener: (signal: TabSignal) => void,
): () => void {
  receivers.add(listener)
  transport ??= browserTransport()
  return () => {
    receivers.delete(listener)
    if (!receivers.size) {
      transport?.close()
      transport = null
    }
  }
}
export function publishTabSignal(
  topic: TabSyncTopic,
  captured: TabScope | null = scope,
) {
  if (!transport || !globalThis.crypto?.randomUUID) return
  if (
    topic !== 'session' &&
    topic !== 'application' &&
    (!captured ||
      !scope ||
      captured.account !== scope.account ||
      captured.revision !== scope.revision)
  )
    return
  try {
    transport.send({
      version: 1,
      topic,
      scope: topic === 'session' || topic === 'application' ? null : captured,
      nonce: crypto.randomUUID(),
    })
  } catch {
    /* polling remains authoritative */
  }
}
