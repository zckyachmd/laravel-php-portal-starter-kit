import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { devPushWorker, portalDevPush } from '../scripts/pwa-dev.ts'

const source = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), 'utf8')

test('development worker uses the same neutral push and guarded update without a fetch or cache handler', async () => {
  const base = '/portal/'
  const handlers = new Map<string, Function>()
  const notices: unknown[] = []
  const messages: unknown[] = []
  const opened: string[] = []
  let skipped = false
  let other = true
  let focused = false
  const origin = 'https://localhost:5173'
  const self = {
    location: { origin },
    registration: {
      showNotification: async (...args: unknown[]) => {
        notices.push(args)
      },
    },
    addEventListener(name: string, handler: Function) {
      handlers.set(name, handler)
    },
    skipWaiting: async () => {
      skipped = true
    },
    clients: {
      claim: async () => {},
      matchAll: async () =>
        other
          ? [
              {
                id: 'other',
                url: origin + base,
                focus: async () => {
                  focused = true
                },
              },
            ]
          : [],
      openWindow: async (url: string) => {
        opened.push(url)
      },
    },
  }
  vm.runInNewContext(devPushWorker(base), { self, URL })
  assert.deepEqual([...handlers.keys()].sort(), [
    'activate',
    'message',
    'notificationclick',
    'push',
  ])
  let work: Promise<unknown> | undefined
  const withEvent = (event: object) => ({
    ...event,
    waitUntil: (promise: Promise<unknown>) => {
      work = promise
    },
  })
  const sourceClient = {
    id: 'source',
    url: origin + base,
    postMessage: (value: unknown) => {
      messages.push(value)
    },
  }
  handlers.get('message')!(
    withEvent({ source: sourceClient, data: 'portal-activate-update' }),
  )
  await work
  assert.equal(skipped, false)
  assert.equal((messages[0] as { type: string }).type, 'portal-update-deferred')
  other = false
  handlers.get('message')!(
    withEvent({ source: sourceClient, data: 'portal-activate-update' }),
  )
  await work
  assert.equal(skipped, true)
  handlers.get('push')!(
    withEvent({ data: { json: () => ({ version: 1, kind: 'test' }) } }),
  )
  await work
  handlers.get('push')!(
    withEvent({
      data: { json: () => ({ version: 1, kind: 'test', private: 'secret' }) },
    }),
  )
  await work
  const [testNotice, neutralNotice] = notices as [
    string,
    { body: string; icon: string },
  ][]
  assert.equal(testNotice[0], 'Portal · Test notification')
  assert.equal(testNotice[1].icon, origin + base + 'pwa-192.png')
  assert.equal(neutralNotice[0], 'Portal')
  assert.doesNotMatch(neutralNotice[1].body, /secret/)
  handlers.get('push')!(
    withEvent({ data: { json: () => ({ version: 1, kind: 'chat' }) } }),
  )
  await work
  const chatNotice = notices.at(-1) as [string, { body: string; tag: string }]
  assert.equal(chatNotice[0], 'Portal')
  assert.equal(chatNotice[1].tag, 'portal-chat')
  assert.match(chatNotice[1].body, /new chat message/)
  other = true
  handlers.get('notificationclick')!(
    withEvent({ notification: { close() {} } }),
  )
  await work
  assert.equal(focused, true)
  assert.deepEqual(opened, [])
  other = false
  handlers.get('notificationclick')!(
    withEvent({ notification: { close() {} } }),
  )
  await work
  assert.deepEqual(opened, [origin + base])
})

test('development middleware serves only exact scoped worker GET/HEAD and never build or preview', () => {
  const plugin = portalDevPush('/portal/')
  assert.equal(plugin.apply, 'serve')
  assert.equal(plugin.configurePreviewServer, undefined)
  assert.equal(plugin.generateBundle, undefined)
  let middleware: Function | undefined
  ;(plugin.configureServer as Function)({
    middlewares: {
      use: (handle: Function) => {
        middleware = handle
      },
    },
  })
  const headers = new Map<string, string>()
  const bodies: (string | undefined)[] = []
  let fallthrough = 0
  const response = {
    setHeader: (key: string, value: string) => headers.set(key, value),
    end: (body: string | undefined) => bodies.push(body),
  }
  for (const request of [
    { method: 'GET', url: '/service-worker.js' },
    { method: 'POST', url: '/portal/service-worker.js' },
    { method: 'GET', url: '/portal/@vite/client' },
  ])
    middleware!(request, response, () => {
      fallthrough++
    })
  assert.equal(fallthrough, 3)
  middleware!(
    { method: 'GET', url: '/portal/service-worker.js' },
    response,
    () => {
      throw Error('unexpected fallthrough')
    },
  )
  middleware!(
    { method: 'HEAD', url: '/portal/service-worker.js' },
    response,
    () => {
      throw Error('unexpected fallthrough')
    },
  )
  assert.equal(headers.get('Cache-Control'), 'no-store')
  assert.equal(headers.get('Content-Type'), 'text/javascript; charset=utf-8')
  assert.equal(bodies[0], devPushWorker('/portal/'))
  assert.equal(bodies[1], undefined)
})

test('Docker HMR keeps existing HTTPS origin and production install capability remains separately gated', () => {
  const vite = source('../vite.config.ts')
  const config = source('../../docker/dev/compose.yaml')
  const caddy = source('../../docker/dev/Caddyfile')
  const worker = source('../src/lib/portal-pwa.ts')
  const push = source(
    '../src/features/account/components/portal-push-preferences.tsx',
  )
  assert.match(
    vite,
    /command === 'serve'[\s\S]*?!isPreview[\s\S]*?VITE_PORTAL_DEV_PUSH/,
  )
  assert.match(vite, /ws: \{ protocol: 'wss', clientPort: httpsPort \}/)
  assert.match(config, /DEV_WEB_MODE: \$\{DEV_WEB_MODE:-hmr\}/)
  assert.match(caddy, /handle \/app\/\* \{\s*reverse_proxy reverb:8080/)
  assert.match(caddy, /handle \{\s*reverse_proxy \{\$VITE_UPSTREAM\}/)
  assert.match(worker, /register\(base \+ 'service-worker\.js'/)
  assert.match(
    worker,
    /function observedInstall\(\)[\s\S]*?!import\.meta\.env\.PROD/,
  )
  assert.match(
    worker,
    /import\.meta\.env\.DEV && import\.meta\.env\.VITE_PORTAL_DEV_PUSH === 'true'/,
  )
  assert.match(push, /!portalWorkerEnabled/)
  const lifecycle = source('../../docker/dev/manage.sh')
  assert.match(
    lifecycle,
    /up -d --no-deps --build --force-recreate --wait --wait-timeout 240 web/,
  )
  assert.match(lifecycle, /worker\|scheduler\|reverb/)
})
