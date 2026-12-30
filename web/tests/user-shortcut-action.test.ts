import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canRunUserShortcut,
  type UserShortcutAction,
} from '../src/features/users/user-action-availability.ts'
import type { UserDetail } from '../src/features/users/api/users-client.ts'

function fixture(
  status: 'active' | 'inactive' = 'active',
  mayManage = true,
  mayAssign = true,
  teamCount: number | null = 0,
): UserDetail {
  return {
    user: { id: '42', status, email_verified: true, team_count: teamCount },
    can_manage: mayManage,
    can_assign: mayAssign,
  } as UserDetail
}
test('direct action authority is rechecked against exact current detail and status', () => {
  const view = ['users.view'],
    manage = [...view, 'users.manage'],
    assign = [...view, 'users.assign']
  for (const action of [
    'roles',
    'activate',
    'deactivate',
    'revoke',
  ] as UserShortcutAction[]) {
    assert.equal(canRunUserShortcut(action, fixture(), '1', []), false)
  }
  assert.equal(canRunUserShortcut('roles', fixture(), '1', assign), true)
  assert.equal(
    canRunUserShortcut('roles', fixture('active', true, false), '1', assign),
    false,
  )
  assert.equal(canRunUserShortcut('deactivate', fixture(), '1', manage), true)
  assert.equal(canRunUserShortcut('activate', fixture(), '1', manage), false)
  assert.equal(
    canRunUserShortcut('activate', fixture('inactive'), '1', manage),
    true,
  )
  assert.equal(
    canRunUserShortcut('deactivate', fixture('inactive'), '1', manage),
    false,
  )
  assert.equal(
    canRunUserShortcut('revoke', fixture('active', false), '1', manage),
    false,
  )
  assert.equal(canRunUserShortcut('revoke', fixture(), '1', manage), true)
})
test('team-only assignment shortcut retains exact existing global eligibility', () => {
  const caps = [
    'users.view',
    'teams.view',
    'teams.members.manage',
    'admin.console.enter',
  ]
  assert.equal(
    canRunUserShortcut('roles', fixture('active', false, false), '1', caps),
    true,
  )
  assert.equal(
    canRunUserShortcut('roles', fixture('inactive', false, false), '1', caps),
    false,
  )
  assert.equal(
    canRunUserShortcut(
      'roles',
      fixture('active', false, false, null),
      '1',
      caps,
    ),
    false,
  )
  assert.equal(
    canRunUserShortcut('roles', fixture('active', false, false), '42', caps),
    false,
  )
  assert.equal(
    canRunUserShortcut('roles', fixture('active', false, false), '1', [
      'users.view',
      'teams.members.manage',
    ]),
    false,
  )
})

test('security recovery uses separately granted current target eligibility', () => {
  const detail = fixture()
  detail.user.can_reset_totp = true
  detail.user.can_remove_passkeys = false
  const caps = ['users.view', 'users.security.recover']
  assert.equal(canRunUserShortcut('reset-totp', detail, '1', caps), true)
  assert.equal(canRunUserShortcut('remove-passkeys', detail, '1', caps), false)
  assert.equal(canRunUserShortcut('reset-totp', detail, '42', caps), false)
  assert.equal(
    canRunUserShortcut('reset-totp', detail, '1', [
      'users.view',
      'users.manage',
    ]),
    false,
  )
})
