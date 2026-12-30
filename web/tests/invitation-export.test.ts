import assert from 'node:assert/strict'
import { test } from 'node:test'
import { invitationExportInput } from '../src/features/access-management/api/invitation-export.ts'
import { validateUsersSearch } from '../src/features/access-management/route-state.ts'

test('exports the selected scope, exact filters and visible columns, never pagination or secrets', () => {
  const team = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  assert.deepEqual(
    invitationExportInput(
      team,
      {
        search: ' alpha ',
        state: 'pending',
        sort: 'recipient',
        direction: 'asc',
        page: 3,
      },
      ['delivery', 'expires'],
    ),
    {
      team_id: team,
      filters: {
        search: 'alpha',
        state: 'pending',
        sort: 'recipient',
        direction: 'asc',
      },
      columns: ['recipient_name', 'recipient_email', 'role', 'state'],
    },
  )
})

test('Users invitation URL state validates exact team and optional column names only', () => {
  const team = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  assert.deepEqual(
    validateUsersSearch({
      tab: 'invitations',
      inviteTeam: team,
      inviteColumns: ['state', 'recipient', 'role', 'role', 'token_digest'],
    }),
    {
      tab: 'invitations',
      inviteTeam: team,
      inviteColumns: ['role', 'state'],
    },
  )
  assert.deepEqual(
    validateUsersSearch({
      tab: 'users',
      inviteTeam: team,
      inviteColumns: ['role'],
    }),
    { tab: 'users', inviteTeam: team, inviteColumns: ['role'] },
  )
  assert.deepEqual(
    validateUsersSearch({
      tab: 'invitations',
      inviteTeam: 'unknown',
      inviteColumns: 'password',
    }),
    { tab: 'invitations' },
  )
})

test('Users URL filters persist independently and reject invalid statuses, pages, columns and private drafts', () => {
  assert.deepEqual(
    validateUsersSearch({
      tab: 'invitations',
      inviteQ: 'Alpha',
      inviteStatus: 'pending',
      inviteSort: 'recipient',
      inviteDirection: 'asc',
      invitePage: 2,
      userQ: 'Maya',
      userStatus: 'active',
      userRole: 42,
      userPage: 3,
      userSize: 50,
      userColumns: ['status', 'password', 'status'],
      userSort: 'name',
      userDirection: 'desc',
      invitationCode: 'secret-not-retained',
      recipientEmail: 'private-draft@example.test',
    }),
    {
      tab: 'invitations',
      inviteQ: 'Alpha',
      inviteStatus: 'pending',
      inviteSort: 'recipient',
      inviteDirection: 'asc',
      invitePage: 2,
      userQ: 'Maya',
      userStatus: 'active',
      userRole: '42',
      userPage: 3,
      userSize: 50,
      userColumns: ['status'],
      userSort: 'name',
      userDirection: 'desc',
    },
  )
  assert.deepEqual(
    validateUsersSearch({
      tab: 'invitations',
      inviteStatus: 'unknown',
      invitePage: -1,
      userPage: 100001,
      userSize: 999,
      userStatus: 'unknown',
      userRole: '01',
    }),
    { tab: 'invitations' },
  )
})

test('legacy directory links migrate the replaced date column and sort without losing other filters', () => {
  assert.deepEqual(
    validateUsersSearch({
      userQ: 'QA',
      userSort: 'last_sign_in',
      userDirection: 'desc',
      userColumns: ['roles'],
    }),
    {
      userColumns: ['roles'],
      userQ: 'QA',
      userSort: 'created_at',
      userDirection: 'desc',
    },
  )
  assert.deepEqual(
    validateUsersSearch({
      userColumns: ['last_sign_in'],
      userSort: 'last_sign_in',
    }),
    {
      userColumns: ['created_at'],
    },
  )
})
