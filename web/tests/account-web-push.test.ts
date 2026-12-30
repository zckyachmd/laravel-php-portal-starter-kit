import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeWebPushStatus } from '../src/features/account/api/account-web-push.ts'

test('browser push capability is exact, disabled fails closed, no private keys are returned', () => {
  const disabled = {
    account_id: '1',
    available: false,
    subscribed: false,
    public_key: null,
  }
  assert.deepEqual(decodeWebPushStatus(disabled), disabled)
  assert.throws(() => decodeWebPushStatus({ ...disabled, subscribed: true }))
  assert.throws(() =>
    decodeWebPushStatus({ ...disabled, public_key: 'invalid' }),
  )
  assert.throws(() => decodeWebPushStatus({ ...disabled, available: true }))
  const enabled = { ...disabled, available: true, public_key: 'A'.repeat(87) }
  assert.deepEqual(
    decodeWebPushStatus({ ...enabled, private_key: 'not returned' }),
    enabled,
  )
})
