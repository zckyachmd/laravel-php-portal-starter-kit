import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPresenceHeartbeat } from '../src/features/realtime/presence-heartbeat.ts'
import {
  decodePresence,
  decodePresenceEvent,
  presenceQueryMatches,
  PRESENCE_CHANGE_MS,
  PRESENCE_REFRESH_MS,
} from '../src/features/realtime/presence-state.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

test('presence accepts only explicit server states and opaque event revision', () => {
  for (const state of ['online', 'idle', 'offline', 'unknown'])
    assert.equal(decodePresence(state), state)
  assert.throws(() => decodePresence('recently active'))
  assert.throws(() => decodePresence(undefined))
  assert.equal(decodePresenceEvent({ topic: 'presence', version: 1 }), 1)
  assert.equal(
    decodePresenceEvent({ topic: 'presence', version: 1, team: 'x' }),
    null,
  )
  assert.equal(decodePresenceEvent({ topic: 'presence', version: 0 }), null)
  assert.equal(decodePresenceEvent({ topic: 'mfa-policy', version: 1 }), null)
})

test('viewer refresh targets exact account and existing list/detail key only', () => {
  const caps = ['users.view', 'teams.view']
  for (const key of [
    ['user-admin', 'me', 'directory', {}],
    ['user-admin', 'me', 'detail', 'target'],
    ['team-admin', 'me', 'team', 'members', {}],
    ['team-workspace', 'me', 'team', 'member-inspector', 'member'],
  ])
    assert.equal(presenceQueryMatches(key, 'me', caps), true)
  for (const key of [
    ['user-admin', 'other', 'directory', {}],
    ['user-admin', 'me', 'role-filter'],
    ['team-admin', 'me', 'team', 'roles'],
    ['workspace', 'me'],
    ['team-workspace', 'other', 'team', 'members'],
  ])
    assert.equal(presenceQueryMatches(key, 'me', caps), false)
  assert.equal(
    presenceQueryMatches(['user-admin', 'me', 'directory', {}], 'me', []),
    false,
  )
  assert.equal(
    presenceQueryMatches(['team-admin', 'me', 'team', 'members', {}], 'me', []),
    false,
  )
  assert.equal(
    presenceQueryMatches(
      ['team-workspace', 'me', 'team', 'members', {}],
      'me',
      [],
    ),
    true,
  )
})

test('heartbeat coalesces transitions, preserves idle pulse, aborts on stop without replay', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 0 })
  let focused = true,
    eligible = true
  const sent: boolean[] = []
  const signals: AbortSignal[] = []
  let resolve!: (available: boolean) => void
  const hb = createPresenceHeartbeat({
    focused: () => focused,
    eligible: () => eligible,
    send: (f, s) => {
      sent.push(f)
      signals.push(s)
      return new Promise((r) => {
        resolve = r
      })
    },
    onError: () => assert.fail(),
  })
  hb.start()
  assert.deepEqual(sent, [true])
  focused = false
  hb.changed()
  focused = true
  hb.changed()
  focused = false
  hb.changed()
  t.mock.timers.tick(PRESENCE_CHANGE_MS)
  assert.deepEqual(sent, [true])
  resolve(true)
  await flush()
  assert.deepEqual(sent, [true, false])
  resolve(true)
  await flush()
  t.mock.timers.tick(PRESENCE_REFRESH_MS)
  assert.deepEqual(sent, [true, false, false])
  resolve(true)
  await flush()
  eligible = false
  focused = true
  hb.changed()
  t.mock.timers.tick(PRESENCE_CHANGE_MS + PRESENCE_REFRESH_MS)
  assert.equal(sent.length, 3)
  eligible = true
  t.mock.timers.tick(PRESENCE_REFRESH_MS)
  assert.deepEqual(sent, [true, false, false, true])
  hb.stop()
  assert.equal(signals.at(-1)?.aborted, true)
  resolve(true)
  await flush()
  t.mock.timers.tick(PRESENCE_REFRESH_MS * 2)
  assert.equal(sent.length, 4)
})

test('disabled capability stops sends and rate limit respects Retry-After', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 0 })
  let focus = true,
    count = 0
  const hb = createPresenceHeartbeat({
    focused: () => focus,
    eligible: () => true,
    send: async () => {
      count++
      if (count === 1) throw new ApiHttpError(429, [], 75)
      return false
    },
    onError: () => {},
  })
  hb.start()
  await flush()
  focus = false
  hb.changed()
  t.mock.timers.tick(PRESENCE_CHANGE_MS)
  assert.equal(count, 1)
  t.mock.timers.tick(60_000)
  assert.equal(count, 1)
  t.mock.timers.tick(30_000)
  await flush()
  assert.equal(count, 2)
  focus = true
  hb.changed()
  t.mock.timers.tick(PRESENCE_CHANGE_MS + 60_000)
  assert.equal(count, 2)
  hb.stop()
})
