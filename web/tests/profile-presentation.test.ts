import test from 'node:test'
import assert from 'node:assert/strict'
import { QueryClient } from '@tanstack/react-query'
import {
  accountProfileKey,
  commitOwnProfilePresentation,
} from '../src/features/account/api/profile-presentation.ts'
import {
  decodeSession,
  sessionKey,
} from '../src/features/auth/api/session-state.ts'
import { decodeProfile } from '../src/features/account/api/account-client.ts'

const identity = {
  id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  name: 'Before',
  username: 'before',
  email: 'profile@example.test',
  email_verified: true,
  access_revision: 12,
  avatar_revision: null,
}
const session = decodeSession({
  state: 'authenticated',
  user: identity,
  capabilities: ['admin.console.enter', 'roles.view'],
  mfa_required: false,
})
const profile = decodeProfile({
  id: identity.id,
  name: 'After',
  username: 'after',
  email: identity.email,
  email_verified: true,
  pending_email: 'pending@example.test',
  pending_email_expires_at: '2027-01-01T00:00:00Z',
  profile_updated_at: null,
  cover: {
    template: 'slate-contour',
    custom: false,
    revision: null,
    upload_available: true,
  },
  avatar: {
    custom: true,
    revision: '12345678-1234-1234-1234-123456789abc',
    upload_available: true,
  },
  username_policy: {
    allow_username_edit: true,
    username_pattern: 'standard',
    username_min_length: 3,
    username_max_length: 32,
    username_allowed_separators: ['dot', 'underscore', 'hyphen'],
  },
})

test('own-profile receipt updates only presentation and exact profile cache without renewing session freshness or purging other reads', async () => {
  const client = new QueryClient()
  try {
    client.setQueryData(sessionKey, session, { updatedAt: 9 })
    client.setQueryData(['users', identity.id], { retained: true })
    client.setQueryData(['account', identity.id, 'security'], {
      retained: true,
    })
    assert.equal(
      await commitOwnProfilePresentation(client, session, profile),
      true,
    )
    assert.deepEqual(client.getQueryData(sessionKey), {
      ...session,
      user: {
        ...identity,
        name: profile.name,
        username: profile.username,
        avatar_revision: profile.avatar.revision,
      },
    })
    assert.equal(client.getQueryState(sessionKey)?.dataUpdatedAt, 9)
    assert.deepEqual(
      client.getQueryData(accountProfileKey(identity.id)),
      profile,
    )
    assert.deepEqual(client.getQueryData(['users', identity.id]), {
      retained: true,
    })
    assert.deepEqual(
      client.getQueryData(['account', identity.id, 'security']),
      { retained: true },
    )
  } finally {
    client.clear()
  }
})

test('own-profile receipt cannot publish after a changed account, capability, revision, or verified identity', async () => {
  for (const next of [
    {
      ...session,
      user: { ...identity, id: '01957d3c-d955-7a2d-9a2e-9d782e123457' },
    },
    { ...session, user: { ...identity, access_revision: 13 } },
    { ...session, capabilities: ['admin.console.enter'] },
    { ...session, user: { ...identity, email: 'verified-other@example.test' } },
    { ...session, user: { ...identity, email_verified: false } },
    { ...session, state: 'guest', user: null, capabilities: [] },
    { ...session, mfa_required: true },
  ]) {
    const client = new QueryClient()
    try {
      client.setQueryData(sessionKey, next)
      assert.equal(
        await commitOwnProfilePresentation(client, session, profile),
        false,
      )
      assert.deepEqual(client.getQueryData(sessionKey), next)
      assert.equal(
        client.getQueryData(accountProfileKey(identity.id)),
        undefined,
      )
    } finally {
      client.clear()
    }
  }
})

test('in-flight authoritative check is not cancelled or overwritten by own-profile receipt', async () => {
  const client = new QueryClient()
  try {
    client.setQueryData(sessionKey, session)
    let finish: (value: typeof session) => void = () => {}
    const fresh = client.fetchQuery({
      queryKey: sessionKey,
      queryFn: () =>
        new Promise<typeof session>((resolve) => {
          finish = resolve
        }),
    })
    assert.equal(
      await commitOwnProfilePresentation(client, session, profile),
      false,
    )
    assert.equal(client.getQueryState(sessionKey)?.fetchStatus, 'fetching')
    assert.equal(client.getQueryData(accountProfileKey(identity.id)), undefined)
    finish(session)
    await fresh
  } finally {
    client.clear()
  }
})

test('an invalidated authoritative session cannot be marked fresh by a profile receipt', async () => {
  const client = new QueryClient()
  try {
    client.setQueryData(sessionKey, session)
    await client.invalidateQueries({
      queryKey: sessionKey,
      refetchType: 'none',
    })
    assert.equal(
      await commitOwnProfilePresentation(client, session, profile),
      false,
    )
    assert.equal(client.getQueryState(sessionKey)?.isInvalidated, true)
    assert.equal(client.getQueryData(accountProfileKey(identity.id)), undefined)
  } finally {
    client.clear()
  }
})
