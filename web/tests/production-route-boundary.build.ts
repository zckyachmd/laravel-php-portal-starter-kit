import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

test('production assets exclude development-only routes, navigation and interactive fixtures', () => {
  const directory = new URL('../dist/assets/', import.meta.url)
  const files = readdirSync(directory).filter((file) => file.endsWith('.js'))
  assert.ok(
    files.length > 0,
    'Run the production build before the artifact guard',
  )
  const source = files
    .map((file) => readFileSync(new URL(file, directory), 'utf8'))
    .join('\n')
  for (const marker of [
    '/settings/catalog',
    '/api/v1/settings/catalog',
    '/preview/components',
    '/preview/registry',
    '/preview/components/registry',
    '/preview/pages',
    '/preview/news',
    'News foundation · development-only synthetic fixture',
    'Choose a state',
    'Page previews',
    '/preview/preferences',
    '/preview/guide',
    '/foundation/registry',
    'Development-only live examples',
    'Preview account',
    'Portal shell · live preview',
    'Component sizing',
    'Registry expansion',
    'Open component preview',
    'Synthetic chat fixture.',
    'data-chat-synthetic-specimen',
  ])
    assert.ok(
      !source.includes(marker),
      'Production contains preview marker: ' + marker,
    )
  assert.ok(
    !files.some((file) =>
      /preview-page|preview-shell|overlay-specimen|registry-specimen|table-specimen|news-specimen|chat-workspace-specimen/.test(
        file,
      ),
    ),
    'Production emits a development showcase chunk',
  )
  for (const marker of [
    '/health',
    '/api/v1/health',
    'API liveness',
    'Page not found',
  ])
    assert.ok(
      source.includes(marker),
      'Actual application marker missing: ' + marker,
    )
})
