import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('Lucide canonical aliases, API allowlist and bounded lazy imports match installed package metadata', () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/icons-sync.mjs', import.meta.url)),
    '--check',
  ])
})

test('runtime icon resolver uses bounded lazy package imports, not the full dynamic map', async () => {
  const { readFileSync, readdirSync } = await import('node:fs')
  const shared = new URL('../src/components/shared/', import.meta.url)
  const resolver = readFileSync(new URL('navigation-icon.tsx', shared), 'utf8')
  const manifest = JSON.parse(
    readFileSync(new URL('lucide-icon-manifest.json', shared), 'utf8'),
  )
  const batches = readdirSync(
    new URL('navigation-icon-batches/', shared),
  ).filter((name) => /^batch-\d+\.ts$/.test(name))
  if (
    !resolver.includes('navigation-icon-batches/index') ||
    resolver.includes('lucide-react/dynamicIconImports') ||
    batches.length !== Math.ceil(manifest.names.length / 44)
  )
    throw new Error('Runtime icon loading must retain bounded lazy batches.')
})
