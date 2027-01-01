import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeSession } from '../src/features/auth/api/session-state.ts'
import {
  decodeDefaultAccess,
  decodeDefaultTargets,
} from '../src/features/settings/api/registration-default-access-client.ts'

const off = {
  enabled: false,
  version: 1,
  mode: 'app',
  can_manage: true,
  stale: false,
  team_id: null,
  team_name: null,
  roles: [],
  requires_mfa: false,
}

test('decodes only narrow default-access policy and rejects impossible disabled grants', () => {
  assert.deepEqual(decodeDefaultAccess(off), off)
  assert.throws(() =>
    decodeDefaultAccess({
      ...off,
      roles: [{ id: '1', name: 'Unexpected', permissions: [] }],
    }),
  )
  assert.throws(() =>
    decodeDefaultAccess({
      ...off,
      enabled: true,
      roles: [{ id: '1', name: 'Sensitive', permissions: ['users.manage'] }],
    }),
  )
  assert.throws(() =>
    decodeDefaultAccess({
      ...off,
      enabled: true,
      can_manage: false,
      roles: [
        { id: '1', name: 'Private', permissions: ['admin.console.enter'] },
      ],
    }),
  )
})

test('decodes eligible target options without allowing unknown permissions or repeated ids', () => {
  const item = {
    id: '7',
    name: 'Ordinary',
    permissions: ['admin.console.enter'],
    requires_mfa: true,
  }
  const list = { items: [item], truncated: false }
  assert.deepEqual(decodeDefaultTargets(list), list)
  assert.throws(() => decodeDefaultTargets({ ...list, items: [item, item] }))
  assert.throws(() =>
    decodeDefaultTargets({
      ...list,
      items: [{ ...item, permissions: ['audit.export'] }],
    }),
  )
})

test('accepts a pending registration indicator only for a verified restricted identity', () => {
  const identity = {
    id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    name: 'Synthetic new account',
    username: 'new-account',
    email: 'synthetic@example.test',
    email_verified: true,
    access_revision: 1,
    avatar_revision: null,
  }
  const session = {
    state: 'access_required',
    user: identity,
    capabilities: [],
    mfa_required: false,
    default_access_pending: true,
  }
  assert.equal(decodeSession(session).default_access_pending, true)
  assert.throws(() =>
    decodeSession({ ...session, user: { ...identity, email_verified: false } }),
  )
  assert.throws(() => decodeSession({ ...session, state: 'guest', user: null }))
  assert.throws(() =>
    decodeSession({ ...session, default_access_pending: false }),
  )
})
