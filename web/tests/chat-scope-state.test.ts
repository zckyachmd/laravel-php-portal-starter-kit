import assert from 'node:assert/strict'
import test from 'node:test'
import {
  selectedChatTeam,
  validateChatSearch,
} from '../src/features/chat/chat-scope-state.ts'
import { eligibleChatWorkspaces } from '../src/components/shared/addon-navigation.ts'

const one = { id: '01912345-1234-7777-8888-123456789001', name: 'One' }
const two = { id: '01912345-1234-7777-8888-123456789002', name: 'Two' }

test('single authorized team defaults; multiple wait for explicit selection', () => {
  assert.equal(selectedChatTeam([one], undefined), one)
  assert.equal(selectedChatTeam([one, two], undefined), undefined)
  assert.equal(selectedChatTeam([one, two], two.id), two)
  assert.equal(selectedChatTeam([], undefined), undefined)
})
test('URL scope remains exact and never falls back on revocation or failed workspace read', () => {
  assert.deepEqual(validateChatSearch({ team: two.id }), { team: two.id })
  assert.equal(validateChatSearch({ team: ['invalid'] }).team, undefined)
  assert.equal(
    selectedChatTeam(eligibleChatWorkspaces([one, two], [one.id]), two.id),
    undefined,
  )
  assert.equal(
    selectedChatTeam(eligibleChatWorkspaces(undefined, [two.id]), two.id),
    undefined,
  )
})
