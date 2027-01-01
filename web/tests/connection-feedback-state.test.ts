import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  initialConnectionFeedback,
  observeConnectionFeedback,
} from '../src/features/health/api/connection-feedback-state.ts'

function feedback(input: Parameters<typeof observeConnectionFeedback>[1][]) {
  let state = initialConnectionFeedback
  return input.flatMap((value) => {
    const outcome = observeConnectionFeedback(state, value)
    state = outcome.state
    return outcome.notice
      ? [outcome.notice]
      : outcome.dismissNotice
        ? ['dismiss']
        : []
  })
}
const ready = {
  browserOnline: true,
  api: 'available' as const,
  realtime: 'connected' as const,
  blocked: false,
}
test('startup, normal connecting, refresh and same-authority context changes never announce restored', () => {
  assert.deepEqual(
    feedback([
      { ...ready, api: 'checking', realtime: 'checking' },
      { ...ready, realtime: 'connecting' },
      ready,
      { ...ready, realtime: 'checking' },
      { ...ready, realtime: 'connecting' },
      ready,
      { ...ready, realtime: 'not-applicable' },
      ready,
    ]),
    [],
  )
})
test('a genuine outage yields one interruption and silently dismisses it after authority resumes', () => {
  assert.deepEqual(
    feedback([
      ready,
      { ...ready, browserOnline: false, blocked: true },
      { ...ready, browserOnline: false, blocked: true },
      { ...ready, realtime: 'connecting', blocked: true },
      { ...ready, api: 'checking', blocked: true },
      { ...ready, realtime: 'connecting' },
      ready,
      ready,
    ]),
    ['interrupted', 'dismiss'],
  )
})
test('actual realtime degradation warns once and recovery dismisses without a success notice', () => {
  assert.deepEqual(
    feedback([
      ready,
      { ...ready, realtime: 'degraded' },
      { ...ready, realtime: 'connecting' },
      ready,
      ready,
    ]),
    ['live-delayed', 'dismiss'],
  )
})
test('first observation unavailable is not a previously working admitted connection', () => {
  assert.deepEqual(
    feedback([{ ...ready, browserOnline: false, blocked: true }, ready]),
    [],
  )
})

test('repeated realtime reconnects and scope changes never generate restoration notifications', () => {
  assert.deepEqual(
    feedback([
      ready,
      { ...ready, realtime: 'degraded' },
      { ...ready, realtime: 'degraded' },
      { ...ready, realtime: 'connecting' },
      { ...ready, realtime: 'degraded' },
      { ...ready, realtime: 'not-applicable' },
      { ...ready, realtime: 'connecting' },
      ready,
      { ...ready, realtime: 'degraded' },
      ready,
    ]),
    ['live-delayed', 'dismiss', 'live-delayed', 'dismiss'],
  )
})
