import { notificationWorkerSource } from './pwa-notification.ts'
import type { Plugin } from 'vite'

/** Dev-only worker: same registration and neutral delivery, no fetch interception or asset caching. */
export function devPushWorker(base: string): string {
  return `
const BASE = ${JSON.stringify(base)};
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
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
${notificationWorkerSource()}

`
}

export function portalDevPush(base: string): Plugin {
  return {
    name: 'portal-dev-push-only',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (
          (request.method !== 'GET' && request.method !== 'HEAD') ||
          request.url !== base + 'service-worker.js'
        ) {
          next()
          return
        }
        response.setHeader('Cache-Control', 'no-store')
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        response.end(
          request.method === 'HEAD' ? undefined : devPushWorker(base),
        )
      })
    },
  }
}
