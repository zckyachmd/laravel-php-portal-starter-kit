import test from 'node:test'
import assert from 'node:assert/strict'
import { canAcknowledgeRecoveryCodes } from '../src/components/shared/recovery-code-storage-state.ts'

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
