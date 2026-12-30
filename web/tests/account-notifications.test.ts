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
