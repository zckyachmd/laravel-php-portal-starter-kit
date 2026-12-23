import assert from 'node:assert/strict'
import test from 'node:test'
import { exportMenuState } from '../src/components/shared/export-state.ts'

test('export stats display applied filter and matching row counts without conflation', () => {
  assert.deepEqual(exportMenuState(0, 8), {
    stats: [
      { label: 'Applied filters', value: '0' },
      { label: 'Matching rows', value: '8' },
    ],
    canRequest: true,
  })
  assert.deepEqual(
    exportMenuState(2, 5).stats.map((stat) => stat.value),
    ['2', '5'],
  )
})

test('export options stay unavailable with stale, empty, or pending matching rows', () => {
  assert.equal(exportMenuState(1, null).stats[1].value, 'Checking…')
  assert.equal(exportMenuState(1, null).canRequest, false)
  assert.equal(exportMenuState(0, 0).canRequest, false)
  assert.equal(exportMenuState(0, 8, true).canRequest, false)
  assert.equal(exportMenuState(0, -1).canRequest, false)
  assert.equal(exportMenuState(1, 2).canRequest, true)
})
