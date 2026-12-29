import test from 'node:test'
import assert from 'node:assert/strict'
import { showMarkAllAsRead } from '../src/components/shared/notification-menu-state.ts'

test('bulk read only appears for a known positive authoritative unread count', () => {
  const ready = { pending: false, failed: false }
  for (const unreadCount of [0, undefined, -1, NaN, Infinity, 1.5]) {
    assert.equal(showMarkAllAsRead({ ...ready, unreadCount }), false)
  }
  assert.equal(showMarkAllAsRead(undefined), false)
  assert.equal(showMarkAllAsRead({ ...ready, unreadCount: 1 }), true)
  assert.equal(showMarkAllAsRead({ ...ready, unreadCount: 200 }), true)
  assert.equal(
    showMarkAllAsRead({ ...ready, unreadCount: 1, pending: true }),
    false,
  )
  assert.equal(
    showMarkAllAsRead({ ...ready, unreadCount: 1, failed: true }),
    false,
  )
})
