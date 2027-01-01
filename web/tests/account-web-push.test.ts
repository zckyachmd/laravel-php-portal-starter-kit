import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeWebPushStatus,
  decodeWebPushTestResult,
} from '../src/features/account/api/account-web-push.ts'

test('browser push capability is exact, disabled fails closed, no private keys are returned', () => {
  const disabled = {
    account_id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    access_revision: 3,
    renewable: false,
    available: false,
    subscribed: false,
    public_key: null,
  }
  assert.deepEqual(decodeWebPushStatus(disabled), disabled)
  assert.throws(() => decodeWebPushStatus({ ...disabled, account_id: '1' }))
  assert.throws(() => decodeWebPushStatus({ ...disabled, subscribed: true }))
  assert.throws(() => decodeWebPushStatus({ ...disabled, renewable: true }))
  assert.throws(() => decodeWebPushStatus({ ...disabled, access_revision: -1 }))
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

test('automatic renewal is limited to the same admitted revision and already granted browser consent', async () => {
  const { canRenewWebPush, matchesPushApplicationKey, nextPushRenewalAttempt } =
    await import('../src/features/account/api/web-push-renewal.ts')
  const stale = {
    account_id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    access_revision: 4,
    available: true,
    public_key: 'A'.repeat(87),
    subscribed: false,
    renewable: true,
  }
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      4,
      'granted',
      true,
    ),
    true,
  )
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123457',
      4,
      'granted',
      true,
    ),
    false,
  )
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      3,
      'granted',
      true,
    ),
    false,
  )
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      4,
      'denied',
      true,
    ),
    false,
  )
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      4,
      'default',
      true,
    ),
    false,
  )
  assert.equal(
    canRenewWebPush(
      stale,
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      4,
      'granted',
      false,
    ),
    false,
  )
  assert.equal(
    canRenewWebPush(
      { ...stale, renewable: false },
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
      4,
      'granted',
      true,
    ),
    false,
  )
  assert.equal(
    matchesPushApplicationKey(
      new Uint8Array([1, 2]).buffer,
      new Uint8Array([1, 2]),
    ),
    true,
  )
  assert.equal(
    matchesPushApplicationKey(
      new Uint8Array([0, 2]).buffer,
      new Uint8Array([1, 2]),
    ),
    false,
  )
  assert.equal(matchesPushApplicationKey(null, new Uint8Array([1, 2])), false)
  const first = nextPushRenewalAttempt(
    null,
    '01957d3c-d955-7a2d-9a2e-9d782e123456:4',
    1000,
  )!
  assert.equal(
    nextPushRenewalAttempt(
      first,
      '01957d3c-d955-7a2d-9a2e-9d782e123456:4',
      1001,
    ),
    null,
  )
  const second = nextPushRenewalAttempt(
    first,
    '01957d3c-d955-7a2d-9a2e-9d782e123456:4',
    31000,
  )!
  assert.equal(second.count, 2)
  assert.equal(
    nextPushRenewalAttempt(
      second,
      '01957d3c-d955-7a2d-9a2e-9d782e123456:4',
      100000,
    ),
    null,
  )
  assert.equal(
    nextPushRenewalAttempt(
      { ...first, terminal: true },
      '01957d3c-d955-7a2d-9a2e-9d782e123456:4',
      100000,
    ),
    null,
  )
  assert.equal(
    nextPushRenewalAttempt(
      second,
      '01957d3c-d955-7a2d-9a2e-9d782e123456:5',
      100000,
    )?.count,
    1,
  )
})
