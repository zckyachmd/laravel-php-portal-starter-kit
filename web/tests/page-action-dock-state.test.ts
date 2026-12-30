import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  pageActionDetail,
  pageActionLabels,
  pageActionState,
} from '../src/components/shared/page-action-dock-state.ts'

test('page action state reflects conflict, invalid, busy and dirty before clean', () => {
  assert.equal(pageActionState({}), 'clean')
  assert.equal(pageActionState({ dirty: true }), 'dirty')
  assert.equal(pageActionState({ dirty: true, busy: true }), 'busy')
  assert.equal(
    pageActionState({ dirty: true, valid: false, busy: true }),
    'invalid',
  )
  assert.equal(
    pageActionState({ dirty: true, valid: false, conflict: true, busy: true }),
    'conflict',
  )
})

test('page action labels preserve locale-specific status and mode names', () => {
  const english = (en: string) => en
  const indonesian = (_: string, id: string) => id
  assert.equal(pageActionDetail(english, 'clean'), 'No unsaved changes')
  assert.equal(
    pageActionDetail(indonesian, 'dirty'),
    'Perubahan belum disimpan',
  )
  assert.equal(pageActionDetail(indonesian, 'conflict'), 'Konflik perubahan')
  assert.equal(pageActionLabels(english).showActions, 'Show actions')
  assert.equal(pageActionLabels(indonesian).showActions, 'Tampilkan tindakan')
  assert.notEqual(
    pageActionLabels(indonesian).pinActions,
    pageActionLabels(indonesian).unpinActions,
  )
})
