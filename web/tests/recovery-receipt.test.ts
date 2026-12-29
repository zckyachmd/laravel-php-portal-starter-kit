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
  id: 'receipt-user',
  name: 'Synthetic User',
  username: 'synthetic-user',
  email: 'synthetic@example.invalid',
  email_verified: true,
}
const receipt = { userId: user.id, remaining: 7, total: 8 }

test('receipt delay is 1.5 times the former visual countdown', () => {
  assert.equal(recoveryReceiptDelayMs(7), 7500)
  assert.equal(recoveryReceiptDelayMs(2), 7500)
  assert.equal(recoveryReceiptDelayMs(1), 15000)
  assert.equal(recoveryReceiptDelayMs(0), 15000)
})

test('receipt intent permits navigation only for the same fully authorized identity', () => {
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
      state === 'authenticated',
    )
  }
  assert.equal(
    canContinueToRecoverySecurity(
      receipt,
      decodeSession({
        state: 'authenticated',
        user: { ...user, id: 'different-user' },
        capabilities: ['admin.console.enter'],
        mfa_required: true,
      }),
    ),
    false,
  )
})
