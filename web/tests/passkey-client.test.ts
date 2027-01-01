import test from 'node:test'
import assert from 'node:assert/strict'
import {
  browserPasskeysAvailable,
  passkeyRoutes,
} from '../src/features/auth/api/passkey-client.ts'
import { decodePasskeys } from '../src/features/account/api/account-client.ts'
import {
  permitsSessionPath,
  decodeSession,
} from '../src/features/auth/api/session-state.ts'

test('official passkey ceremony routes are same-origin fixed v1 and never point to preview', () => {
  assert.deepEqual(passkeyRoutes.login, {
    options: '/api/v1/auth/passkeys/login/options',
    submit: '/api/v1/auth/passkeys/login',
  })
  assert.deepEqual(passkeyRoutes.confirm, {
    options: '/api/v1/auth/passkeys/confirm/options',
    submit: '/api/v1/auth/passkeys/confirm',
  })
  assert.deepEqual(passkeyRoutes.register, {
    options: '/api/v1/auth/user/passkeys/options',
    submit: '/api/v1/auth/user/passkeys',
  })
  assert.equal(browserPasskeysAvailable(), false)
})
test('password-authenticated passkey challenge stays restricted and cannot enter account or dashboard', () => {
  const state = decodeSession({
    state: 'passkey_challenge_required',
    user: {
      id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
      name: 'Sample',
      username: 'sample-user',
      email: 'sample@example.test',
      email_verified: true,
      avatar_revision: null,
      access_revision: 1,
    },
    capabilities: [],
    mfa_required: true,
  })
  assert.equal(permitsSessionPath(state.state, '/passkey-challenge'), true)
  for (const path of ['/dashboard', '/account/security', '/register', '/login'])
    assert.equal(permitsSessionPath(state.state, path), false)
  assert.throws(() =>
    decodeSession({ ...state, capabilities: ['admin.console.enter'] }),
  )
})
test('account passkey list rejects malformed IDs and timestamps and duplicate credentials', () => {
  const key = {
    id: 'opaque-passkey',
    name: 'Test device',
    created_at: '2026-12-23T07:00:00Z',
    last_used_at: null,
  }
  assert.deepEqual(decodePasskeys({ passkeys: [key] }), { passkeys: [key] })
  assert.throws(() => decodePasskeys({ passkeys: [key, key] }))
  assert.throws(() =>
    decodePasskeys({ passkeys: [{ ...key, created_at: 'bad' }] }),
  )
  assert.throws(() =>
    decodePasskeys({ passkeys: [{ ...key, last_used_at: 1 }] }),
  )
})
