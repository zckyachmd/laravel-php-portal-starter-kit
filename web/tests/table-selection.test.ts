import test from 'node:test'
import assert from 'node:assert/strict'
import {
  selectionState,
  toggleRecord,
  toggleVisible,
} from '../src/components/shared/table-selection.ts'

test('visible selection computes mixed, complete and empty states by record ID', () => {
  assert.deepEqual(selectionState(['1', '4'], ['1', '2', '3']), {
    all: false,
    some: true,
    count: 1,
  })
  assert.deepEqual(selectionState(['1', '2', '3', '4'], ['1', '2', '3']), {
    all: true,
    some: true,
    count: 3,
  })
  assert.deepEqual(selectionState(['1'], []), {
    all: false,
    some: false,
    count: 0,
  })
  assert.deepEqual(selectionState(['4'], ['1', '2', '3']), {
    all: false,
    some: false,
    count: 0,
  })
})

test('select all affects only visible page and preserves prior selected IDs', () => {
  const selected = toggleVisible(['4', '1'], ['1', '2', '3'])
  assert.deepEqual(selected, ['4', '1', '2', '3'])
  assert.deepEqual(toggleVisible(selected, ['1', '2', '3']), ['4'])
  assert.deepEqual(toggleVisible(['4'], []), ['4'])
})

test('toggle record preserves other selected IDs; visible toggle deduplicates', () => {
  assert.deepEqual(toggleRecord(['1', '2', '3'], '2'), ['1', '3'])
  assert.deepEqual(toggleRecord(['1', '3'], '2'), ['1', '3', '2'])
  assert.deepEqual(toggleVisible(['1', '1'], ['1', '2', '2']), ['1', '2'])
})
