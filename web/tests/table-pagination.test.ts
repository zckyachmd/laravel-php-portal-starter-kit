import assert from 'node:assert/strict'
import test from 'node:test'
import { tablePaginationInfo } from '../src/components/shared/table-pagination.ts'

test('pagination summary reports the exact first and final visible ranges', () => {
  assert.deepEqual(tablePaginationInfo(1, 5, 8), {
    first: 1,
    last: 5,
    totalPages: 2,
  })
  assert.deepEqual(tablePaginationInfo(2, 5, 8), {
    first: 6,
    last: 8,
    totalPages: 2,
  })
  assert.deepEqual(tablePaginationInfo(1, 10, 8), {
    first: 1,
    last: 8,
    totalPages: 1,
  })
  assert.deepEqual(tablePaginationInfo(1, 5, 0), {
    first: 0,
    last: 0,
    totalPages: 1,
  })
})
