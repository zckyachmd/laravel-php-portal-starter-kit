import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeWebPushStatus,
  decodeWebPushTestResult,
} from '../src/features/account/api/account-web-push.ts'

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

test('test receipt contains only a valid opaque ID and sanitized provider outcome', () => {
  const id = '019a0000-0000-7000-8000-000000000001'
  for (const status of [
    'queued',
    'provider_accepted',
    'unavailable',
    'expired',
  ]) {
    assert.deepEqual(
      decodeWebPushTestResult({ id, status, endpoint: 'ignored' }),
      { id, status },
    )
  }
  assert.deepEqual(
    decodeWebPushTestResult({
      id,
      status: 'unavailable',
      reason: 'provider_client_error',
      endpoint: 'ignored',
    }),
    { id, status: 'unavailable', reason: 'provider_client_error' },
  )
  assert.deepEqual(
    decodeWebPushTestResult({
      id,
      status: 'unavailable',
      reason: 'arbitrary provider text',
    }),
    { id, status: 'unavailable' },
  )
  assert.throws(() => decodeWebPushTestResult({ id, status: 'delivered' }))
  assert.throws(() =>
    decodeWebPushTestResult({ id: 'unknown', status: 'queued' }),
  )
})
