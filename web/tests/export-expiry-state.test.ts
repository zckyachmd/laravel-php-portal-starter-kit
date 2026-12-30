import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  exportExpiryState,
  formatExportExpiry,
} from '../src/features/account/api/export-expiry-state.ts'
test('expiry distinguishes exact known deadline from unavailable permission or unknown pruned history', () => {
  const instant = '2026-12-30T12:00:00Z',
    time = Date.parse(instant)
  assert.equal(exportExpiryState(instant, true, time - 1), 'available')
  assert.equal(exportExpiryState(instant, true, time), 'expired')
  assert.equal(exportExpiryState(instant, false, time + 1), 'expired')
  assert.equal(exportExpiryState(instant, false, time - 1), 'unavailable')
  assert.equal(exportExpiryState(undefined, false, time), 'unavailable')
  assert.equal(exportExpiryState(undefined, true, time), 'available')
})
test('expiry uses explicit user timezone or labeled UTC rather than local browser clock', () => {
  const instant = '2026-12-30T12:00:00Z'
  assert.match(
    formatExportExpiry(instant, 'en', 'Asia/Jakarta')!,
    /19:00.*GMT\+7/,
  )
  assert.match(
    formatExportExpiry(instant, 'en', 'America/New_York')!,
    /07:00.*GMT-5/,
  )
  assert.match(formatExportExpiry(instant, 'en', undefined)!, /12:00.*UTC/)
  assert.match(formatExportExpiry(instant, 'en', 'Invalid/Zone')!, /12:00.*UTC/)
  assert.equal(formatExportExpiry('not-a-date', 'en'), undefined)
})
