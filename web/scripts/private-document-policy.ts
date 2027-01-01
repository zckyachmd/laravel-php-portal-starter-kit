import type { Plugin, ViteDevServer } from 'vite'

/** Canonical announcements and removed paths never share a cached SPA document. */
export function privateAnnouncementDocument(
  url: string,
  base: string,
): boolean {
  const pathname = new URL(url, 'http://localhost').pathname
  if (!pathname.startsWith(base)) return false
  const path = '/' + pathname.slice(base.length)
  return (
    /^\/(?:announcements|news)(?:\/|$)/.test(path) ||
    /^\/workspace\/[^/]+\/(?:announcements|news)(?:\/|$)/.test(path) ||
    /^\/settings\/modules\/(?:announcements|news)(?:\/|$)/.test(path)
  )
}

export function privateDocuments(base: string): Plugin {
  const configure = (server: Pick<ViteDevServer, 'middlewares'>) => {
    server.middlewares.use((request, response, next) => {
      if (
        request.url &&
        (request.method === 'GET' || request.method === 'HEAD') &&
        privateAnnouncementDocument(request.url, base)
      ) {
        // Vite's HTML sender sets no-cache after middleware; keep no-store on
        // this response only, without changing hashed asset caching.
        const setHeader = response.setHeader.bind(response)
        response.setHeader = (name, value) =>
          setHeader(
            name,
            name.toLowerCase() === 'cache-control'
              ? 'no-store, private'
              : value,
          )
        response.setHeader('Cache-Control', 'no-store, private')
        delete request.headers['if-none-match']
        delete request.headers['if-modified-since']
      }
      next()
    })
  }
  return {
    name: 'portal-private-announcement-documents',
    configureServer: configure,
    configurePreviewServer: configure,
  }
}
