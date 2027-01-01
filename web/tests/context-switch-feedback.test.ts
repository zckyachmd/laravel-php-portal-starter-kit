import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createContextSwitchTracker } from '../src/features/team-workspace/context-switch-feedback.ts'
test('context feedback only consumes one matching explicit switch intent', () => {
  const t = createContextSwitchTracker()
  assert.equal(t.consume('a', 'console'), false)
  const first = t.begin('a', 'team')
  assert.equal(t.consume('a', 'console'), false)
  assert.equal(t.consume('other', 'team'), false)
  assert.equal(t.consume('a', 'team'), true)
  assert.equal(t.consume('a', 'team'), false)
  const next = t.begin('a', 'console')
  t.cancel(first)
  assert.equal(t.consume('a', 'console'), true)
  t.begin('a', 'team')
  t.reject('a', 'team')
  assert.equal(t.consume('a', 'team'), false)
  t.begin('a', 'team')
  t.observe('b')
  assert.equal(t.consume('a', 'team'), false)
  t.cancel(next)
})
