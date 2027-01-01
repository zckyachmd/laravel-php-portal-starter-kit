import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createTabTransport,
  decodeTabSignal,
  mutationTabTopic,
  tabSignalMatches,
  type TabSignal,
  type TabTransportHost,
} from '../src/services/api/tab-sync.ts'

const scope = { account: '01957d3c-d955-7a2d-9a2e-9d782e123456', revision: 7 }
const event = (topic: TabSignal['topic'] = 'preferences'): TabSignal => ({
  version: 1,
  topic,
  scope: topic === 'session' || topic === 'application' ? null : scope,
  nonce: '12345678-1234-4234-8234-123456789abc',
})

test('only neutral fixed topics with exact account generation are accepted; auth recheck crosses guest state', () => {
  assert.deepEqual(decodeTabSignal(event()), event())
  assert.equal(
    decodeTabSignal({ ...event(), scope: { account: '42', revision: 7 } }),
    null,
  )
  assert.equal(tabSignalMatches(event(), scope), true)
  assert.equal(
    tabSignalMatches(event(), {
      account: '01957d3c-d955-7a2d-9a2e-9d782e123457',
      revision: 7,
    }),
    false,
  )
  assert.equal(
    tabSignalMatches(event(), {
      account: '01957d3c-d955-7a2d-9a2e-9d782e123456',
      revision: 8,
    }),
    false,
  )
  assert.equal(tabSignalMatches(event(), null), false)
  assert.equal(tabSignalMatches(event('session'), null), true)
  assert.equal(tabSignalMatches(event('application'), null), true)
  assert.deepEqual(decodeTabSignal(event('application')), event('application'))
  assert.equal(decodeTabSignal({ ...event('application'), scope }), null)
  for (const malformed of [
    { ...event(), body: 'secret' },
    { ...event(), scope: { ...scope, token: 'secret' } },
    { ...event(), topic: 'team-switch' },
    { ...event(), nonce: 'bad' },
    { ...event(), scope: null },
    { ...event('session'), scope },
  ])
    assert.equal(decodeTabSignal(malformed), null)
})

test('only confirmed supported mutation endpoints signal reads; no CSRF, realtime, heartbeat or team route switching', () => {
  assert.equal(
    mutationTabTopic('/api/v1/account/preferences', 'PATCH'),
    'preferences',
  )
  assert.equal(
    mutationTabTopic('/api/v1/account/notification-preferences', 'PATCH'),
    'delivery',
  )
  assert.equal(
    mutationTabTopic('/api/v1/account/notifications/read-all', 'POST'),
    'inbox',
  )
  assert.equal(
    mutationTabTopic(
      '/api/v1/account/notifications/12345678-1234-4234-8234-123456789abc/read',
      'POST',
    ),
    'inbox',
  )
  assert.equal(
    mutationTabTopic(
      '/api/v1/workspace/12345678-1234-4234-8234-123456789abc/chat/direct-conversations/12345678-1234-4234-8234-123456789abc/messages',
      'POST',
    ),
    'chat',
  )
  assert.equal(
    mutationTabTopic('/api/v1/settings/application', 'PATCH'),
    'application',
  )
  assert.equal(mutationTabTopic('/api/v1/auth/logout', 'POST'), 'session')
  assert.equal(mutationTabTopic('/api/v1/auth/login', 'POST'), 'session')
  assert.equal(
    mutationTabTopic(
      '/api/v1/users/01957d3c-d955-7a2d-9a2e-9d782e123456/app-roles',
      'PATCH',
    ),
    'session',
  )
  for (const path of [
    '/api/v1/realtime/channel',
    '/api/v1/realtime/presence',
    '/api/v1/auth/user/confirm-password',
    '/api/v1/users/export',
    '/api/v1/account/recovery-codes/view',
    '/api/v1/workspace/switch',
  ])
    assert.equal(mutationTabTopic(path, 'POST'), null)
})

test('two BroadcastChannel tabs exchange signals once, no self echo, no storage writes, closed receiver detached', () => {
  type Channel = { name: string; callback?: (event: MessageEvent) => void }
  const channels = new Set<Channel>()
  function host(): TabTransportHost {
    return {
      openChannel(name) {
        const channel: Channel = { name }
        channels.add(channel)
        return {
          postMessage(value) {
            for (const peer of channels)
              if (peer !== channel && peer.name === name)
                peer.callback?.({ data: value } as MessageEvent)
          },
          addEventListener(_type, callback) {
            channel.callback = callback
          },
          close() {
            channels.delete(channel)
          },
        }
      },
      addStorage() {
        throw new Error('unexpected fallback')
      },
      removeStorage() {},
      write() {
        throw new Error('unexpected storage')
      },
      remove() {},
    }
  }
  const first: TabSignal[] = [],
    second: TabSignal[] = [],
    differentApp: TabSignal[] = []
  const a = createTabTransport(host(), 'app-a', (signal) => first.push(signal))
  const b = createTabTransport(host(), 'app-a', (signal) => second.push(signal))
  const c = createTabTransport(host(), 'app-b', (signal) =>
    differentApp.push(signal),
  )
  a.send(event())
  assert.deepEqual(second, [event()])
  assert.deepEqual(first, [])
  assert.deepEqual(differentApp, [])
  b.close()
  a.send(event('inbox'))
  assert.equal(second.length, 1)
  a.close()
  c.close()
  assert.equal(channels.size, 0)
})

test('storage-event fallback is ephemeral, isolates app prefix, ignores malformed payload and removes listener on close', () => {
  const storage = new Map<string, string>()
  const listeners = new Set<(event: StorageEvent) => void>()
  function host(): TabTransportHost {
    let local: ((event: StorageEvent) => void) | undefined
    return {
      addStorage(listener) {
        local = listener
        listeners.add(listener)
      },
      removeStorage(listener) {
        listeners.delete(listener)
      },
      write(key, value) {
        storage.set(key, value)
        for (const peer of listeners)
          if (peer !== local) peer({ key, newValue: value } as StorageEvent)
      },
      remove(key) {
        storage.delete(key)
        for (const peer of listeners)
          if (peer !== local) peer({ key, newValue: null } as StorageEvent)
      },
    }
  }
  const received: TabSignal[] = []
  const a = createTabTransport(host(), 'app-a', () => assert.fail('self echo'))
  const b = createTabTransport(host(), 'app-a', (signal) =>
    received.push(signal),
  )
  const c = createTabTransport(host(), 'app-b', () => assert.fail('cross app'))
  a.send(event('chat'))
  assert.deepEqual(received, [event('chat')])
  assert.equal(storage.size, 0)
  for (const listener of listeners)
    listener({
      key: 'app-a:signal',
      newValue: '{"token":"secret"}',
    } as StorageEvent)
  assert.equal(received.length, 1)
  b.close()
  a.send(event('inbox'))
  assert.equal(received.length, 1)
  assert.equal(storage.size, 0)
  a.close()
  c.close()
  assert.equal(listeners.size, 0)
})

test('successful read marker publishes only neutral scoped chat tab invalidation', () => {
  const room = '12345678-1234-4234-8234-123456789abc'
  assert.equal(
    mutationTabTopic(`/api/v1/chat/direct-conversations/${room}/read`, 'POST'),
    'chat',
  )
  assert.equal(
    mutationTabTopic(
      `/api/v1/workspace/${room}/chat/spaces/${room}/read`,
      'POST',
    ),
    'chat',
  )
})
