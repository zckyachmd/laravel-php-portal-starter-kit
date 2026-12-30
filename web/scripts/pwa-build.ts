import type { Plugin } from 'vite'
import { createHash } from 'node:crypto'

const publicAsset =
  /^assets\/[A-Za-z0-9_.-]+\.(?:js|css|woff2?|png|svg|webp|jpg|jpeg|avif)$/

/** Only build-owned, versioned public bytes may enter this worker's cache. */
export function portalPwa(base: string): Plugin {
  return {
    name: 'portal-pwa',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'link',
          attrs: { rel: 'manifest', href: base + 'manifest.webmanifest' },
          injectTo: 'head',
        },
      ]
    },
    generateBundle(_options, bundle) {
      // The fallback must work before any private app JS is available. Its tiny
      // build-owned script selects one browser locale and reloads the current URL.
      const reloadScript = `
const reload = document.getElementById('portal-offline-reload');
if (/^id(?:-|$)/i.test(navigator.language || '')) {
  document.documentElement.lang = 'id';
  document.title = 'Portal · Offline';
  document.getElementById('portal-offline-title').textContent = 'Anda sedang offline';
  document.getElementById('portal-offline-description').textContent = 'Sambungkan internet, lalu muat ulang halaman.';
  reload.textContent = 'Muat ulang';
}
reload.addEventListener('click', event => {
  event.preventDefault();
  window.location.reload();
});
`
      const reloadDigest = createHash('sha256')
        .update(reloadScript)
        .digest('hex')
      const reloadName =
        'assets/offline-reload-' + reloadDigest.slice(0, 16) + '.js'
      const assets = [
        ...Object.keys(bundle).filter((name) => publicAsset.test(name)),
        reloadName,
      ].sort()
      this.emitFile({
        type: 'asset',
        fileName: reloadName,
        source: reloadScript,
      })

      const offline = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Portal · Offline</title><style>html{color-scheme:light dark;font-family:system-ui,sans-serif;background:#f3f2ee;color:#191b20}body{margin:0;min-height:100dvh;display:grid;place-items:center}main{max-width:440px;padding:22px;text-align:center}svg{width:132px;height:132px;color:#35507a}h1{font-size:clamp(28px,7vw,36px);letter-spacing:-.04em;margin:20px 0 12px}p{line-height:1.6;color:#545b66}a{display:inline-flex;min-height:44px;align-items:center;justify-content:center;padding:0 24px;background:#191b20;color:white;border-radius:8px;text-decoration:none;font-size:15px;font-weight:600;margin-top:14px}a:focus-visible{outline:2px solid #35507a;outline-offset:4px}@media(prefers-color-scheme:dark){html{background:#15171b;color:#f4f4f6}svg{color:#94b4e0}p{color:#b0b5bc}a{background:#eee;color:#16181b}a:focus-visible{outline-color:#94b4e0}}</style><script src="${base}${reloadName}" defer></script><main><svg viewBox="0 0 132 132" fill="none" aria-hidden="true"><circle cx="66" cy="66" r="60" stroke="currentColor" opacity=".25" stroke-dasharray="2 5"/><circle cx="66" cy="66" r="47" stroke="currentColor" opacity=".45"/><circle cx="66" cy="66" r="34" stroke="currentColor" opacity=".18"/><rect x="44" y="44" width="44" height="44" rx="12" fill="currentColor" opacity=".09"/><g stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M48 60c11-9 25-9 36 0M55 67c7-6 15-6 22 0M62 74c3-3 5-3 8 0"/><path d="m48 48 36 36"/><circle cx="66" cy="82" r="1" fill="currentColor"/></g></svg><h1 id="portal-offline-title">You’re offline</h1><p id="portal-offline-description">Reconnect to the internet, then reload this page.</p><a id="portal-offline-reload" href="">Reload</a></main></html>`
      const version = createHash('sha256')
        .update(JSON.stringify(assets))
        .update(offline)
        .digest('hex')
        .slice(0, 16)
      const offlineDigest = createHash('sha256').update(offline).digest('hex')
      const offlineName = 'offline-' + version + '.html'
      this.emitFile({ type: 'asset', fileName: offlineName, source: offline })
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify({
          id: base,
          name: 'Portal Starter Kit',
          short_name: 'Portal',
          start_url: base,
          scope: base,
          display: 'standalone',
          background_color: '#f3f2ee',
          theme_color: '#35507a',
          icons: [
            {
              src: base + 'pwa-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: base + 'pwa-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: base + 'pwa-maskable.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        }),
      })
      this.emitFile({
        type: 'asset',
        fileName: 'service-worker.js',
        source: `
const BASE = ${JSON.stringify(base)};
const PREFIX = 'portal-public:' + BASE + ':';
const CACHE = PREFIX + ${JSON.stringify(version)};
const FALLBACK = new URL(BASE + ${JSON.stringify(offlineName)}, self.location.origin).href;
const FALLBACK_SHA256 = ${JSON.stringify(offlineDigest)};
const RELOAD = new URL(BASE + ${JSON.stringify(reloadName)}, self.location.origin).href;
const RELOAD_SHA256 = ${JSON.stringify(reloadDigest)};
const ASSETS = new Set(${JSON.stringify(assets)}.map(name => new URL(BASE + name, self.location.origin).href));
const publicFetch = (url) => fetch(url, { credentials:'omit', cache:'no-store', redirect:'error' });
const safeCachePolicy = response => !/(?:private|no-store)/i.test(response.headers.get('cache-control') || '');
const isNeutralAsset = async (response, digest, mediaTypes) => {
  const media = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || response.type !== 'basic' || response.redirected || !safeCachePolicy(response) || !mediaTypes.includes(media)) return false;
  const hash = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('') === digest;
};
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const [response, reload] = await Promise.all([publicFetch(FALLBACK), publicFetch(RELOAD)]);
    if (!(await isNeutralAsset(response, FALLBACK_SHA256, ['text/html'])) ||
        !(await isNeutralAsset(reload, RELOAD_SHA256, ['text/javascript','application/javascript']))) throw new Error('Public offline page unavailable');
    const cache = await caches.open(CACHE);
    await cache.put(FALLBACK, response);
    await cache.put(RELOAD, reload);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  const source = event.source;
  if (event.data !== 'portal-activate-update' || !source?.url) return;
  const sourceURL = new URL(source.url);
  if (sourceURL.origin !== self.location.origin || !sourceURL.pathname.startsWith(BASE)) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const other = windows.some(client => client.id !== source.id && new URL(client.url).origin === self.location.origin && new URL(client.url).pathname.startsWith(BASE));
    if (other) {
      source.postMessage({type:'portal-update-deferred'});
      return;
    }
    await self.skipWaiting();
  })());
});
// Only a fixed, neutral test kind may select a distinct notification.
self.addEventListener('push', event => {
  let test = false;
  try {
    const data = event.data?.json();
    test = data?.version === 1 && data?.kind === 'test' && Object.keys(data).length === 2;
  } catch {}
  event.waitUntil(self.registration.showNotification(test ? 'Portal · Test notification' : 'Portal', {
    body: test ? 'This is a Web Push test from Portal.' : 'You have a new notification. Open Portal to review.',
    icon: new URL(BASE + 'pwa-192.png', self.location.origin).href,
    tag: test ? 'portal-test' : 'portal-notices',
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for (const client of windows) {
      const url = new URL(client.url);
      if (url.origin === self.location.origin && url.pathname.startsWith(BASE)) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(new URL(BASE, self.location.origin).href);
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE) || url.pathname.startsWith('/api/') || url.pathname === '/api' || url.pathname.startsWith('/sanctum/') || url.pathname === '/up') return;
  if (request.mode === 'navigate') {
    // Only a failed navigation can receive a neutral public page; no HTML,
    // session, error or protected route response is ever stored.
    event.respondWith(fetch(request, {cache:'no-store'}).catch(async () => await (await caches.open(CACHE)).match(FALLBACK) || Response.error()));
    return;
  }
  if (!ASSETS.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url.href);
    if (cached) return cached;
    const response = await publicFetch(url.href);
    if (url.href === RELOAD) {
      if (!(await isNeutralAsset(response, RELOAD_SHA256, ['text/javascript','application/javascript']))) return Response.error();
      await cache.put(url.href, response.clone());
      return response;
    }
    const media = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    const safeType = /\\.(?:js)$/.test(url.pathname) ? ['text/javascript','application/javascript'].includes(media) : /\\.css$/.test(url.pathname) ? media === 'text/css' : /\\.woff2?$/.test(url.pathname) ? media.startsWith('font/') || media === 'application/font-woff' || media === 'application/octet-stream' : media.startsWith('image/');
    if (response.status === 200 && response.type === 'basic' && !response.redirected && safeType && safeCachePolicy(response)) {
      await cache.put(url.href, response.clone());
    }
    return response;
  })());
});
`,
      })
    },
  }
}
