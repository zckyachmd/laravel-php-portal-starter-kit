import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  validatePreviewSection,
  validatePreviewFamily,
  validatePreviewPageState,
  pagePreviewStates,
  previewSections,
} from '../src/features/preview/pages/preview-route-state.ts'
test('preview component deep links validate every category and normalize invalid or missing values', () => {
  for (const { value } of previewSections)
    assert.deepEqual(validatePreviewSection({ section: value }), {
      section: value,
    })
  assert.deepEqual(validatePreviewSection({}), { section: 'all' })
  assert.deepEqual(validatePreviewSection({ section: ['forms', 'tables'] }), {
    section: 'all',
  })
  assert.deepEqual(validatePreviewSection({ section: 'users' }), {
    section: 'all',
  })
})
test('registry family URL supports direct navigation and defaults to Forms on unknown value', () => {
  for (const family of [
    'forms',
    'navigation',
    'feedback',
    'media',
    'communication',
  ])
    assert.deepEqual(validatePreviewFamily({ family }), { family })
  assert.deepEqual(validatePreviewFamily({ family: 'unknown' }), {
    family: 'forms',
  })
  assert.deepEqual(validatePreviewFamily({}), { family: 'forms' })
})

test('page state preview supports explicit state and context without modifying actual status', () => {
  for (const state of pagePreviewStates)
    assert.deepEqual(validatePreviewPageState({ state, context: 'public' }), {
      state,
      context: 'public',
    })
  assert.deepEqual(
    validatePreviewPageState({ state: 403, context: 'workspace' }),
    { state: 403, context: 'workspace' },
  )
  assert.deepEqual(
    validatePreviewPageState({ state: ['500'], context: 'root' }),
    { state: 404, context: 'workspace' },
  )
  assert.deepEqual(validatePreviewPageState({}), {
    state: 404,
    context: 'workspace',
  })
})
