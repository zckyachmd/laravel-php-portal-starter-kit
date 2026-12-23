import test from 'node:test'
import assert from 'node:assert/strict'
import { previewDraftState } from '../src/features/preview/pages/overlay-draft.ts'
const saved = {
  name: 'Review sample',
  description: 'Local fixture',
  enabled: true,
}
test('overlay draft detects edits to every field and blocks whitespace-only names', () => {
  assert.deepEqual(previewDraftState(saved, { ...saved }), {
    dirty: false,
    valid: true,
  })
  assert.deepEqual(previewDraftState(saved, { ...saved, name: ' ' }), {
    dirty: true,
    valid: false,
  })
  assert.deepEqual(
    previewDraftState(saved, { ...saved, description: 'Changed' }),
    { dirty: true, valid: true },
  )
  assert.deepEqual(previewDraftState(saved, { ...saved, enabled: false }), {
    dirty: true,
    valid: true,
  })
  assert.deepEqual(previewDraftState(saved, { ...saved }), {
    dirty: false,
    valid: true,
  })
})
