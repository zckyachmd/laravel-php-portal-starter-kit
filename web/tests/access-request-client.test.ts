import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodeOwnAccessRequest,
  decodeAccessRequestTargets,
} from '../src/features/access/api/access-request-client.ts'

const id = '01a20000-0000-7000-8000-000000000001'
const team = '01a20000-0000-7000-8000-000000000002'
const request = {
  id,
  user_id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  scope: 'app',
  team_id: null,
  team_name: null,
  state: 'pending',
  role_id: null,
  role_name: null,
  request_reason: null,
  version: 1,
  created_at: '2026-12-28T12:00:00+00:00',
}

test('own request decoder accepts canonical scopes and state without inventing access', () => {
  assert.deepEqual(
    decodeOwnAccessRequest(
      { request: null },
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
    ),
    {
      request: null,
    },
  )
  assert.deepEqual(
    decodeOwnAccessRequest({ request }, '01957d3c-d955-7a2d-9a2e-9d782e123456')
      .request,
    request,
  )
  const approved = {
    ...request,
    scope: 'team',
    team_id: team,
    team_name: 'Quality',
    state: 'approved',
    role_id: id,
    role_name: 'Viewer',
    version: 2,
  }
  assert.deepEqual(
    decodeOwnAccessRequest(
      { request: approved },
      '01957d3c-d955-7a2d-9a2e-9d782e123456',
    ).request,
    approved,
  )
  for (const state of ['rejected', 'cancelled', 'superseded']) {
    assert.equal(
      decodeOwnAccessRequest(
        { request: { ...request, state } },
        '01957d3c-d955-7a2d-9a2e-9d782e123456',
      ).request?.state,
      state,
    )
  }
})

test('own request rejects other identities, internal review fields, inconsistent grants and invalid state', () => {
  for (const bad of [
    { ...request, user_id: '01957d3c-d955-7a2d-9a2e-9d782e123457' },
    { ...request, review_reason: 'private' },
    { ...request, user_email: 'private@example.invalid' },
    { ...request, role_id: id },
    { ...request, state: 'approved' },
    { ...request, state: 'unknown' },
    { ...request, version: 0 },
    { ...request, scope: 'team' },
    { ...request, created_at: 'unknown' },
  ])
    assert.throws(() =>
      decodeOwnAccessRequest(
        { request: bad },
        '01957d3c-d955-7a2d-9a2e-9d782e123456',
      ),
    )
})

test('team targets come only from server response; app and empty team lists stay distinct', () => {
  assert.deepEqual(decodeAccessRequestTargets({ scope: 'app', teams: [] }), {
    scope: 'app',
    teams: [],
  })
  assert.deepEqual(
    decodeAccessRequestTargets({
      scope: 'team',
      teams: [{ id: team, name: 'Quality' }],
    }),
    { scope: 'team', teams: [{ id: team, name: 'Quality' }] },
  )
  for (const bad of [
    { scope: 'app', teams: [{ id: team, name: 'Quality' }] },
    {
      scope: 'team',
      teams: [
        { id: team, name: 'Quality' },
        { id: team, name: 'Duplicate' },
      ],
    },
    { scope: 'team', teams: [{ id: 'bad', name: 'Quality' }] },
  ])
    assert.throws(() => decodeAccessRequestTargets(bad))
})
