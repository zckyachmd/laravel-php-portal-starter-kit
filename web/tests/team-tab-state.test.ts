import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  resolveTeamTab,
  validateTeamTabSearch,
} from '../src/features/teams/team-tab-state.ts'
test('team tab search accepts only known tab identifiers and resolves against current scoped capabilities', () => {
  assert.deepEqual(validateTeamTabSearch({ tab: 'activity' }), {
    tab: 'activity',
  })
  assert.deepEqual(validateTeamTabSearch({ tab: ['members'] }), {})
  assert.deepEqual(validateTeamTabSearch({ tab: 'not-allowed' }), {})
  assert.equal(resolveTeamTab('audit', ['members', 'roles']), 'members')
  assert.equal(resolveTeamTab('activity', ['overview', 'activity']), 'activity')
  assert.equal(resolveTeamTab('roles', []), undefined)
})
