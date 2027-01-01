import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canAcknowledgeRecoveryCodes,
  canFinishRecoveryRotation,
  canCompleteRecoveryEnrollment,
} from '../src/components/shared/recovery-code-storage-state.ts'

test('recovery confirmation requires real codes, export and deliberate acknowledgment', () => {
  for (const [count, exported, saved] of [
    [0, true, true],
    [8, false, true],
    [8, true, false],
    [8, false, false],
  ] as const) {
    assert.equal(canAcknowledgeRecoveryCodes(count, exported, saved), false)
  }
  assert.equal(canAcknowledgeRecoveryCodes(8, true, true), true)
})

test('replacement finish requires a current candidate and a completed export action, not a checkbox', () => {
  const now = Date.parse('2026-12-28T00:00:00Z')
  const expiry = '2026-12-28T00:05:00Z'
  assert.equal(canFinishRecoveryRotation(8, true, expiry, now), true)
  assert.equal(canFinishRecoveryRotation(8, false, expiry, now), false)
  assert.equal(canFinishRecoveryRotation(0, true, expiry, now), false)
  assert.equal(canFinishRecoveryRotation(8, true, null, now), false)
  assert.equal(canFinishRecoveryRotation(8, true, 'invalid', now), false)
  assert.equal(
    canFinishRecoveryRotation(8, true, expiry, Date.parse(expiry)),
    false,
  )
})

test('forced enrollment activation requires codes and successful export, without an extra checkbox', () => {
  assert.equal(canCompleteRecoveryEnrollment(8, true), true)
  assert.equal(canCompleteRecoveryEnrollment(8, false), false)
  assert.equal(canCompleteRecoveryEnrollment(0, true), false)
})
