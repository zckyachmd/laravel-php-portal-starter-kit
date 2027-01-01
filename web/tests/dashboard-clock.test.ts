import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dashboardClock,
  defaultDashboardTimezone,
} from '../src/features/dashboard/pages/dashboard-clock.ts'

test('one instant produces consistent Jakarta and Makassar greetings and local dates', () => {
  const date = new Date('2026-12-28T04:30:00Z')
  assert.equal(defaultDashboardTimezone, 'Asia/Jakarta')
  assert.deepEqual(dashboardClock(date, 'Asia/Jakarta', 'en'), {
    greeting: 'morning',
    hour: 11,
    time: '11:30 WIB',
    date: 'Monday, 28 December 2026',
  })
  assert.deepEqual(dashboardClock(date, 'Asia/Makassar', 'en'), {
    greeting: 'afternoon',
    hour: 12,
    time: '12:30 WITA',
    date: 'Monday, 28 December 2026',
  })
})

test('clock follows calendar-day rollover in effective timezone and language', () => {
  const date = new Date('2026-12-28T17:05:00Z')
  const jakarta = dashboardClock(date, 'Asia/Jakarta', 'id')
  assert.equal(jakarta.time, '00:05 WIB')
  assert.equal(jakarta.date, 'Selasa, 29 Desember 2026')
  assert.equal(jakarta.greeting, 'morning')
  assert.equal(
    dashboardClock(date, 'UTC', 'en').date,
    'Monday, 28 December 2026',
  )
})
