import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { webcrypto } from 'node:crypto'
import { portalPwa } from '../scripts/pwa-build.ts'

test('PWA emits exact absolute prefix, static fallback brand and isolated cache handler', async () => {
  const output = new Map<string, string>()
  const plugin = portalPwa('/portal/')
  const generate = plugin.generateBundle as Function
  generate.call(
    {
      emitFile(file: { fileName: string; source: string }) {
        output.set(file.fileName, file.source)
      },
    },
    {},
    {
      'assets/app-Ab123.js': {},
      'assets/style-C456.css': {},
      'index.html': {},
      'api/private.json': {},
    },
  )
  const manifest = JSON.parse(output.get('manifest.webmanifest')!)
  assert.equal(manifest.scope, '/portal/')
  assert.equal(manifest.start_url, '/portal/')
  assert.deepEqual(
    manifest.icons.map((x: { src: string }) => x.src),
    ['/portal/pwa-192.png', '/portal/pwa-512.png', '/portal/pwa-maskable.svg'],
  )
  assert.equal(manifest.icons[2].purpose, 'maskable')
  assert.equal(manifest.id, '/portal/')
  const origin = 'https://portal.example.test'
  const handlers = new Map<string, Function>()
  const cached = new Map<string, Response>()
  const fetchCalls: { url: string; init?: RequestInit }[] = []
  let fail = false
  let type = 'text/javascript'
  let status = 200
  let wrongNeutral = false
  let wrongReload = false
  let cachePolicy = 'public, max-age=3600'
  let otherClients: { id: string; url: string }[] = []
  let activated = false
  const deferred: unknown[] = []
  const notices: { title: string; options: Record<string, unknown> }[] = []
  const destinations: string[] = []
  let closed = false
  const fakeFetch = async (
    input: string | { url: string },
    init?: RequestInit,
  ) => {
    const url = typeof input === 'string' ? input : input.url
    fetchCalls.push({ url, init })
    if (fail) throw Error('offline')
    const reload = url.includes('/assets/offline-reload-')
    const response = new Response(
      reload
        ? wrongReload
          ? 'wrong script'
          : output.get(new URL(url).pathname.split('/').slice(-2).join('/'))!
        : type === 'text/html' && url.includes('/offline-') && !wrongNeutral
          ? output.get(new URL(url).pathname.split('/').at(-1)!)!
          : type === 'text/html'
            ? 'wrong html'
            : 'static',
      {
        status,
        headers: {
          'content-type': reload ? 'text/javascript' : type,
          'cache-control': cachePolicy,
        },
      },
    )
    Object.defineProperty(response, 'type', { value: 'basic' })
    return response
  }
  const self = {
    location: { origin },
    registration: {
      async showNotification(title: string, options: Record<string, unknown>) {
        notices.push({ title, options })
      },
    },
    clients: {
      claim() {},
      async openWindow(url: string) {
        destinations.push(url)
      },
      async matchAll() {
        return otherClients
      },
    },
    skipWaiting() {
      activated = true
    },
    addEventListener(event: string, handler: Function) {
      handlers.set(event, handler)
    },
  }
  const cache = {
    async put(key: string, value: Response) {
      cached.set(key, value)
    },
    async match(key: string) {
      return cached.get(key)
    },
  }
  vm.runInNewContext(output.get('service-worker.js')!, {
    self,
    crypto: webcrypto,
    Uint8Array,
    URL,
    Response,
    Set,
    Error,
    fetch: fakeFetch,
    caches: {
      async open() {
        return cache
      },
      async keys() {
        return []
      },
      async delete() {},
    },
  })
  type = 'text/html'
  let work: Promise<unknown> | undefined
  handlers.get('install')!({
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(cached.size, 2)
  wrongNeutral = true
  handlers.get('install')!({
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await assert.rejects(work!)
  assert.equal(cached.size, 2)
  wrongNeutral = false
  wrongReload = true
  handlers.get('install')!({
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await assert.rejects(work!)
  assert.equal(cached.size, 2)
  wrongReload = false
  cachePolicy = 'PRIVATE, NO-STORE'
  handlers.get('install')!({
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await assert.rejects(work!)
  assert.equal(cached.size, 2)
  cachePolicy = 'public, max-age=3600'
  const source = {
    id: 'current',
    url: origin + '/portal/guide',
    postMessage(value: unknown) {
      deferred.push(value)
    },
  }
  otherClients = [
    source,
    { id: 'other', url: origin + '/portal/account/profile/edit' },
  ]
  handlers.get('message')!({
    data: 'portal-activate-update',
    source,
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(activated, false)
  assert.equal((deferred[0] as { type: string }).type, 'portal-update-deferred')
  otherClients = [source]
  handlers.get('message')!({
    data: 'portal-activate-update',
    source,
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(activated, true)
  handlers.get('push')!({
    data: {
      json() {
        throw new Error('Push payload must not be read')
      },
    },
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(notices[0].title, 'Portal')
  assert.equal(
    notices[0].options.body,
    'You have a new notification. Open Portal to review.',
  )
  assert.equal(notices[0].options.data, undefined)
  handlers.get('push')!({
    data: { json: () => ({ version: 1, kind: 'test' }) },
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(notices[1].title, 'Portal · Test notification')
  assert.equal(notices[1].options.body, 'This is a Web Push test from Portal.')
  assert.equal(notices[1].options.tag, 'portal-test')
  assert.equal(notices[1].options.data, undefined)
  handlers.get('push')!({
    data: {
      json: () => ({ version: 1, kind: 'test', title: 'untrusted text' }),
    },
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(notices[2].title, 'Portal')
  assert.equal(notices[2].options.tag, 'portal-notices')
  assert.equal(notices[2].options.data, undefined)

  otherClients = [
    { id: 'foreign', url: 'https://elsewhere.example.test/portal/' },
    { id: 'other-app', url: origin + '/elsewhere' },
  ]
  handlers.get('notificationclick')!({
    notification: {
      data: { url: 'https://untrusted.example.test' },
      close() {
        closed = true
      },
    },
    waitUntil(p: Promise<unknown>) {
      work = p
    },
  })
  await work
  assert.equal(closed, true)
  assert.deepEqual(destinations, [origin + '/portal/'])
  const fallback = [...cached.keys()][0]
  assert.match(fallback, /\/portal\/offline-[a-f0-9]+\.html$/)
  async function request(path: string, method = 'GET', mode = 'cors') {
    let result: Promise<Response> | undefined
    handlers.get('fetch')!({
      request: { url: origin + path, method, mode },
      respondWith(value: Promise<Response>) {
        result = value
      },
    })
    return result ? await result : undefined
  }
  assert.equal(await request('/api/v1/auth/session'), undefined)
  assert.equal(await request('/sanctum/csrf-cookie'), undefined)
  assert.equal(await request('/portal/account/profile', 'PATCH'), undefined)
  assert.equal(
    await request('/portal/assets/app-Ab123.js?token=unexpected'),
    undefined,
  )
  assert.equal(await request('/portal/assets/not-built.js'), undefined)
  assert.equal(await request('/another-app/page', 'GET', 'navigate'), undefined)
  type = 'text/javascript'
  await request('/portal/assets/app-Ab123.js')
  assert.equal(fetchCalls.at(-1)?.init?.credentials, 'omit')
  assert.equal(cached.size, 3)
  type = 'text/html'
  await request('/portal/assets/style-C456.css')
  assert.equal(cached.size, 3, 'HTML returned for CSS must not enter cache')
  status = 403
  const denied = await request('/portal/account/profile', 'GET', 'navigate')
  assert.equal(denied?.status, 403)
  assert.equal(cached.size, 3, 'private navigations must not be cached')
  fail = true
  const offline = await request(
    '/portal/account/profile?tab=security#details',
    'GET',
    'navigate',
  )
  assert.equal(offline, cached.get(fallback))
  const reload = [...cached.keys()].find((key) =>
    key.includes('/assets/offline-reload-'),
  )!
  assert.equal(await request(new URL(reload).pathname), cached.get(reload))
  assert.equal(cached.size, 3)
  // If the validated script was evicted, an altered response still cannot run or enter cache.
  fail = false
  status = 200
  cached.delete(reload)
  wrongReload = true
  assert.equal((await request(new URL(reload).pathname))?.type, 'error')
  assert.equal(cached.has(reload), false)
  wrongReload = false
  assert.equal((await request(new URL(reload).pathname))?.status, 200)
  assert.equal(cached.size, 3)
})

test('offline fallback has one copy, exact local reload and browser-localized script without account state', () => {
  const output = new Map<string, string>()
  const plugin = portalPwa('/portal/')
  ;(plugin.generateBundle as Function).call(
    {
      emitFile(file: { fileName: string; source: string }) {
        output.set(file.fileName, file.source)
      },
    },
    {},
    {},
  )
  const html = [...output].find(([name]) => /^offline-.*\.html$/.test(name))![1]
  const [name, script] = [...output].find(([name]) =>
    /^assets\/offline-reload-.*\.js$/.test(name),
  )!
  assert.match(html, /<h1 id="portal-offline-title">You’re offline<\/h1>/)
  assert.match(html, /<a id="portal-offline-reload" href="">Reload<\/a>/)
  assert.ok(html.includes(`<script src="/portal/${name}" defer></script>`))
  assert.doesNotMatch(
    html,
    /<p lang="id"|Open Portal|onclick=|javascript:|unsafe-eval/,
  )
  assert.doesNotMatch(
    script,
    /localStorage|sessionStorage|cookie|fetch\(|setTimeout|setInterval/,
  )
  for (const language of ['en-US', 'id-ID', 'fr-FR']) {
    let reloads = 0,
      prevented = 0
    let click: ((event: { preventDefault: () => void }) => void) | undefined
    const elements = {
      'portal-offline-title': { textContent: 'You’re offline' },
      'portal-offline-description': {
        textContent: 'Reconnect to the internet, then reload this page.',
      },
      'portal-offline-reload': {
        textContent: 'Reload',
        addEventListener(type: string, callback: typeof click) {
          assert.equal(type, 'click')
          click = callback
        },
      },
    }
    const document = {
      documentElement: { lang: 'en' },
      title: 'Portal · Offline',
      getElementById: (id: keyof typeof elements) => elements[id],
    }
    vm.runInNewContext(script, {
      document,
      navigator: { language },
      window: {
        location: {
          reload() {
            reloads++
          },
        },
      },
    })
    assert.equal(
      document.documentElement.lang,
      language === 'id-ID' ? 'id' : 'en',
    )
    assert.equal(
      elements['portal-offline-reload'].textContent,
      language === 'id-ID' ? 'Muat ulang' : 'Reload',
    )
    assert.equal(reloads, 0)
    click!({
      preventDefault() {
        prevented++
      },
    })
    assert.equal(reloads, 1)
    assert.equal(prevented, 1)
  }
})
