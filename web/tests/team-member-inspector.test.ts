import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeMember,
  decodeMemberInspector,
} from '../src/features/teams/api/teams-client.ts'
const team = '019b1234-5678-7abc-8abc-123456789abc'
const membership = '019b1234-5678-7abc-8abc-123456789abd'
const base = {
  id: membership,
  user_id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  name: 'Fixture member',
  username: 'fixture-member',
  active: true,
  team_admin: true,
  effective: true,
  workspace_eligible: true,
  roles: [],
  created_at: null,
  updated_at: null,
  email_verified: true,
  presence: 'unknown',
  presence_last_seen_at: null,
}
test('team member projection requires authoritative verification and presence', () => {
  const list = { ...base, console_access: false, can_reset_email: false }
  assert.equal(decodeMember(list).email_verified, true)
  assert.equal(decodeMember(list).presence, 'unknown')
  assert.throws(() => decodeMember({ ...list, email_verified: undefined }))
  for (const presence of ['online', 'idle', 'offline', 'unknown'])
    assert.equal(decodeMember({ ...list, presence }).presence, presence)
  assert.throws(() => decodeMember({ ...list, presence: 'guessed' }))
})
test('member inspector is bound to exact team and membership UUID and contains no global account fields', () => {
  const value = { ...base, team_id: team }
  assert.deepEqual(decodeMemberInspector(value, team, membership), value)
  assert.throws(() =>
    decodeMemberInspector(
      value,
      '019b1234-5678-7abc-8abc-123456789abe',
      membership,
    ),
  )
  assert.throws(() =>
    decodeMemberInspector(value, team, '019b1234-5678-7abc-8abc-123456789abf'),
  )
  assert.throws(() =>
    decodeMemberInspector(
      { ...value, email: 'private@example.test' },
      team,
      membership,
    ),
  )
  assert.throws(() =>
    decodeMemberInspector({ ...value, console_access: true }, team, membership),
  )
  assert.throws(() =>
    decodeMemberInspector({ ...value, presence: 'guessed' }, team, membership),
  )
  assert.equal(
    decodeMemberInspector({ ...value, username: '' }, team, membership)
      .username,
    '',
  )
})

test('offline heartbeat timestamp is accepted only for an effective team membership', () => {
  const seen = '2026-12-28T07:00:00Z'
  const member = {
    ...base,
    team_id: team,
    presence: 'offline',
    presence_last_seen_at: seen,
  }
  assert.equal(
    decodeMemberInspector(member, team, membership).presence_last_seen_at,
    seen,
  )
  assert.throws(() =>
    decodeMemberInspector({ ...member, effective: false }, team, membership),
  )
  assert.throws(() =>
    decodeMemberInspector({ ...member, presence: 'unknown' }, team, membership),
  )
})
