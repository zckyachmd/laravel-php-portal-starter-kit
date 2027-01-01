import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('shared identity crown is bare, tilted above-left, with accessible status and distinct presence', () => {
  const source = readFileSync(
    new URL(
      '../src/features/access-management/components/access-presentation.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const crown = source.match(
    /aria-label=\{administratorLabel\}[\s\S]*?<Crown[^>]*>/,
  )?.[0]
  assert.ok(crown)
  assert.match(crown, /-top-1 -left-0\.5/)
  assert.match(crown, /text-foreground/)
  assert.match(crown, /focus-visible:outline-2/)
  assert.match(crown, /rotate-\[-28deg\]/)
  assert.doesNotMatch(crown, /bg-card|shadow-sm|rounded-full|border-background/)
  assert.match(source, /relative grid size-11 shrink-0/)
  assert.match(source, /absolute right-0.5 bottom-0.5 size-3/)
})
