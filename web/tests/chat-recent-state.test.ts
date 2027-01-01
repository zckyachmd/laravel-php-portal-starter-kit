import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { visibleReadMessage } from '../src/features/chat/chat-visible-read.ts'
import { decodeChatRecent } from '../src/features/chat/api/chat-client.ts'
const raw = {
  last_message_at: '2026-12-31T00:00:00Z',
  unread_count: 100,
  read_sequence: 42,
}
test('recent metadata accepts only current admitted safe capped shape', () => {
  assert.deepEqual(decodeChatRecent(raw, true), {
    lastMessageAt: raw.last_message_at,
    unreadCount: 100,
    readSequence: 42,
  })
  assert.equal(decodeChatRecent(undefined, false), undefined)
  assert.throws(() => decodeChatRecent(raw, false))
  for (const value of [
    { ...raw, unread_count: 101 },
    { ...raw, unread_count: 0.5 },
    { ...raw, read_sequence: -1 },
    { ...raw, last_message_at: 'invalid' },
  ])
    assert.throws(() => decodeChatRecent(value, true))
})
test('read marker derives only from visible active persisted incoming message, never optimistic or background', () => {
  const component = readFileSync(
    new URL(
      '../src/features/chat/components/chat-message-list.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const runtime = readFileSync(
    new URL(
      '../src/features/chat/components/chat-direct-runtime.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    component,
    /document.visibilityState !== 'visible'\s*\|\|\s*!document.hasFocus\(\)/,
  )
  assert.match(component, /message.state === 'sent'\s*&&\s*!message.own/)
  assert.match(component, /getBoundingClientRect/)
  assert.match(runtime, /currentHistory.messages.some\(/)
  assert.match(runtime, /row.state === 'active'\s*&&\s*!row.own/)
  assert.match(runtime, /message.sequence <= thread.recent.readSequence/)
})

test('read visibility geometry blocks inactive, minimized and offscreen rows; selects highest genuinely visible persisted incoming', () => {
  const rows = [
    { id: 'first', sequence: 4, top: 0, bottom: 40, height: 40 },
    { id: 'second', sequence: 5, top: 50, bottom: 90, height: 40 },
    { id: 'edge', sequence: 6, top: 95, bottom: 150, height: 55 },
  ]
  const viewport = { top: 0, bottom: 100 }
  assert.deepEqual(visibleReadMessage(true, viewport, rows), {
    id: 'second',
    sequence: 5,
  })
  assert.equal(visibleReadMessage(false, viewport, rows), undefined)
  assert.equal(
    visibleReadMessage(true, { top: 10, bottom: 10 }, rows),
    undefined,
  )
  assert.equal(
    visibleReadMessage(true, { top: 200, bottom: 400 }, rows),
    undefined,
  )
})
