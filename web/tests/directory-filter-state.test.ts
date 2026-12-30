import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  validateTeamDirectorySearch,
  validateModuleDirectorySearch,
  validateTeamMemberSearch,
  encodeTeamDirectoryContext,
  decodeTeamDirectoryContext,
} from '../src/features/access-management/directory-filter-state.ts'
import { validateTeamTabSearch } from '../src/features/teams/team-tab-state.ts'
test('directory filters round-trip exact valid choices and reject invalid route values', () => {
  const team = validateTeamDirectorySearch({
    search: 'Quality',
    status: 'archived',
    sort: 'members',
    direction: 'desc',
    page: '3',
  })
  assert.deepEqual(team, {
    search: 'Quality',
    status: 'archived',
    sort: 'members',
    direction: 'desc',
    page: 3,
  })
  assert.deepEqual(
    decodeTeamDirectoryContext(encodeTeamDirectoryContext(team)),
    team,
  )
  assert.deepEqual(
    validateTeamDirectorySearch({
      search: ['not text'],
      status: 'unknown',
      sort: 'unknown',
      direction: 'wrong',
      page: 10001,
    }),
    {
      search: undefined,
      status: undefined,
      sort: undefined,
      direction: undefined,
      page: undefined,
    },
  )
  assert.deepEqual(
    validateModuleDirectorySearch({
      search: 'Roles',
      availability: 'available',
      scope: 'global',
      sort: 'name-desc',
    }),
    {
      search: 'Roles',
      availability: 'available',
      scope: 'global',
      sort: 'name-desc',
    },
  )
})
test('team member and analytics filters remain distinct through tab switches', () => {
  const memberRole = '019b1234-5678-7abc-8abc-123456789abc'
  const state = validateTeamTabSearch({
    tab: 'members',
    member: memberRole,
    memberRole,
    memberSearch: 'Team Test',
    memberStatus: 'active',
    memberPage: 2,
    analyticsFrom: '2026-12-01',
    analyticsTo: '2026-12-10',
    analyticsModule: 'roles',
    teamsStatus: 'archived',
  })
  const next = validateTeamTabSearch({ ...state, tab: 'analytics' })
  assert.equal(next.member, undefined)
  assert.equal(next.memberRole, memberRole)
  assert.equal(next.memberSearch, 'Team Test')
  assert.equal(next.memberStatus, 'active')
  assert.equal(next.memberPage, 2)
  assert.equal(next.analyticsModule, 'roles')
  assert.equal(next.teamsStatus, 'archived')
  assert.equal(
    validateTeamMemberSearch({ memberRole: 'invalid' }).memberRole,
    undefined,
  )
})
