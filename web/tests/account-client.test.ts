import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeProfile,
  decodePreferences,
  decodeSecurity,
  decodeSessions,
  updatePreferences,
  revokeSession,
  changePassword,
  resendPendingEmail,
  cancelPendingEmail,
} from '../src/features/account/api/account-client.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

const current = {
  id: 'opaque-current',
  current: true,
  device: 'Chrome',
  ip_address: null,
  last_active_at: '2026-12-23T01:00:00Z',
}
const other = { ...current, id: 'opaque-other', current: false }
test('account response decoders reject invalid identity and preference data', () => {
  assert.equal(
    decodeProfile({
      id: '1',
      name: 'Test',
      username: 'sample-user',
      email: 'sample@example.test',
      email_verified: true,
      pending_email: null,
      pending_email_expires_at: null,
      profile_updated_at: null,
    }).email_verified,
    true,
  )
  assert.throws(() =>
    decodeProfile({
      id: '1',
      name: 'Test',
      username: 'sample-user',
      email: 'sample@example.test',
      email_verified: 'yes',
    }),
  )
  assert.deepEqual(
    decodePreferences({
      locale: 'id',
      timezone: 'Asia/Jakarta',
      appearance: 'dark',
    }),
    { locale: 'id', timezone: 'Asia/Jakarta', appearance: 'dark' },
  )
  assert.throws(() =>
    decodePreferences({
      locale: 'id',
      timezone: 'unknown/timezone',
      appearance: 'dark',
    }),
  )
  assert.throws(() =>
    decodeSecurity({
      totp_enabled: 1,
      password_enabled: true,
      totp_recovery_pending: false,
    }),
  )
})
test('sessions require exactly one current opaque reference and valid timestamp', () => {
  assert.equal(
    decodeSessions({ sessions: [current, other] }).sessions.length,
    2,
  )
  assert.throws(() => decodeSessions({ sessions: [other] }))
  assert.throws(() =>
    decodeSessions({ sessions: [current, { ...other, id: current.id }] }),
  )
  assert.throws(() =>
    decodeSessions({ sessions: [{ ...current, last_active_at: 'bad' }] }),
  )
})
test('preference patch and revoke use CSRF, encode exact opaque ID, and do not retry failed proof', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    value: { cookie: 'XSRF-TOKEN=synthetic' },
    configurable: true,
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      if (path === '/sanctum/csrf-cookie')
        return new Response(null, { status: 204 })
      if (path.endsWith('/preferences'))
        return Response.json({
          locale: 'id',
          timezone: 'Asia/Jakarta',
          appearance: 'dark',
        })
      return new Response(null, { status: 423 })
    },
  )
  await updatePreferences({
    locale: 'id',
    timezone: 'Asia/Jakarta',
    appearance: 'dark',
  })
  await assert.rejects(
    revokeSession('opaque/other'),
    (e) => e instanceof ApiHttpError && e.status === 423,
  )
  assert.equal(calls[1]?.[1]?.method, 'PATCH')
  assert.equal(calls[3]?.[0], '/api/v1/account/sessions/opaque%2Fother')
  assert.equal(calls[3]?.[1]?.method, 'DELETE')
  assert.equal(
    new Headers(calls[3]?.[1]?.headers).get('X-XSRF-TOKEN'),
    'synthetic',
  )
  assert.equal(calls.length, 4)
})

test('account security recovery marker is authoritative', () => {
  assert.deepEqual(
    decodeSecurity({
      totp_enabled: true,
      password_enabled: true,
      totp_recovery_pending: true,
    }),
    { totp_enabled: true, password_enabled: true, totp_recovery_pending: true },
  )
  assert.throws(() =>
    decodeSecurity({ totp_enabled: true, password_enabled: true }),
  )
})
test('password change sends only approved fields via PATCH with CSRF', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    value: { cookie: 'XSRF-TOKEN=synthetic' },
    configurable: true,
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  let call: RequestInit | undefined
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      if (path === '/sanctum/csrf-cookie')
        return new Response(null, { status: 204 })
      assert.equal(path, '/api/v1/account/password')
      call = options
      return new Response(null, { status: 204 })
    },
  )
  await changePassword({
    current_password: 'old-test-value',
    password: 'new-test-value',
    password_confirmation: 'new-test-value',
  })
  assert.equal(call?.method, 'PATCH')
  assert.equal(new Headers(call?.headers).get('X-XSRF-TOKEN'), 'synthetic')
})

test('pending email remains separate from verified identity and nullable timestamps are validated', () => {
  const base = {
    id: 'test',
    name: 'Sample',
    username: 'sample-user',
    email: 'current@example.test',
    email_verified: true,
    pending_email: 'next@example.test',
    pending_email_expires_at: '2026-12-23T08:00:00Z',
    profile_updated_at: null,
  }
  const result = decodeProfile(base)
  assert.equal(result.email, 'current@example.test')
  assert.equal(result.pending_email, 'next@example.test')
  assert.equal(result.email_verified, true)
  assert.throws(() =>
    decodeProfile({ ...base, pending_email_expires_at: null }),
  )
  assert.throws(() =>
    decodeProfile({ ...base, profile_updated_at: 'bad-date' }),
  )
})
test('pending email resend/cancel are exact separate CSRF-protected operations', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    value: { cookie: 'XSRF-TOKEN=synthetic' },
    configurable: true,
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return new Response(null, { status: 204 })
    },
  )
  await resendPendingEmail()
  await cancelPendingEmail()
  assert.equal(calls[1]?.[0], '/api/v1/account/email/resend')
  assert.equal(calls[1]?.[1]?.method, 'POST')
  assert.equal(calls[3]?.[0], '/api/v1/account/email/pending')
  assert.equal(calls[3]?.[1]?.method, 'DELETE')
  assert.equal(
    new Headers(calls[3]?.[1]?.headers).get('X-XSRF-TOKEN'),
    'synthetic',
  )
})
