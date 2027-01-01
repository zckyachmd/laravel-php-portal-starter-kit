import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  validateTeamOfferSearch,
  teamInvitationListPatch,
  teamInvitationListSettings,
  validateRequestPageSearch,
} from '../src/features/access-management/team-offer-filter-state.ts'
import { validateTeamTabSearch } from '../src/features/teams/team-tab-state.ts'
import { validateUsersSearch } from '../src/features/access-management/route-state.ts'
test('Team invitation mode and distinct list filters survive tab and mode navigation', () => {
  const state = validateTeamTabSearch({
    tab: 'invitations',
    inviteMode: 'join',
    teamInviteQ: 'QA',
    teamInviteStatus: 'pending',
    teamInvitePage: 2,
    teamInviteSort: 'recipient',
    teamInviteDirection: 'asc',
    joinQ: 'Operations',
    joinStatus: 'active',
    joinSort: 'expires',
    joinDirection: 'asc',
    joinPage: 3,
    requestPage: 4,
    memberSearch: 'Member',
  })
  const personal = validateTeamTabSearch({ ...state, inviteMode: undefined })
  assert.equal(personal.inviteMode, undefined)
  assert.equal(personal.joinQ, 'Operations')
  assert.equal(personal.teamInviteQ, 'QA')
  assert.equal(personal.requestPage, 4)
  assert.deepEqual(teamInvitationListSettings(personal), {
    inviteQ: 'QA',
    inviteStatus: 'pending',
    inviteSort: 'recipient',
    inviteDirection: 'asc',
    invitePage: 2,
  })
  const patch = teamInvitationListPatch({
    inviteQ: undefined,
    invitePage: undefined,
  })
  assert.deepEqual(patch, { teamInviteQ: undefined, teamInvitePage: undefined })
  const members = validateTeamTabSearch({
    ...personal,
    tab: 'members',
    ...patch,
  })
  assert.equal(members.teamInviteQ, undefined)
  assert.equal(members.teamInviteStatus, 'pending')
  assert.equal(members.joinPage, 3)
  assert.equal(members.memberSearch, 'Member')
})
test('existing access-request pagination is validated independently in both route contexts', () => {
  assert.deepEqual(validateRequestPageSearch({ requestPage: '4' }), {
    requestPage: 4,
  })
  assert.equal(
    validateUsersSearch({ tab: 'requests', requestPage: 5, userQ: 'Test' })
      .requestPage,
    5,
  )
  assert.equal(
    validateTeamTabSearch({ tab: 'requests', requestPage: 3 }).requestPage,
    3,
  )
  assert.deepEqual(validateRequestPageSearch({ requestPage: 10001 }), {})
})
test('invalid filter choices and unrelated transient offer data do not enter route state', () => {
  const filters = validateTeamOfferSearch({
    inviteMode: 'invalid',
    joinStatus: 'pending',
    teamInviteStatus: 'active',
    joinPage: 'x',
    joinQ: ['array'],
    code: 'not-a-filter',
    password: 'not-a-filter',
    recipient: 'not-a-filter',
  })
  assert.equal(filters.inviteMode, undefined)
  assert.equal(filters.joinStatus, undefined)
  assert.equal(filters.teamInviteStatus, undefined)
  assert.equal(filters.joinPage, undefined)
  assert.equal(filters.joinQ, undefined)
  assert.equal(Object.hasOwn(filters, 'code'), false)
  assert.equal(Object.hasOwn(filters, 'password'), false)
  assert.equal(Object.hasOwn(filters, 'recipient'), false)
})
