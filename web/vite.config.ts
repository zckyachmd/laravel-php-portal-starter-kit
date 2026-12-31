import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { portalBase } from './src/lib/portal-prefix.ts'
import { portalPwa } from './scripts/pwa-build.ts'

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
  ])
  const base = portalBase(env.PORTAL_URL_PREFIX ?? '')
  const config = {
    base,
    plugins: [react(), tailwindcss(), portalPwa(base)],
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

  return {
    ...config,
    ...(isPreview ? { preview: { proxy } } : { server: { proxy } }),
  }
})
