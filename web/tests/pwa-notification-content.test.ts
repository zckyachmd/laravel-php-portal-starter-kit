import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { notificationWorkerSource } from '../scripts/pwa-notification.ts'

test('native content is category-specific, localized and never renders arbitrary payload fields', async () => {
  const origin = 'https://localhost:8443'
  const BASE = '/portal/'
  const handlers = new Map<string, Function>()
  const notices: Array<[string, Record<string, unknown>]> = []
  const destinations: string[] = []
  const messages: unknown[] = []
  let existing = false
  const self = {
    location: { origin },
    addEventListener: (name: string, callback: Function) =>
      handlers.set(name, callback),
    registration: {
      showNotification: async (
        title: string,
        options: Record<string, unknown>,
      ) => {
        notices.push([title, options])
      },
    },
    clients: {
      matchAll: async () =>
        existing
          ? [
              {
                url: origin + BASE,
                focused: true,
                focus: async () => {},
                postMessage: (event: unknown) => messages.push(event),
              },
            ]
          : [
              {
                url: 'https://foreign.test/portal/',
                focused: true,
                focus: async () => {
                  throw Error('foreign client')
                },
              },
            ],
      openWindow: async (url: string) => {
        destinations.push(url)
      },
    },
  }
  vm.runInNewContext(notificationWorkerSource(), { self, BASE, URL })
  let pending: Promise<unknown>
  const event = (payload: object) => ({
    ...payload,
    waitUntil: (value: Promise<unknown>) => {
      pending = value
    },
  })
  for (const kind of ['security', 'export', 'announcement', 'chat', 'test']) {
    for (const locale of ['en', 'id']) {
      handlers.get('push')!(
        event({ data: { json: () => ({ version: 2, kind, locale }) } }),
      )
      await pending!
      const [title, opts] = notices.at(-1)!
      assert.match(title, /^Portal · /)
      assert.equal(opts.tag, 'portal-' + kind)
      assert.equal(opts.lang, locale)
      assert.equal(JSON.stringify(opts.data), JSON.stringify({ kind }))
    }
  }
  for (const invalid of [
    { version: 2, kind: 'chat', locale: 'id', title: 'PRIVATE' },
    { version: 2, kind: 'export', locale: 'secret' },
    { version: 2, kind: '__proto__', locale: 'en' },
    { version: 2, kind: 'chat', locale: 'id', url: 'https://foreign.test' },
  ]) {
    handlers.get('push')!(event({ data: { json: () => invalid } }))
    await pending!
    assert.equal(notices.at(-1)![0], 'Portal')
    assert.equal(notices.at(-1)![1].data, undefined)
  }
  existing = true
  handlers.get('notificationclick')!(
    event({ notification: { data: { kind: 'chat' }, close() {} } }),
  )
  await pending!
  assert.equal(
    JSON.stringify(messages.at(-1)),
    JSON.stringify({ type: 'portal-notification-open', kind: 'chat' }),
  )
  existing = false
  handlers.get('notificationclick')!(
    event({ notification: { data: { kind: 'export' }, close() {} } }),
  )
  await pending!
  assert.equal(
    destinations.at(-1),
    origin + BASE + '#portal-notification=export',
  )
  handlers.get('notificationclick')!(
    event({
      notification: {
        data: { kind: 'export', url: 'https://foreign.test' },
        close() {},
      },
    }),
  )
  await pending!
  assert.equal(destinations.at(-1), origin + BASE)
})
