import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeAccountNotifications } from '../src/features/account/api/account-notifications.ts'

const id = 'a1e667b9-f3e9-4ddd-9c11-79ae254eaa41'
const item = {
  id,
  type: 'account.authenticator_activated',
  created_at: '2026-12-28T07:20:00Z',
  read_at: null,
}
const page = { items: [item], unread_count: 1, next_cursor: null }
test('notification decoder preserves only own API presentation fields and count', () => {
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...item,
          arbitrary_url: 'https://example.invalid',
          secret: 'not exposed',
        },
      ],
    }),
    page,
  )
  assert.deepEqual(
    decodeAccountNotifications({
      items: [],
      unread_count: 0,
      next_cursor: null,
    }),
    { items: [], unread_count: 0, next_cursor: null },
  )
})
test('notification decoder rejects invalid event types, cursors, counts and dates', () => {
  for (const value of [
    { ...page, items: [{ ...item, type: 'arbitrary' }] },
    { ...page, items: [{ ...item, created_at: 'bad' }] },
    { ...page, items: [{ ...item, id: '../other' }] },
    { ...page, items: [item, item] },
    { ...page, unread_count: -1 },
    { ...page, next_cursor: 'd1e667b9-f3e9-4ddd-9c11-79ae254eaa41' },
  ])
    assert.throws(() => decodeAccountNotifications(value))
})

test('export-ready download availability is explicit, optional for old responses and never copied from unrelated events', () => {
  const ready = { ...item, type: 'account.export_ready' }
  assert.deepEqual(
    decodeAccountNotifications({ ...page, items: [ready] }).items,
    [{ ...ready, download_available: false }],
  )
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...ready,
          download_available: true,
          export_id: 'private',
          download_url: 'https://example.invalid',
        },
      ],
    }).items,
    [{ ...ready, download_available: true }],
  )
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [{ ...item, download_available: true }],
    }).items,
    [item],
  )
  assert.throws(() =>
    decodeAccountNotifications({
      ...page,
      items: [{ ...ready, download_available: 'true' }],
    }),
  )
})

test('owned export expiry is exact UTC metadata only, and absent source does not invent a date', () => {
  const ready = {
    ...item,
    type: 'account.export_ready',
    download_available: true,
    download_expires_at: '2026-12-29T07:20:00Z',
  }
  assert.deepEqual(
    decodeAccountNotifications({ ...page, items: [ready] }).items,
    [ready],
  )
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [{ ...item, download_expires_at: ready.download_expires_at }],
    }).items,
    [item],
  )
  for (const value of ['not-a-date', '2026-12-29T07:20:00', null, 42])
    assert.throws(() =>
      decodeAccountNotifications({
        ...page,
        items: [{ ...ready, download_expires_at: value }],
      }),
    )
})

test('News receipt exposes only authorized exact destination or neutral unavailable history', () => {
  const news = { ...item, type: 'account.news_published' },
    announcementId = '0195416a-e718-7000-8000-98b351eac851'
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...news,
          news_available: true,
          news_announcement_id: announcementId,
          news_team_id: null,
          body_markdown: 'discard',
        },
      ],
    }).items,
    [
      {
        ...news,
        news_available: true,
        news_announcement_id: announcementId,
        news_team_id: null,
      },
    ],
  )
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [{ ...news, news_available: false }],
    }).items,
    [{ ...news, news_available: false }],
  )
  assert.throws(() =>
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...news,
          news_available: false,
          news_announcement_id: announcementId,
        },
      ],
    }),
  )
})

test('Chat notice exposes only its exact authorized conversation and strips private payload fields', () => {
  const chat = { ...item, type: 'account.chat_message' },
    conversation = '0195416a-e718-7000-8000-98b351eac851',
    team = '0195416a-e718-7000-8000-98b351eac852'
  for (const teamId of [null, team]) {
    const available = {
      ...chat,
      chat_available: true,
      chat_conversation_id: conversation,
      chat_team_id: teamId,
    }
    assert.deepEqual(
      decodeAccountNotifications({
        ...page,
        items: [
          {
            ...available,
            message_text: 'private',
            peer_name: 'private',
            href: 'https://invalid.test',
          },
        ],
      }).items,
      [available],
    )
  }
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [{ ...chat, chat_available: false }],
    }).items,
    [{ ...chat, chat_available: false }],
  )
  for (const invalid of [
    chat,
    { ...chat, chat_available: true },
    { ...chat, chat_available: true, chat_conversation_id: conversation },
    { ...chat, chat_available: false, chat_conversation_id: conversation },
    { ...chat, chat_available: false, chat_team_id: null },
    {
      ...chat,
      chat_available: true,
      chat_conversation_id: 'invalid',
      chat_team_id: null,
    },
  ]) {
    assert.throws(() =>
      decodeAccountNotifications({ ...page, items: [invalid] }),
    )
  }
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...item,
          chat_available: true,
          chat_conversation_id: conversation,
          chat_team_id: null,
        },
      ],
    }).items,
    [item],
  )
})

test('current announcement title is private plain text with exact expiry; unavailable or unrelated items never expose it', () => {
  const news = {
    ...item,
    type: 'account.news_published',
    news_available: true,
    news_announcement_id: 'd1e667b9-f3e9-4ddd-9c11-79ae254eaa41',
    news_team_id: null,
    news_title: 'Planned maintenance',
    news_expires_at: '2027-01-02T07:20:00Z',
  }
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [{ ...news, body_markdown: 'not exposed' }],
    }).items,
    [news],
  )
  assert.deepEqual(
    decodeAccountNotifications({
      ...page,
      items: [
        {
          ...item,
          news_title: news.news_title,
          news_expires_at: news.news_expires_at,
        },
      ],
    }).items,
    [item],
  )
  for (const bad of [
    { ...news, news_title: 'bad\u0000title' },
    { ...news, news_title: 'x'.repeat(121) },
    { ...news, news_expires_at: undefined },
    { ...news, news_expires_at: '2027-01-02T07:20:00' },
    {
      ...news,
      news_available: false,
      news_announcement_id: undefined,
      news_team_id: undefined,
    },
  ])
    assert.throws(() => decodeAccountNotifications({ ...page, items: [bad] }))
})
