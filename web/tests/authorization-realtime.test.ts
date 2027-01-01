import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accessRevisionPending,
  authBoundaryIdentity,
  canUseBackgroundSessionCheck,
  decodeSession,
  shouldCheckRestrictedAccess,
} from '../src/features/auth/api/session-state.ts'
import { decodeAuthorizationRevision } from '../src/features/realtime/policy-realtime-state.ts'

const payload = {
  state: 'team_workspace',
  user: {
    id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    name: 'Fixture',
    username: 'fixture',
    email: 'fixture@example.test',
    email_verified: true,
    avatar_revision: null,
    access_revision: 1,
  },
  capabilities: [],
  mfa_required: false,
}

test('own authority revision changes identity even with identical global capabilities', () => {
  const a = decodeSession(payload),
    b = decodeSession({
      ...payload,
      user: { ...payload.user, access_revision: 2 },
    })
  assert.notEqual(authBoundaryIdentity(a), authBoundaryIdentity(b))
  assert.equal(
    accessRevisionPending(a, {
      accountId: '01957d3c-d955-7a2d-9a2e-9d782e123456',
      version: 2,
    }),
    true,
  )
  assert.equal(
    accessRevisionPending(b, {
      accountId: '01957d3c-d955-7a2d-9a2e-9d782e123456',
      version: 2,
    }),
    false,
  )
  assert.equal(
    accessRevisionPending(a, {
      accountId: '01957d3c-d955-7a2d-9a2e-9d782e123457',
      version: 2,
    }),
    false,
  )
  assert.equal(
    accessRevisionPending(
      decodeSession({ ...payload, state: 'guest', user: null }),
      { accountId: '01957d3c-d955-7a2d-9a2e-9d782e123456', version: 2 },
    ),
    false,
  )
  for (const access_revision of [
    undefined,
    0,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    '1',
  ])
    assert.throws(() =>
      decodeSession({ ...payload, user: { ...payload.user, access_revision } }),
    )
})

test('authorization wire event is only a safe opaque integer revision', () => {
  assert.equal(
    decodeAuthorizationRevision({ topic: 'authorization', version: 2 }),
    2,
  )
  assert.equal(
    decodeAuthorizationRevision({
      topic: 'authorization',
      version: 2,
      accountId: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    }),
    null,
  )
  assert.equal(
    decodeAuthorizationRevision({ topic: 'authorization', version: 0 }),
    null,
  )
  assert.equal(
    decodeAuthorizationRevision({ topic: 'authorization', version: '2' }),
    null,
  )
  assert.equal(
    decodeAuthorizationRevision({ topic: 'presence', version: 2 }),
    null,
  )
})

test('only security-complete access-required accounts use the focused fallback', () => {
  const restricted = decodeSession({ ...payload, state: 'access_required' })
  assert.equal(canUseBackgroundSessionCheck(restricted), true)
  assert.equal(shouldCheckRestrictedAccess(restricted, true, true, true), true)
  assert.equal(
    shouldCheckRestrictedAccess(restricted, false, true, true),
    false,
  )
  assert.equal(
    shouldCheckRestrictedAccess(restricted, true, false, true),
    false,
  )
  assert.equal(
    shouldCheckRestrictedAccess(restricted, true, true, false),
    false,
  )
  assert.equal(
    shouldCheckRestrictedAccess(decodeSession(payload), true, true, true),
    false,
  )
  assert.equal(
    canUseBackgroundSessionCheck(
      decodeSession({ ...payload, state: 'mfa_enrollment_required' }),
    ),
    false,
  )
  assert.equal(canUseBackgroundSessionCheck(undefined), false)
})
