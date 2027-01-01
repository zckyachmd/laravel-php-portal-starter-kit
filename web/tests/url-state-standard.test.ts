import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  pageRouteScope,
  routeFilterPage,
  routeFilterText,
} from '../src/lib/page-filter-schema.ts'
import {
  validateRolesSearch,
  validateUsersSearch,
} from '../src/features/access-management/route-state.ts'
import {
  validateModuleDirectorySearch,
  validateTeamDirectorySearch,
} from '../src/features/access-management/directory-filter-state.ts'
import { validateTeamTabSearch } from '../src/features/teams/team-tab-state.ts'
import { validateMailSearch } from '../src/features/mail-delivery/mail-delivery-client.ts'
import {
  validateAnnouncementManagementSearch,
  validateAnnouncementSearch,
} from '../src/features/announcements/announcement-route-state.ts'
import { validateLogsSearch } from '../src/features/operations/logs-route-state.ts'
import {
  validateHelpSearch,
  validatePublicHelpSearch,
  validateResetSearch,
} from '../src/features/auth/api/session-state.ts'
import {
  validateChatSearch,
  validateWorkspaceChatSearch,
} from '../src/features/chat/chat-scope-state.ts'

const team = '019b1234-5678-7abc-8abc-123456789abc'
test('shared filter parsing rejects controls, arrays, objects and oversized input without coercing IDs', () => {
  for (const value of [[], {}, true, 'a\nb', 'a\u007fb', 'a'.repeat(101)])
    assert.equal(routeFilterText(value, 100, { numeric: true }), undefined)
  assert.equal(routeFilterText(123, 100, { numeric: true }), '123')
  assert.equal(routeFilterText(123, 100), undefined)
  assert.equal(routeFilterText('😀😀', 2, { codePoints: true }), '😀😀')
  assert.equal(routeFilterText('abcd', 3, { truncate: true }), 'abc')
  for (const value of [0, 1, '1', true, [], {}, '2.0', '2e1', 10001])
    assert.equal(routeFilterPage(value), undefined)
  assert.equal(routeFilterPage('2'), 2)
  assert.equal(routeFilterPage(10000), 10000)
})

test('directory, Reader, operations and Guide consistently reject nontext/control values', () => {
  const invalid = 'query\u0000invalid'
  assert.equal(validateUsersSearch({ userQ: invalid }).userQ, undefined)
  assert.equal(validateRolesSearch({ search: invalid }).search, undefined)
  assert.equal(
    validateTeamDirectorySearch({ search: invalid }).search,
    undefined,
  )
  assert.equal(
    validateModuleDirectorySearch({ search: invalid }).search,
    undefined,
  )
  assert.equal(
    validateTeamTabSearch({ memberSearch: invalid }).memberSearch,
    undefined,
  )
  assert.equal(
    validateTeamTabSearch({ teamInviteQ: invalid }).teamInviteQ,
    undefined,
  )
  assert.equal(validateMailSearch({ search: invalid }).search, undefined)
  assert.equal(
    validateAnnouncementSearch({ search: invalid }).search,
    undefined,
  )
  assert.equal(
    validateAnnouncementManagementSearch({ search: invalid }).search,
    undefined,
  )
  assert.equal(validateLogsSearch({ search: invalid }).search, undefined)
  assert.equal(validateHelpSearch({ q: invalid }).q, undefined)
  assert.equal(validatePublicHelpSearch({ q: invalid }).q, undefined)
})

test('preserve exact supported legacy query keys and remove irrelevant target at scope boundary', () => {
  const original = validateTeamTabSearch({
    tab: 'members',
    member: team,
    memberPage: '3',
    analyticsFrom: '2026-12-01',
  })
  const next = validateTeamTabSearch({ ...original, tab: 'analytics' })
  assert.equal(next.member, undefined)
  assert.equal(next.memberPage, 3)
  assert.equal(next.analyticsFrom, '2026-12-01')
  assert.notEqual(pageRouteScope(original), pageRouteScope(next))
  assert.notEqual(
    pageRouteScope({ tab: 'team', team }),
    pageRouteScope({ tab: 'team' }),
  )
  assert.equal(
    pageRouteScope({ tab: 'team', team, page: 2 }),
    pageRouteScope({ tab: 'team', team, page: 4 }),
  )
  assert.notEqual(
    pageRouteScope({ tab: 'audit', scope: 'app' }),
    pageRouteScope({ tab: 'audit', scope: team }),
  )
  assert.equal(validateUsersSearch({ userPage: '2' }).userPage, 2)
  assert.equal(validateRolesSearch({ page: 1, status: 'all' }).page, undefined)
  assert.equal(
    validateRolesSearch({ page: 1, status: 'all' }).status,
    undefined,
  )
  const logDefaults = validateLogsSearch({
    page: 1,
    per_page: 20,
    direction: 'desc',
  })
  assert.equal(logDefaults.page, undefined)
  assert.equal(logDefaults.per_page, undefined)
  assert.equal(logDefaults.direction, undefined)
  assert.equal(validateMailSearch({ page: 1, per_page: 20 }).page, undefined)
  assert.equal(
    validateMailSearch({ page: 1, per_page: 20 }).per_page,
    undefined,
  )
  assert.equal(
    validateAnnouncementManagementSearch({ page: [2] }).page,
    undefined,
  )
  assert.deepEqual(
    validateChatSearch({
      team,
      conversation: team,
      kind: 'private_group',
      body: 'not URL state',
    }),
    {
      team,
      conversation: team,
      kind: 'private_group',
    },
  )
  assert.deepEqual(
    validateWorkspaceChatSearch({
      team,
      conversation: team,
      password: 'not URL state',
    }),
    {
      conversation: team,
    },
  )
})

test('existing authentication continuation is not processed as generic filter state', () => {
  const email = 'placeholder@example.test'
  const token = 'synthetic-placeholder'
  assert.deepEqual(
    validateResetSearch({ email, token, search: 'irrelevant' }),
    { email, token },
  )
})
