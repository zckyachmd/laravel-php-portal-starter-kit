import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canContinueToRecoverySecurity,
  recoveryReceiptDelayMs,
} from '../src/features/auth/components/recovery-receipt.ts'
import {
  decodeSession,
  sessionStates,
} from '../src/features/auth/api/session-state.ts'

const user = {
  id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  name: 'Synthetic User',
  username: 'synthetic-user',
  email: 'synthetic@example.invalid',
  email_verified: true,
  avatar_revision: null,
  access_revision: 1,
}
const receipt = { userId: user.id, remaining: 7, total: 8 }

test('receipt delay is 1.5 times the former visual countdown', () => {
  assert.equal(recoveryReceiptDelayMs(7), 7500)
  assert.equal(recoveryReceiptDelayMs(2), 7500)
  assert.equal(recoveryReceiptDelayMs(1), 15000)
  assert.equal(recoveryReceiptDelayMs(0), 15000)
})

test('receipt intent permits Account Security only for the same account-authorized identity', () => {
  for (const state of sessionStates) {
    const session = decodeSession({
      state,
      user: state === 'guest' || state === 'two_factor_challenge' ? null : user,
      capabilities: state === 'authenticated' ? ['admin.console.enter'] : [],
      mfa_required: true,
      ...(state === 'password_change_required'
        ? { password_change_reason: 'first_login' }
        : {}),
    })
    assert.equal(
      canContinueToRecoverySecurity(receipt, session),
      state === 'authenticated' || state === 'team_workspace',
    )
  }
  for (const state of ['authenticated', 'team_workspace']) {
    assert.equal(
      canContinueToRecoverySecurity(
        receipt,
        decodeSession({
          state,
          user: { ...user, id: '01957d3c-d955-7a2d-9a2e-9d782e123457' },
          capabilities:
            state === 'authenticated' ? ['admin.console.enter'] : [],
          mfa_required: true,
        }),
      ),
      false,
    )
  }
})
