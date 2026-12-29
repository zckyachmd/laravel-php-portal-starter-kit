import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  initialConnectionFeedback,
  observeConnectionFeedback,
  type ConnectionNotice,
} from '../src/features/health/api/connection-feedback-state.ts'

function notices(input: Parameters<typeof observeConnectionFeedback>[1][]) {
  let state = initialConnectionFeedback
  return input.flatMap((value) => {
    const outcome = observeConnectionFeedback(state, value)
    state = outcome.state
    return outcome.notice ? [outcome.notice] : []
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
    notices([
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
test('a genuine outage yields one interruption and exactly one fresh recovery after authority resumes', () => {
  assert.deepEqual(
    notices([
      ready,
      { ...ready, browserOnline: false, blocked: true },
      { ...ready, browserOnline: false, blocked: true },
      { ...ready, realtime: 'connecting', blocked: true },
      { ...ready, api: 'checking', blocked: true },
      { ...ready, realtime: 'connecting' },
      ready,
      ready,
    ]),
    ['interrupted', 'restored'] satisfies ConnectionNotice[],
  )
})
test('actual realtime degradation and recovery are not described as lost or restored API connection', () => {
  assert.deepEqual(
    notices([
      ready,
      { ...ready, realtime: 'degraded' },
      { ...ready, realtime: 'connecting' },
      ready,
      ready,
    ]),
    ['live-delayed', 'live-restored'],
  )
})
test('first observation unavailable is not a previously working admitted connection', () => {
  assert.deepEqual(
    notices([{ ...ready, browserOnline: false, blocked: true }, ready]),
    [],
  )
})
