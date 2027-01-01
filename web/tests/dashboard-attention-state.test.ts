import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dashboardAttentionState } from '../src/features/dashboard/attention-state.ts'

const base = {
  invitationsAuthorized: true,
  requestsAuthorized: false,
  invitationCount: 0,
  requestQueueAvailable: false,
  loading: false,
}

test('attention never equates unknown counts or queue permission with a clear state', () => {
  assert.equal(dashboardAttentionState(base), 'clear')
  assert.equal(
    dashboardAttentionState({ ...base, invitationCount: 3 }),
    'actionable',
  )
  assert.equal(
    dashboardAttentionState({ ...base, invitationCount: null }),
    'unavailable',
  )
  assert.equal(
    dashboardAttentionState({ ...base, invitationCount: undefined }),
    'unavailable',
  )
  assert.equal(
    dashboardAttentionState({
      ...base,
      requestsAuthorized: true,
      requestQueueAvailable: true,
    }),
    'queue',
  )
  assert.equal(
    dashboardAttentionState({
      ...base,
      requestsAuthorized: true,
      requestQueueAvailable: undefined,
    }),
    'unavailable',
  )
  assert.equal(dashboardAttentionState({ ...base, loading: true }), 'loading')
  assert.equal(
    dashboardAttentionState({
      ...base,
      invitationsAuthorized: false,
      invitationCount: 3,
    }),
    'hidden',
  )
  assert.equal(
    dashboardAttentionState({
      ...base,
      invitationsAuthorized: false,
      requestsAuthorized: true,
      requestQueueAvailable: false,
    }),
    'hidden',
  )
  assert.equal(
    dashboardAttentionState({
      ...base,
      invitationsAuthorized: false,
      requestsAuthorized: true,
      requestQueueAvailable: true,
    }),
    'queue',
  )
})
