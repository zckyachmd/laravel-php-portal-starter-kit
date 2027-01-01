import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createForegroundNoticeTracker,
  decodeForegroundNotice,
  decodeForegroundNotices,
  foregroundAllowed,
  foregroundFocusEligible,
  foregroundRoomKey,
  sameForegroundDestination,
} from '../src/features/account/api/foreground-notification-state.ts'

const room = '12345678-1234-1234-1234-123456789abc'
const team = '12345678-1234-1234-1234-123456789abd'
const receipt = (n: number) =>
  `12345678-1234-1234-1234-${String(n).padStart(12, '0')}`
const chat = (n: number) => ({
  id: receipt(n),
  created_at: '2026-12-31T01:00:00.000Z',
  type: 'account.chat_message',
  chat_conversation_id: room,
  chat_team_id: null,
})
const news = {
  id: receipt(8),
  created_at: '2026-12-31T01:00:00.000Z',
  type: 'account.news_published',
  news_announcement_id: room,
  news_team_id: team,
  news_title: 'Maintenance window',
  news_scope_kind: 'teams',
  news_expires_at: '2027-01-01T01:00:00.000Z',
}

test('accept only bounded current private destination shape', () => {
  assert.equal(
    foregroundRoomKey(decodeForegroundNotice(chat(1))),
    `app:${room}:direct`,
  )
  assert.equal(
    foregroundRoomKey(
      decodeForegroundNotice({
        id: receipt(2),
        type: 'account.chat_message',
        created_at: chat(2).created_at,
        chat_space_id: room,
        chat_space_kind: 'channel',
        chat_team_id: team,
      }),
    ),
    `${team}:${room}:channel`,
  )
  assert.throws(() =>
    decodeForegroundNotice({ ...chat(1), chat_space_id: room }),
  )
  assert.throws(() =>
    decodeForegroundNotice({ ...chat(1), arbitrary_url: '/bad' }),
  )
  assert.throws(() =>
    decodeForegroundNotice({ ...news, news_title: '\u0000bad' }),
  )
  assert.throws(() => decodeForegroundNotice({ ...news, news_team_id: null }))
  assert.throws(() => decodeForegroundNotices({ items: [chat(1), chat(1)] }))
  assert.throws(() =>
    decodeForegroundNotices({
      items: Array.from({ length: 21 }, (_, i) => chat(i)),
    }),
  )
})

test('baseline is silent, exact new receipt once, equal time sequence, no old reappearing item', () => {
  const tracker = createForegroundNoticeTracker()
  const item = (n: number) => decodeForegroundNotice(chat(n))
  assert.deepEqual(tracker.observe([item(2)], true), [])
  assert.deepEqual(tracker.observe([item(3), item(2), item(1)], false), [
    item(3),
  ])
  assert.deepEqual(tracker.observe([item(3)], false), [])
  assert.deepEqual(tracker.observe([item(4)], false), [item(4)])
  const refocused = createForegroundNoticeTracker()
  assert.deepEqual(refocused.observe([item(4), item(5)], true), [])
  assert.deepEqual(refocused.observe([item(5)], false), [])
  assert.deepEqual(refocused.observe([item(6)], false), [item(6)])
})

test('focus guard and exact scope/expiry fail closed, claim cannot change destinations', () => {
  const active = {
    visible: true,
    focused: true,
    online: true,
    checkingSession: false,
  }
  assert.equal(foregroundFocusEligible(active), true)
  for (const field of ['visible', 'focused', 'online'] as const)
    assert.equal(foregroundFocusEligible({ ...active, [field]: false }), false)
  assert.equal(
    foregroundFocusEligible({ ...active, checkingSession: true }),
    false,
  )
  const direct = decodeForegroundNotice(chat(1))
  const announcement = decodeForegroundNotice(news)
  const context = { kind: 'team' as const, teamId: team, chatScopes: [team] }
  assert.equal(foregroundAllowed(direct, context), false)
  assert.equal(
    foregroundAllowed(announcement, context, Date.parse(news.created_at)),
    true,
  )
  assert.equal(
    foregroundAllowed(announcement, context, Date.parse(news.news_expires_at)),
    false,
  )
  assert.equal(
    foregroundAllowed(
      announcement,
      { ...context, teamId: room },
      Date.parse(news.created_at),
    ),
    false,
  )
  assert.equal(
    sameForegroundDestination(direct, decodeForegroundNotice(chat(1))),
    true,
  )
  assert.equal(
    sameForegroundDestination(direct, decodeForegroundNotice(chat(2))),
    false,
  )
  assert.equal(
    sameForegroundDestination(
      announcement,
      decodeForegroundNotice({ ...news, news_announcement_id: team }),
    ),
    false,
  )
})
