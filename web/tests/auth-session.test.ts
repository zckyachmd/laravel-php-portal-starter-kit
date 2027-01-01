import { decodeAccess } from '../src/features/access/api/get-access.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeSession,
  readXsrfToken,
  safeQrSource,
  isPrivateQueryKey,
  sessionRoutes,
  permitsSessionPath,
  ownsAuthFlowPath,
  validateResetSearch,
  validateHelpSearch,
  validNewPassword,
  validUsername,
} from '../src/features/auth/api/session-state.ts'

const user = {
  id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  name: 'Sample',
  username: 'sample-user',
  email: 'sample@example.test',
  email_verified: true,
  avatar_revision: null,
  access_revision: 1,
}
const guest = {
  state: 'guest',
  user: null,
  capabilities: [],
  mfa_required: true,
}

test('session gate accepts only authoritative, consistent state responses', () => {
  assert.equal(decodeSession(guest).state, 'guest')
  for (const state of [
    'two_factor_challenge',
    'verification_required',
    'password_change_required',
    'mfa_enrollment_required',
    'passkey_challenge_required',
    'mfa_recovery_required',
    'access_required',
    'authenticated',
  ] as const) {
    const payload = {
      state,
      user: state === 'two_factor_challenge' ? null : user,
      capabilities: state === 'authenticated' ? ['admin.console.enter'] : [],
      mfa_required: true,
      ...(state === 'password_change_required'
        ? { password_change_reason: 'first_login' }
        : {}),
    }
    assert.equal(decodeSession(payload).state, state)
    assert.ok(sessionRoutes[state].startsWith('/'))
  }
  for (const invalid of [
    { ...guest, user },
    { ...guest, capabilities: ['admin.console.enter'] },
    { ...guest, state: 'authenticated', user },
    {
      ...guest,
      state: 'authenticated',
      user: { ...user, email_verified: false },
      capabilities: ['admin.console.enter'],
    },
    {
      ...guest,
      state: 'authenticated',
      user: { ...user, id: '1' },
      capabilities: ['admin.console.enter'],
    },
    { ...guest, state: 'unknown' },
    { ...guest, state: 'access_required', user: null },
  ])
    assert.throws(() => decodeSession(invalid))
  assert.throws(() => decodeAccess({ capabilities: [] }))
  assert.deepEqual(decodeAccess({ capabilities: ['admin.console.enter'] }), {
    capabilities: ['admin.console.enter'],
  })
})

test('CSRF cookie reads only the exact, correctly URL-decoded token', () => {
  assert.equal(
    readXsrfToken('other=1; XSRF-TOKEN=abc%3D%2B; session=x'),
    'abc=+',
  )
  assert.equal(readXsrfToken('NOT-XSRF-TOKEN=abc'), undefined)
  assert.equal(readXsrfToken('XSRF-TOKEN=%'), undefined)
  assert.equal(readXsrfToken('XSRF-TOKEN='), undefined)
})

test('QR remains an encoded image URL, not injected document markup', () => {
  assert.match(
    safeQrSource('<svg></svg>'),
    /^data:image\/svg\+xml;charset=utf-8,%3Csvg/,
  )
  assert.throws(() => safeQrSource('<html>not a QR</html>'))
})

test('identity transitions preserve only exact public health, application presentation and authoritative session keys', () => {
  assert.equal(isPrivateQueryKey(['health']), false)
  assert.equal(isPrivateQueryKey(['auth', 'session']), false)
  assert.equal(isPrivateQueryKey(['application', 'presentation']), false)
  for (const key of [
    ['devices', 'session'],
    ['auth', 'session', 'private'],
    ['health', 'private'],
    ['application', 'presentation', 'private'],
    ['settings', 'application'],
    ['users'],
    ['auth', 'access'],
  ])
    assert.equal(isPrivateQueryKey(key), true)
})

test('public recovery routes are guest-only and do not widen restricted states', () => {
  for (const path of ['/register', '/forgot-password', '/reset-password']) {
    assert.equal(permitsSessionPath('guest', path), true)
    for (const state of Object.keys(
      sessionRoutes,
    ) as (keyof typeof sessionRoutes)[]) {
      if (state !== 'guest')
        assert.equal(permitsSessionPath(state, path), false)
    }
  }
  assert.equal(permitsSessionPath('guest', '/dashboard'), false)
})
test('reset query accepts only bounded scalar strings and excludes unrelated or duplicate data', () => {
  assert.deepEqual(
    validateResetSearch({
      email: 'sample@example.test',
      token: 'synthetic-grant',
      redirect: 'https://example.test',
    }),
    { email: 'sample@example.test', token: 'synthetic-grant' },
  )
  assert.deepEqual(
    validateResetSearch({ email: ['x', 'y'], token: 'x'.repeat(513) }),
    { email: undefined, token: undefined },
  )
})

test('account routes require app or team admission and cannot widen restricted access', () => {
  for (const path of [
    '/account/profile',
    '/account/preferences',
    '/account/security',
    '/account/profile/edit',
    '/account/security/totp',
    '/account/security/passkeys/add',
  ]) {
    assert.equal(permitsSessionPath('authenticated', path), true)
    for (const state of Object.keys(
      sessionRoutes,
    ) as (keyof typeof sessionRoutes)[])
      if (state === 'team_workspace')
        assert.equal(permitsSessionPath(state, path), true)
      else if (state !== 'authenticated')
        assert.equal(permitsSessionPath(state, path), false)
  }
})
test('password length is measured in unicode characters and UTF8 bytes', () => {
  assert.equal(validNewPassword('a'.repeat(7)), false)
  assert.equal(validNewPassword('a'.repeat(8)), true)
  assert.equal(validNewPassword('a'.repeat(73)), false)
  assert.equal(validNewPassword('😀'.repeat(18)), true)
  assert.equal(validNewPassword('😀'.repeat(19)), false)
})

test('auth guard owns only its exact routes; lazy public or unknown sibling routes cannot trigger auth fallback', () => {
  for (const path of [
    '/health',
    '/health/',
    '/preview',
    '/preview/components',
    '/not-found-example',
  ])
    assert.equal(ownsAuthFlowPath(path), false)
  for (const path of [
    '/',
    '/dashboard',
    '/dashboard/',
    '/login',
    '/account/profile/edit',
    '/account/security/totp',
    '/passkey-challenge',
  ])
    assert.equal(ownsAuthFlowPath(path), true)
  assert.equal(permitsSessionPath('authenticated', '/dashboard/'), true)
})

test('username syntax accepts normalized aliases; invalid lengths, whitespace and @ are rejected', () => {
  for (const name of ['sam', 'Sample.Name', 'user_1', 'user-1'])
    assert.equal(validUsername(name), true)
  for (const name of [
    'ab',
    'name@example.test',
    ' name',
    '_name',
    'a'.repeat(33),
  ])
    assert.equal(validUsername(name), false)
})

test('help and guide respect actual authentication phase and only allow known topic keys', () => {
  for (const state of Object.keys(
    sessionRoutes,
  ) as (keyof typeof sessionRoutes)[]) {
    assert.equal(
      permitsSessionPath(state, '/help'),
      state !== 'authenticated' && state !== 'team_workspace',
    )
    assert.equal(
      permitsSessionPath(state, '/guide'),
      state === 'authenticated' || state === 'team_workspace',
    )
    assert.equal(
      permitsSessionPath(state, '/account/profile'),
      state === 'authenticated' || state === 'team_workspace',
    )
  }
  assert.equal(ownsAuthFlowPath('/help'), true)
  assert.equal(ownsAuthFlowPath('/guide'), true)
  assert.deepEqual(
    validateHelpSearch({ topic: 'email', returnTo: 'https://example.com' }),
    { topic: 'email' },
  )
  assert.deepEqual(validateHelpSearch({ topic: 'https://example.com' }), {
    topic: undefined,
  })
  assert.deepEqual(validateHelpSearch({ topic: ['email', 'access'] }), {
    topic: undefined,
  })
})

test('required password state only accepts an authoritative verified reason and restricted route', () => {
  const payload = {
    ...guest,
    state: 'password_change_required',
    user,
    password_change_reason: 'expired',
  }
  assert.equal(decodeSession(payload).password_change_reason, 'expired')
  assert.throws(() =>
    decodeSession({ ...payload, password_change_reason: undefined }),
  )
  assert.throws(() =>
    decodeSession({ ...payload, user: { ...user, email_verified: false } }),
  )
  assert.throws(() =>
    decodeSession({ ...guest, password_change_reason: 'expired' }),
  )
  assert.equal(
    permitsSessionPath('password_change_required', '/required-password'),
    true,
  )
  assert.equal(permitsSessionPath('password_change_required', '/help'), true)
  assert.equal(
    permitsSessionPath('password_change_required', '/dashboard'),
    false,
  )
  assert.equal(
    permitsSessionPath('password_change_required', '/mfa-enrollment'),
    false,
  )
})
