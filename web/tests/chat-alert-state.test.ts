import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chatUnreadCount,
  createChatAlertTracker,
  decodeChatAlertSummary,
  type ChatAlertRoom,
  type ChatAlertSummary,
} from '../src/features/chat/chat-alert-state.ts'

const id = '12345678-1234-1234-1234-123456789abc'
const authority = 'a'.repeat(64)
const room: ChatAlertRoom = {
  key: `app:${id}:direct`,
  scope: 'app',
  id,
  kind: 'direct',
  epoch: 1,
  authority,
  unread: 1,
  timestamp: '2026-12-31T12:00:00.000Z',
  incomingSequence: 5,
}
const authorities = new Map([['app:direct', authority]])
const snapshot = (rooms: ChatAlertRoom[]): ChatAlertSummary => ({
  rooms,
  authorities,
  count: chatUnreadCount(rooms),
})
const none = new Set<string>()
test('counts actual unread once and caps totals', () => {
  assert.equal(
    chatUnreadCount([
      { ...room, unread: 70 },
      { ...room, unread: 70 },
    ]),
    70,
  )
  assert.equal(
    chatUnreadCount([
      { ...room, unread: 70 },
      { ...room, key: 'other', unread: 65 },
    ]),
    100,
  )
})
test('equal unread counts and same-time incoming sequences alert once; replay, visible thread, epoch change do not', () => {
  const tracker = createChatAlertTracker()
  assert.equal(tracker.observe(snapshot([room]), none, true), undefined)
  const newMessage = { ...room, incomingSequence: 6 }
  assert.equal(tracker.observe(snapshot([newMessage]), none, true), newMessage)
  assert.equal(tracker.observe(snapshot([newMessage]), none, true), undefined)
  assert.equal(
    tracker.observe(
      snapshot([{ ...newMessage, incomingSequence: 7 }]),
      new Set([room.key]),
      true,
    ),
    undefined,
  )
  assert.equal(
    tracker.observe(
      snapshot([{ ...room, epoch: 2, incomingSequence: 8 }]),
      none,
      true,
    ),
    undefined,
  )
  assert.equal(tracker.observe(snapshot([]), none, true), undefined)
  assert.equal(
    tracker.observe(
      snapshot([{ ...room, epoch: 2, incomingSequence: 8 }]),
      none,
      true,
    ),
    undefined,
  )
  assert.equal(
    tracker.observe(
      snapshot([{ ...room, epoch: 2, incomingSequence: 9 }]),
      none,
      false,
    ),
    undefined,
  )
})
test('read acknowledgement cannot replay a prior message; unknown older room is not new', () => {
  const tracker = createChatAlertTracker()
  tracker.observe(snapshot([room]), none, true)
  tracker.observe(snapshot([]), none, true)
  assert.equal(tracker.observe(snapshot([room]), none, true), undefined)
  const old = { ...room, key: 'other', timestamp: '2026-12-31T11:00:00.000Z' }
  assert.equal(tracker.observe(snapshot([old]), none, true), undefined)
  assert.equal(
    tracker.observe(snapshot([{ ...room, incomingSequence: 6 }]), none, true)
      ?.incomingSequence,
    6,
  )
})
test('decoder fails closed on mismatched scope, counter, authority, duplicate rooms and total', () => {
  const rawRoom = {
    id,
    scope: 'app',
    kind: 'direct',
    epoch: 1,
    authority,
    unread: 1,
    incoming_at: room.timestamp,
    incoming_sequence: 5,
  }
  const raw = {
    authorities: [{ scope: 'app', kind: 'direct', authority }],
    rooms: [rawRoom],
    unread_count: 1,
  }
  assert.equal(decodeChatAlertSummary(raw, ['app']).count, 1)
  assert.throws(() => decodeChatAlertSummary(raw, []))
  assert.throws(() =>
    decodeChatAlertSummary({ ...raw, unread_count: 2 }, ['app']),
  )
  assert.throws(() =>
    decodeChatAlertSummary({ ...raw, rooms: [rawRoom, rawRoom] }, ['app']),
  )
  assert.throws(() =>
    decodeChatAlertSummary(
      { ...raw, rooms: [{ ...rawRoom, incoming_sequence: 0 }] },
      ['app'],
    ),
  )
  assert.throws(() =>
    decodeChatAlertSummary(
      { ...raw, rooms: [{ ...rawRoom, authority: 'b'.repeat(64) }] },
      ['app'],
    ),
  )
})
