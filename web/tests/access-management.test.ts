import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accessPath,
  accessSegment,
  page,
} from '../src/features/access-management/api/access-client.ts'
import { makeRequestDecision } from '../src/features/access-management/api/admission-client.ts'
import {
  decodeTeamDetail,
  decodeTeamMutation,
} from '../src/features/teams/api/teams-client.ts'
import {
  decodeUserSummary,
  decodeUsers,
} from '../src/features/users/api/users-client.ts'
test('review rejection never carries stale role id or role revision', () => {
  assert.deepEqual(
    makeRequestDecision(
      3,
      'reject',
      { id: '22', name: 'Role', version: 2 },
      '  Not eligible ',
    ),
    { version: 3, decision: 'reject', reason: 'Not eligible' },
  )
  assert.throws(() => makeRequestDecision(3, 'reject', null, ' '))
  assert.throws(() => makeRequestDecision(3, 'approve', null, ''))
  assert.deepEqual(
    makeRequestDecision(
      3,
      'approve',
      { id: '22', name: 'Role', version: 2 },
      '',
    ),
    { version: 3, decision: 'approve', role_id: '22', role_version: 2 },
  )
})
test('access query preserves literal search delimiters and does not accept malformed path segment', () => {
  assert.equal(
    accessPath('/api/v1/users', { q: 'A & B', page: 1 }),
    '/api/v1/users?q=A+%26+B&page=1',
  )
  assert.equal(accessSegment('123'), '123')
  assert.throws(() => accessSegment('invalid/name'))
  assert.throws(() =>
    page({ items: [1, 2], page: 1, per_page: 1, total: 2 }, (x) => x),
  )
})
const team = {
  id: 'team',
  name: 'Example',
  description: null,
  active: true,
  version: 1,
  members: 2,
  effective_admins: 1,
  created_at: null,
  updated_at: null,
}
test('mutations may return minimal authoritative receipt after scope removal', () => {
  assert.deepEqual(decodeTeamMutation({ id: 'team', version: 2 }), {
    id: 'team',
    version: 2,
  })
  assert.throws(() =>
    decodeTeamDetail({ ...team, capabilities: { view: true } }),
  )
  assert.throws(() =>
    decodeTeamMutation({ id: 'team', version: 2, other: 'unexpected' }),
  )
})
const user = {
  id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  name: 'Example',
  username: 'example',
  email: 'example@example.test',
  email_verified: true,
  status: 'active',
  last_sign_in_at: null,
  presence: 'unknown',
  access_revision: 1,
  app_roles: [],
  team_count: null,
  can_manage: false,
  can_assign: false,
  can_reset_totp: false,
  can_remove_passkeys: false,
}
test('unknown presence stays unknown and invalid user stats do not display', () => {
  assert.equal(decodeUserSummary(user).presence, 'unknown')
  assert.equal(decodeUserSummary(user).created_at, null)
  assert.equal(decodeUserSummary(user).presence_last_seen_at, null)
  const result = decodeUsers({
    data: [user],
    meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
    stats: { total: 1, active: 1, inactive: 0 },
    can_manage: false,
    can_assign: false,
    can_recover_security: false,
    teams_enabled: false,
    role_filters: [{ id: '3', name: 'Viewer' }],
    role_filters_truncated: false,
  })
  assert.equal(result.teams_enabled, false)
  assert.deepEqual(result.role_filters, [{ id: '3', name: 'Viewer' }])

  for (const presence of ['online', 'idle', 'offline', 'unknown'])
    assert.equal(decodeUserSummary({ ...user, presence }).presence, presence)
  assert.throws(() => decodeUserSummary({ ...user, presence: 'guessed' }))
  assert.throws(() =>
    decodeUsers({
      data: [user],
      meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
      stats: { total: 1, active: 1, inactive: 1 },
      can_manage: false,
      can_assign: false,
    }),
  )
})

test('directory export snapshots applied filters and visible columns, never pagination or unavailable team count', async () => {
  const { directoryExportInput } =
    await import('../src/features/users/api/user-directory-export.ts')
  const result = directoryExportInput(
    {
      q: ' QA ',
      status: 'active',
      role_id: '3',
      sort: 'created_at',
      direction: 'desc',
      page: 5,
      per_page: 20,
    },
    ['roles', 'status'],
    false,
  )
  assert.deepEqual(result, {
    filters: {
      q: 'QA',
      status: 'active',
      role_id: '3',
      sort: 'created_at',
      direction: 'desc',
    },
    columns: ['name', 'email', 'email_verified', 'created_at'],
  })
})

test('user directory decodes real registration and offline presence timestamps independently', () => {
  const created = '2026-01-10T02:00:00Z'
  const seen = '2026-12-28T07:00:00Z'
  const item = decodeUserSummary({
    ...user,
    created_at: created,
    last_sign_in_at: null,
    presence: 'offline',
    presence_last_seen_at: seen,
  })
  assert.equal(item.created_at, created)
  assert.equal(item.presence_last_seen_at, seen)
  assert.equal(item.last_sign_in_at, null)
  assert.throws(() =>
    decodeUserSummary({
      ...user,
      presence: 'offline',
      presence_last_seen_at: 'guessed',
    }),
  )
  assert.throws(() =>
    decodeUserSummary({
      ...user,
      presence: 'online',
      presence_last_seen_at: seen,
    }),
  )
})
