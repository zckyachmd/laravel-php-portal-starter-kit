import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path: string) =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('nested content scrolls into its parent without removing overlay boundaries', () => {
  const service = source(
    'features/operations/components/service-health-card.tsx',
  )
  const role = source('features/roles/components/role-change-summary.tsx')
  assert.match(service, /overflow-y-auto overscroll-y-auto/)
  assert.match(
    role,
    /overflow-y-auto overscroll-y-auto[\s\S]*?role="region"[\s\S]*?tabIndex=\{0\}/,
  )
  for (const component of ['dialog', 'sheet', 'drawer']) {
    assert.match(
      source(`components/ui/${component}.tsx`),
      /overflow-y-auto overscroll-contain/,
    )
  }
  assert.match(
    source('features/chat/components/chat-message-list.tsx'),
    /overflow-y-auto overscroll-contain/,
  )
  assert.match(source('styles/shell.css'), /overscroll-behavior: contain/)
})
