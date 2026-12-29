import test from 'node:test'
import assert from 'node:assert/strict'
import {
  needsOptionSearch,
  optionDrawerCompactFraction,
} from '../src/components/shared/option-value.ts'

test('short fixed choices use typeahead rather than a search field', () => {
  const options = [
    { value: 'active', label: 'Active' },
    { value: 'archived', label: 'Archived' },
  ]
  assert.equal(needsOptionSearch(options), false)
  assert.equal(needsOptionSearch(options, true), true)
  assert.equal(needsOptionSearch([]), false)
  assert.equal(
    needsOptionSearch(
      Array.from({ length: 7 }, (_, i) => ({
        value: String(i),
        label: 'Option ' + i,
      })),
    ),
    true,
  )
})
test('remote and category search stay searchable even with no result or one result', () => {
  assert.equal(needsOptionSearch([], false, true), true)
  assert.equal(needsOptionSearch([], false, false, true), true)
  assert.equal(
    needsOptionSearch([
      { value: 'x', label: 'Long label', description: 'Searchable detail' },
    ]),
    true,
  )
})

test('compact drawer snap fits initial row count without expanding past the comfortable bound', () => {
  assert.ok(
    optionDrawerCompactFraction(3, 884) < optionDrawerCompactFraction(400, 884),
  )
  assert.equal(
    optionDrawerCompactFraction(0, 884),
    optionDrawerCompactFraction(3, 884),
  )
  assert.equal(optionDrawerCompactFraction(400, 320), 0.56)
})
