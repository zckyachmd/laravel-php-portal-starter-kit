import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
test('shared affix field composes one native InputGroup with both non-interactive affixes', () => {
  const input = source('components/shared/affix-input.tsx')
  assert.equal([...input.matchAll(/<InputGroupInput\b/g)].length, 1)
  assert.match(input, /align="inline-start"/)
  assert.match(input, /align="inline-end"/)
  assert.match(input, /aria-describedby=\{describedBy/)
  assert.match(input, /\{\.\.\.props\}/)
  for (const path of [
    'features/modules/components/addon-settings-fields.tsx',
    'features/settings/pages/operations-settings-page.tsx',
    'features/settings/components/security-policy-fields.tsx',
  ]) {
    assert.match(source(path), /<AffixInput\b/)
  }
})
test('Chat privacy note keeps exact security boundary and Guide link without a card', () => {
  const chat = source('features/chat/pages/chat-settings-page.tsx')
  const note =
    chat.match(
      /<aside[^>]*>[\s\S]*?Security & privacy[\s\S]*?<\/aside>/,
    )?.[0] ?? ''
  assert.match(note, /not end-to-end encrypted/)
  assert.match(note, /without media or raw HTML/)
  assert.match(note, /Access is authorized by the server/)
  assert.match(note, /to="\/guide"/)
  assert.doesNotMatch(note, /<Card/)
})
