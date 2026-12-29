import test from 'node:test'
import assert from 'node:assert/strict'
import {
  login,
  register,
  forgotPassword,
  resetPassword,
  getAuthOptions,
  challenge,
  getSession,
  getRecoveryCodes,
  acknowledgeRecoveryCodes,
  cancelTotpEnrollment,
  resendVerification,
} from '../src/features/auth/api/auth-client.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

function mockDocument(t: Parameters<Parameters<typeof test>[1]>[0]) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    value: { cookie: 'XSRF-TOKEN=signed%2Btoken%3D' },
    configurable: true,
  })
  t.after(() => {
    if (original) {
      Object.defineProperty(globalThis, 'document', original)
    } else Reflect.deleteProperty(globalThis, 'document')
  })
}

test('login uses same-origin CSRF cookie first and sends decoded header only on mutation', async (t) => {
  mockDocument(t)
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return calls.length === 1
        ? new Response(null, { status: 204 })
        : Response.json({ two_factor: true })
    },
  )
  assert.equal(await login('sample@example.test', 'synthetic-password'), true)
  assert.equal(calls.length, 2)
  assert.equal(calls[0]?.[0], '/sanctum/csrf-cookie')
  assert.equal(calls[1]?.[0], '/api/v1/auth/login')
  const request = calls[1]?.[1]
  assert.equal(request?.credentials, 'same-origin')
  assert.equal(
    new Headers(request?.headers).get('X-XSRF-TOKEN'),
    'signed+token=',
  )
  assert.equal(new Headers(request?.headers).get('Authorization'), null)
  assert.deepEqual(JSON.parse(request?.body as string), {
    identifier: 'sample@example.test',
    password: 'synthetic-password',
  })
})

test('a 419 challenge error is never automatically replayed', async (t) => {
  mockDocument(t)
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    calls.push(path)
    return calls.length === 1
      ? new Response(null, { status: 204 })
      : new Response(null, { status: 419 })
  })
  await assert.rejects(
    challenge({ code: '000000' }),
    (error: unknown) => error instanceof ApiHttpError && error.status === 419,
  )
  assert.deepEqual(calls, [
    '/sanctum/csrf-cookie',
    '/api/v1/auth/two-factor-challenge',
  ])
})

test('sensitive session and recovery reads are no-store, abortable, and do not call CSRF mutation', async (t) => {
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return path.endsWith('/session')
        ? Response.json({
            state: 'guest',
            user: null,
            capabilities: [],
            mfa_required: true,
          })
        : Response.json(['test-only-code'])
    },
  )
  const { signal } = new AbortController()
  assert.equal((await getSession(signal)).state, 'guest')
  assert.deepEqual(await getRecoveryCodes(signal), ['test-only-code'])
  for (const [, request] of calls) {
    assert.equal(request?.cache, 'no-store')
    assert.equal(request?.credentials, 'same-origin')
    assert.equal(request?.signal, signal)
  }
})

test('recovery acknowledgement uses separate mutation with no recovery code data payload', async (t) => {
  mockDocument(t)
  let request: RequestInit | undefined
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      if (path.endsWith('acknowledge')) request = options
      return new Response(null, { status: 204 })
    },
  )
  await acknowledgeRecoveryCodes()
  assert.equal(request?.method, 'POST')
  assert.equal(request?.body, undefined)
})

test('registration options are no-store and strict booleans, never inferred', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      assert.equal(path, '/api/v1/auth/options')
      assert.equal(options?.cache, 'no-store')
      return Response.json({
        registration_enabled: false,
        forgot_password_enabled: true,
        reset_email_enabled: false,
        invitation_enabled: true,
        invitation_available: true,
        passkeys_enabled: false,
        allow_username_sign_in: true,
        password_policy: {
          password_min_length: 12,
          password_max_bytes: 72,
          password_require_uppercase: false,
          password_require_lowercase: false,
          password_require_digit: false,
          password_require_symbol: false,
        },
      })
    },
  )
  assert.deepEqual(await getAuthOptions(), {
    registration_enabled: false,
    forgot_password_enabled: true,
    reset_email_enabled: false,
    invitation_enabled: true,
    invitation_available: true,
    passkeys_enabled: false,
    allow_username_sign_in: true,
    password_policy: {
      password_min_length: 12,
      password_max_bytes: 72,
      password_require_uppercase: false,
      password_require_lowercase: false,
      password_require_digit: false,
      password_require_symbol: false,
    },
  })
})
test('registration and password recovery use exact CSRF-protected operation and responses', async (t) => {
  mockDocument(t)
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return new Response(null, {
        status: path.endsWith('/register')
          ? 201
          : path.endsWith('/forgot-password')
            ? 202
            : 204,
      })
    },
  )
  const credentials = {
    email: 'sample@example.test',
    password: 'synthetic-password',
    password_confirmation: 'synthetic-password',
  }
  await register({ ...credentials, name: 'Sample', username: 'sample-user' })
  await forgotPassword({ email: credentials.email })
  await resetPassword({ ...credentials, token: 'synthetic-token' })
  assert.deepEqual(
    calls.map((c) => c[0]),
    [
      '/sanctum/csrf-cookie',
      '/api/v1/auth/register',
      '/sanctum/csrf-cookie',
      '/api/v1/auth/forgot-password',
      '/sanctum/csrf-cookie',
      '/api/v1/auth/reset-password',
    ],
  )
  assert.equal(
    JSON.parse(calls[5]?.[1]?.body as string).token,
    'synthetic-token',
  )
  assert.equal(
    new Headers(calls[5]?.[1]?.headers).get('X-XSRF-TOKEN'),
    'signed+token=',
  )
})

test('quick registration omits username and sends only required identity fields', async (t) => {
  mockDocument(t)
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return new Response(null, {
        status: path.endsWith('/register') ? 201 : 204,
      })
    },
  )
  const input = {
    name: 'Synthetic User',
    email: 'synthetic@example.test',
    password: 'synthetic-password',
    password_confirmation: 'synthetic-password',
  }
  await register(input)
  assert.equal(calls[1]?.[0], '/api/v1/auth/register')
  assert.deepEqual(JSON.parse(calls[1]?.[1]?.body as string), input)
  assert.equal(
    new Headers(calls[1]?.[1]?.headers).get('X-XSRF-TOKEN'),
    'signed+token=',
  )
})

test('username login uses the same identifier payload and retains field errors from a rejected mutation', async (t) => {
  mockDocument(t)
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return calls.length === 1
        ? new Response(null, { status: 204 })
        : Response.json(
            { errors: { identifier: ['Invalid credentials'] } },
            { status: 422 },
          )
    },
  )
  await assert.rejects(
    login(' sample-user ', 'synthetic-password'),
    (e) =>
      e instanceof ApiHttpError &&
      e.status === 422 &&
      e.validationFields.includes('identifier'),
  )
  assert.deepEqual(JSON.parse(calls[1]?.[1]?.body as string), {
    identifier: 'sample-user',
    password: 'synthetic-password',
  })
})

test('recovery challenge uses authoritative remaining count; TOTP remains no-content', async (t) => {
  mockDocument(t)
  let response = Response.json({ remaining: 7, total: 8 })
  t.mock.method(globalThis, 'fetch', async (path: string) =>
    path.endsWith('csrf-cookie')
      ? new Response(null, { status: 204 })
      : response,
  )
  assert.deepEqual(await challenge({ recovery_code: 'fixture-only' }), {
    remaining: 7,
    total: 8,
  })
  response = Response.json({ remaining: 0, total: 8 })
  assert.deepEqual(await challenge({ recovery_code: 'fixture-only' }), {
    remaining: 0,
    total: 8,
  })
  response = Response.json({ remaining: 9, total: 8 })
  await assert.rejects(challenge({ recovery_code: 'fixture-only' }))
  response = Response.json({ remaining: 1.5, total: 8 })
  await assert.rejects(challenge({ recovery_code: 'fixture-only' }))
  response = new Response(null, { status: 204 })
  await assert.rejects(challenge({ recovery_code: 'fixture-only' }))
  assert.equal(await challenge({ code: '000000' }), null)
})

test('verification resend returns accepted vs already-verified, and preserves server Retry-After', async (t) => {
  mockDocument(t)
  let response = new Response(null, { status: 202 })
  t.mock.method(globalThis, 'fetch', async (path: string) =>
    path.endsWith('csrf-cookie')
      ? new Response(null, { status: 204 })
      : response,
  )
  assert.equal(await resendVerification(), true)
  response = new Response(null, { status: 204 })
  assert.equal(await resendVerification(), false)
  response = new Response(null, {
    status: 429,
    headers: { 'Retry-After': '45' },
  })
  await assert.rejects(
    resendVerification(),
    (error: unknown) =>
      error instanceof ApiHttpError &&
      error.status === 429 &&
      error.retryAfterSeconds === 45,
  )
})

test('cancel enrollment uses its own CSRF-protected endpoint without factor or recovery secret payload', async (t) => {
  mockDocument(t)
  const calls: Array<[string, RequestInit | undefined]> = []
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options?: RequestInit) => {
      calls.push([path, options])
      return new Response(null, { status: 204 })
    },
  )
  await cancelTotpEnrollment()
  assert.deepEqual(
    calls.map(([path]) => path),
    ['/sanctum/csrf-cookie', '/api/v1/auth/user/two-factor-enrollment'],
  )
  assert.equal(calls[1]?.[1]?.method, 'DELETE')
  assert.equal(calls[1]?.[1]?.body, undefined)
  assert.equal(
    new Headers(calls[1]?.[1]?.headers).get('X-XSRF-TOKEN'),
    'signed+token=',
  )
})
