import {
  normalizedTeamIcon,
  teamIconKeys,
  teamInitials,
} from '../src/components/shared/team-icon-state.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  consoleWorkspaceOptions,
  decodeWorkspaceList,
  eligibleWorkspace,
  isWorkspacePath,
  workspaceKey,
} from '../src/features/team-workspace/workspace-state.ts'
import {
  decodeSession,
  permitsSessionPath,
  ownsAuthFlowPath,
} from '../src/features/auth/api/session-state.ts'

const a = '019a0000-0000-7000-8000-000000000001'
const b = '019a0000-0000-7000-8000-000000000002'
const role = '019a0000-0000-7000-8000-000000000003'
test('only exact eligible workspace identities and distinct active own roles are accepted', () => {
  const teams = decodeWorkspaceList({
    teams: [
      {
        id: a,
        name: 'Support',
        team_admin: false,
        roles: [{ id: role, name: 'Directory Viewer' }],
      },
      { id: b, name: 'Operations', team_admin: true, roles: [] },
    ],
  })
  assert.equal(eligibleWorkspace(teams, a)?.name, 'Support')
  assert.equal(eligibleWorkspace(teams, b)?.team_admin, true)
  assert.equal(eligibleWorkspace(teams, 'unknown'), undefined)
  assert.throws(() =>
    decodeWorkspaceList({
      teams: [{ id: a, name: 'Support', team_admin: false, roles: [] }],
    }),
  )
  assert.throws(() => decodeWorkspaceList({ teams: [teams[0], teams[0]] }))
  assert.throws(() =>
    decodeWorkspaceList({
      teams: [{ ...teams[0], roles: [teams[0].roles[0], teams[0].roles[0]] }],
    }),
  )
  assert.notDeepEqual(workspaceKey('1'), workspaceKey('2'))
})
test('console switcher availability follows a successful marker-gated read, not membership count or stale data', () => {
  const teams = decodeWorkspaceList({
    teams: [{ id: a, name: 'Support', team_admin: true, roles: [] }],
  })
  assert.deepEqual(consoleWorkspaceOptions({ status: 'success', data: [] }), [])
  assert.deepEqual(
    consoleWorkspaceOptions({ status: 'success', data: teams }),
    teams,
  )
  assert.equal(consoleWorkspaceOptions({ status: 'pending' }), undefined)
  assert.equal(
    consoleWorkspaceOptions({ status: 'error', data: teams }),
    undefined,
  )
})
test('Team admission is a verified state with no App Console capabilities and exact route boundary', () => {
  const session = {
    state: 'team_workspace',
    user: {
      id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
      name: 'Synthetic',
      username: 'synthetic',
      email: 's@example.test',
      email_verified: true,
      avatar_revision: null,
      access_revision: 1,
    },
    capabilities: [],
    mfa_required: false,
  }
  assert.equal(decodeSession(session).state, 'team_workspace')
  assert.throws(() =>
    decodeSession({ ...session, capabilities: ['admin.console.enter'] }),
  )
  assert.throws(() =>
    decodeSession({
      ...session,
      user: { ...session.user, email_verified: false },
    }),
  )
  assert.equal(permitsSessionPath('team_workspace', '/workspace'), true)
  for (const path of [
    '/account/profile',
    '/account/profile/edit',
    '/account/preferences',
    '/account/security',
    '/account/security/totp',
    '/account/security/passkeys/add',
  ])
    assert.equal(permitsSessionPath('team_workspace', path), true, path)
  assert.equal(permitsSessionPath('team_workspace', '/workspace/' + a), true)
  for (const path of [
    '/dashboard',
    '/teams',
    '/teams/' + a,
    '/roles',
    '/users',
    '/settings/authentication',
    '/workspace/' + a + '/members',
    '/account/admin',
  ])
    assert.equal(permitsSessionPath('team_workspace', path), false, path)
  for (const gate of [
    'guest',
    'access_required',
    'verification_required',
    'two_factor_challenge',
    'password_change_required',
    'mfa_enrollment_required',
    'mfa_recovery_required',
    'passkey_challenge_required',
  ] as const)
    assert.equal(permitsSessionPath(gate, '/workspace/' + a), false, gate)
  assert.equal(permitsSessionPath('authenticated', '/workspace/' + a), true)
  assert.equal(ownsAuthFlowPath('/workspace/' + a), true)
  assert.equal(isWorkspacePath('/workspace/' + a + '/private'), false)
})

test('team icon uses only a canonical bundled key and optional initials', () => {
  assert.ok(teamIconKeys.includes('lucide:book'))
  for (const invalid of [
    null,
    'book',
    '<svg/>',
    'https://example.test/icon.svg',
    'lucide:missing-icon',
  ]) {
    assert.equal(normalizedTeamIcon(invalid), null)
  }
  assert.equal(teamInitials('Quality Assurance'), 'QA')
  assert.equal(teamInitials('Operations'), 'OP')
  const entry = { id: a, name: 'Support', team_admin: true, roles: [] }
  assert.equal(
    decodeWorkspaceList({ teams: [{ ...entry, icon: 'lucide:book' }] })[0].icon,
    'lucide:book',
  )
  assert.equal(
    decodeWorkspaceList({
      teams: [{ ...entry, icon: 'lucide:missing-icon' }],
    })[0].icon,
    null,
  )
  assert.equal(decodeWorkspaceList({ teams: [entry] })[0].icon, undefined)
})
