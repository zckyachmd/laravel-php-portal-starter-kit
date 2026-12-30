import test from 'node:test'
import assert from 'node:assert/strict'
import { exportNoticeEvents } from '../src/features/account/api/export-notice-state.ts'
import type { PortalAccountNotification } from '../src/features/account/api/account-notifications.ts'
const notice = (
  id: string,
  created_at: string,
  download_available = true,
  read_at: string | null = null,
): PortalAccountNotification => ({
  id,
  created_at,
  download_available,
  read_at,
  type: 'account.export_ready',
})
const old = notice('old', '2026-12-29T12:00:00Z'),
  first = notice('first', '2026-12-30T12:00:00Z'),
  second = notice('second', '2026-12-30T12:00:00Z'),
  newer = notice('newer', '2026-12-30T12:01:00Z')
test('hydration is quiet and only new authorized unseen completions emit once', () => {
  let state = exportNoticeEvents(null, [old, first])
  assert.deepEqual(state.fresh, [])
  state = exportNoticeEvents(state.cursor, [second, first, old])
  assert.deepEqual(
    state.fresh.map((x) => x.id),
    ['second'],
  )
  state = exportNoticeEvents(state.cursor, [second, first, old])
  assert.deepEqual(state.fresh, [])
  state = exportNoticeEvents(state.cursor, [newer, second, first])
  assert.deepEqual(
    state.fresh.map((x) => x.id),
    ['newer'],
  )
  state = exportNoticeEvents(state.cursor, [newer, old])
  assert.deepEqual(state.fresh, [])
})
test('expired/revoked/absent availability or read records never produce a download toast', () => {
  let state = exportNoticeEvents(null, [])
  state = exportNoticeEvents(state.cursor, [
    notice('expired', '2026-12-30T12:00:00Z', false),
    notice('read', '2026-12-30T12:00:01Z', true, '2026-12-30T12:00:02Z'),
    {
      ...notice('no-field', '2026-12-30T12:00:03Z'),
      download_available: undefined,
    },
  ])
  assert.deepEqual(state.fresh, [])
  state = exportNoticeEvents(state.cursor, [newer])
  assert.deepEqual(
    state.fresh.map((x) => x.id),
    ['newer'],
  )
  const reset = exportNoticeEvents(null, [newer])
  assert.deepEqual(reset.fresh, [])
})
