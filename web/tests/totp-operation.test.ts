import test from 'node:test'
import assert from 'node:assert/strict'
import { requiresDirectTotpProof } from '../src/features/account/components/totp-operation.ts'

test('replacement and removal always require an explicit proof at operation start', () => {
  assert.equal(requiresDirectTotpProof('regenerate'), true)
  assert.equal(requiresDirectTotpProof('disable'), true)
  assert.equal(requiresDirectTotpProof('resume'), false)
  assert.equal(requiresDirectTotpProof('enroll'), false)
})
