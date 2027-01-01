import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { portalBase } from './src/lib/portal-prefix.ts'
import { portalPwa } from './scripts/pwa-build.ts'
import { portalDevPush } from './scripts/pwa-dev.ts'
import { privateDocuments } from './scripts/private-document-policy.ts'
import { thirdPartyBundleModules } from './scripts/third-party-bundle.ts'

function getApiProxyTarget(value: string) {
  if (value === 'http://api:8000') return value

  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'API_PROXY_TARGET must be a loopback HTTP(S) origin or http://api:8000',
    )
  }
  return url.origin
}

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), [
    'API_PROXY_TARGET',
    'PORTAL_URL_PREFIX',
    'VITE_PORTAL_DEV_PUSH',
    'PORTAL_DEV_HTTPS_PORT',
    'PORTAL_DEV_WATCH_POLLING',
  ])
  const base = portalBase(env.PORTAL_URL_PREFIX ?? '')
  const devPush =
    command === 'serve' && !isPreview && env.VITE_PORTAL_DEV_PUSH === 'true'
  const config = {
    base,
    plugins: [
      react(),
      tailwindcss(),
      portalPwa(base),
      thirdPartyBundleModules(),
      ...(devPush ? [portalDevPush(base)] : []),
      privateDocuments(base),
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            // Split only startup modules; keep route-only code lazy and avoid many tiny preloads.
            groups: [
              {
                name: 'react-runtime',
                test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
                tags: ['$initial' as const],
                priority: 3,
              },
              {
                name: 'tanstack-runtime',
                test: /node_modules[\\/]@tanstack[\\/]/,
                tags: ['$initial' as const],
                priority: 2,
              },
              {
                name: 'ui-runtime',
                test: /node_modules[\\/](?:@radix-ui|@floating-ui|radix-ui)[\\/]/,
                tags: ['$initial' as const],
                priority: 1,
              },
              {
                name: 'portal-initial',
                tags: ['$initial' as const],
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  }

  if (command !== 'serve') return config

  const target = getApiProxyTarget(
    env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
  )

  const proxy = {
    '^/api(?:/|$)': { target, changeOrigin: true },
    '^/sanctum/csrf-cookie$': { target, changeOrigin: true },
  }

  const httpsPort = Number(env.PORTAL_DEV_HTTPS_PORT || '443')
  if (
    devPush &&
    (!Number.isInteger(httpsPort) || httpsPort < 1 || httpsPort > 65535)
  ) {
    throw new Error('PORTAL_DEV_HTTPS_PORT must be a valid port')
  }
  return {
    ...config,
    ...(isPreview
      ? { preview: { proxy } }
      : {
          server: {
            proxy,
            ...(devPush
              ? {
                  ws: { protocol: 'wss', clientPort: httpsPort },
                  ...(env.PORTAL_DEV_WATCH_POLLING === 'true'
                    ? { watch: { usePolling: true, interval: 250 } }
                    : {}),
                }
              : {}),
          },
        }),
  }
})
