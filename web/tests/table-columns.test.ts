import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hasOptionalTableColumns,
  hiddenTableColumnIds,
  setTableColumnVisibility,
  visibleTableColumns,
} from '../src/components/shared/table-columns.ts'

const columns = [
  { id: 'name', required: true },
  { id: 'status' },
  { id: 'updated' },
]

test('required identity stays visible despite stale hidden preferences', () => {
  assert.deepEqual(
    visibleTableColumns(columns, ['name', 'updated', 'unknown']),
    [columns[0], columns[1]],
  )
})

test('column changes preserve only eligible optional IDs and unique selection', () => {
  assert.deepEqual(
    setTableColumnVisibility(
      columns,
      ['updated', 'updated', 'unknown', 'name'],
      'status',
      false,
    ),
    ['status', 'updated'],
  )
  assert.deepEqual(
    setTableColumnVisibility(columns, ['status'], 'status', true),
    [],
  )
  assert.deepEqual(
    setTableColumnVisibility(columns, ['updated'], 'name', false),
    ['updated'],
  )
  assert.deepEqual(
    setTableColumnVisibility(columns, ['updated'], 'unauthorized', false),
    ['updated'],
  )
  assert.deepEqual(hiddenTableColumnIds(columns, ['name', 'unknown']), [])
})

test('Columns is actionable only when an eligible optional field is present', () => {
  assert.equal(hasOptionalTableColumns(columns), true)
  assert.equal(hasOptionalTableColumns([columns[0]]), false)
  assert.equal(hasOptionalTableColumns([]), false)
})
