import { test } from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../src/components/shared/lucide-icon-manifest.json' with { type: 'json' }
import {
  canonicalIconName,
  moduleIconMatches,
  iconPage,
} from '../src/features/modules/icon-search.ts'
const allowed = manifest.names.map((name) => 'lucide:' + name)
test('canonical package names are deduplicated, legacy aliases preserve exact glyph', () => {
  assert.equal(
    moduleIconMatches([...allowed, 'book', 'records'], '').length,
    2199,
  )
  assert.equal(canonicalIconName('book'), 'book-open')
  assert.equal(canonicalIconName('lucide:book'), 'book')
  assert.equal(canonicalIconName('records'), 'file-text')
  assert.equal(canonicalIconName('settings'), 'settings-2')
  assert.equal(canonicalIconName('lucide:settings'), 'settings')
  assert.equal(canonicalIconName('teams'), 'users-round')
  assert.equal(canonicalIconName('group'), 'layers')
  assert.equal(canonicalIconName('constructor'), null)
  assert.equal(canonicalIconName('lucide:archive-restore'), null)
  assert.equal(canonicalIconName('https://invalid.example/icon'), null)
})
test('canonical and package alias search intersects server allowlist and pages bounded', () => {
  assert.ok(
    moduleIconMatches(allowed, 'archive-restore').includes('archive-arrow-up'),
  )
  assert.ok(moduleIconMatches(allowed, 'file text').includes('file-text'))
  assert.deepEqual(moduleIconMatches(['lucide:book'], 'file text'), [])
  const matches = moduleIconMatches(allowed, '')
  assert.equal(iconPage(matches, 0).names.length, 48)
  assert.equal(iconPage(matches, 999).names.length, 39)
  assert.equal(iconPage(matches, 0).pageCount, 46)
})
