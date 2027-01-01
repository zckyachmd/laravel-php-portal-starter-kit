import assert from 'node:assert/strict'
import test from 'node:test'
import {
  continuesChatMessage,
  withChatDayLabels,
} from '../src/features/chat/chat-message-group-state.ts'
import type { ChatMessage } from '../src/features/chat/chat-presentation.ts'
const first: ChatMessage = {
  id: '1',
  state: 'sent',
  author: 'You',
  own: true,
  body: 'Synthetic',
  timeLabel: '11:00',
  createdAt: '2026-12-30T11:00:00Z',
}
const following: ChatMessage = {
  ...first,
  id: '2',
  timeLabel: '11:01',
  createdAt: '2026-12-30T11:01:00Z',
}
test('group only consecutive observed same-author sent messages without day/unread boundaries', () => {
  assert.equal(continuesChatMessage(first, following), true)
  assert.equal(continuesChatMessage(undefined, following), false)
  assert.equal(continuesChatMessage(first, { ...following, own: false }), false)
  assert.equal(
    continuesChatMessage(first, { ...following, author: 'Peer' }),
    false,
  )
  assert.equal(
    continuesChatMessage(first, { ...following, state: 'failed' }),
    false,
  )
  assert.equal(
    continuesChatMessage(first, { ...following, dayLabel: 'Tomorrow' }),
    false,
  )
  assert.equal(continuesChatMessage(first, following, '2'), false)
  assert.equal(
    continuesChatMessage(first, {
      ...following,
      createdAt: '2026-12-30T11:06:00Z',
    }),
    false,
  )
  assert.equal(
    continuesChatMessage(first, {
      ...following,
      createdAt: '2026-12-30T10:59:00Z',
    }),
    false,
  )
})

test('date separators derive from observed calendar timestamps, never invent missing dates', () => {
  const base = {
    id: 'a',
    own: false,
    author: 'Maya',
    timeLabel: '10:00',
    state: 'sent' as const,
    body: 'Hi',
  }
  const values = [
    { ...base, id: 'old', createdAt: '2026-12-30T10:00:00Z' },
    { ...base, id: 'today', createdAt: '2026-12-31T10:00:00Z' },
    { ...base, id: 'same', createdAt: '2026-12-31T10:01:00Z' },
    { ...base, id: 'unknown' },
  ]
  const result = withChatDayLabels(
    values,
    (en) => en,
    new Date('2026-12-31T14:00:00Z'),
  )
  assert.ok(result[0].dayLabel)
  assert.match(result[1].dayLabel ?? '', /Today/)
  assert.equal(result[2].dayLabel, undefined)
  assert.equal(result[3].dayLabel, undefined)
  assert.equal(continuesChatMessage(result[0], result[1]), false)
})
