import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

function getApiProxyTarget(value: string) {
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
    throw new Error('API_PROXY_TARGET must be a loopback HTTP(S) origin')
  }
  return url.origin
}

// https://vite.dev/config/
export default defineConfig(({ command, mode, isPreview }) => {
  const config = {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  }

  if (command !== 'serve' || isPreview) return config

  const env = loadEnv(mode, process.cwd(), 'API_PROXY_TARGET')
  const target = getApiProxyTarget(
    env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
  )

  return {
    ...config,
    server: { proxy: { '^/api(?:/|$)': { target, changeOrigin: true } } },
  }
})
