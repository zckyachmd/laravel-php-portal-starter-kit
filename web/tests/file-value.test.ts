import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeFiles } from '../src/components/shared/file-value.ts'
const a = new File(['one'], 'example.txt', {
  lastModified: 12,
  type: 'text/plain',
})
const duplicate = new File(['one'], 'example.txt', {
  lastModified: 12,
  type: 'text/plain',
})
const b = new File(['two-two'], 'example.txt', {
  lastModified: 13,
  type: 'text/plain',
})
test('multiple file selection deduplicates repeated picks but preserves distinct files', () => {
  assert.deepEqual(mergeFiles([a], [duplicate, b], true), [a, b])
})
test('single selection replaces existing file and cancel preserves it', () => {
  assert.deepEqual(mergeFiles([a], [b], false), [b])
  assert.deepEqual(mergeFiles([a], [], false), [a])
})
