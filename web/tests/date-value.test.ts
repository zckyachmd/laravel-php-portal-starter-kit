import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canonicalTime,
  calendarNavigationBounds,
  compareRange,
  formatDateOnly,
  isDateValue,
  normalizeTypedDateValue,
  normalizeDateSelection,
  parseDateOnly,
  rangeDateInBounds,
  resolveDateTimeRangeDraft,
} from '../src/components/shared/date-value.ts'
test('date-only remains same calendar day; invalid dates rejected', () => {
  assert.equal(formatDateOnly(parseDateOnly('2026-12-23')!), '2026-12-23')
  assert.equal(parseDateOnly('2026-02-29'), undefined)
  assert.equal(formatDateOnly(parseDateOnly('2028-02-29')!), '2028-02-29')
})
test('wall time and datetime validate without coercion or forced defaults', () => {
  assert.equal(isDateValue('', 'time'), true)
  assert.equal(isDateValue('25:99', 'time'), false)
  assert.equal(isDateValue('2026-12-23 23:59', 'datetime-local'), true)
  assert.equal(isDateValue('2026-12-23', 'datetime-local'), false)
})
test('range order except explicitly allowed overnight wall-clock', () => {
  assert.equal(compareRange('2026-12-23', '2026-12-22', 'date'), 'reversed')
  assert.equal(compareRange('23:00', '02:00', 'time'), 'reversed')
  assert.equal(compareRange('23:00', '02:00', 'time', true), 'overnight')
  assert.equal(
    compareRange('2026-12-23T08:00', '2026-12-23 09:00', 'datetime-local'),
    'valid',
  )
})

test('explicit time precision validates and normalizes without truncating seconds', () => {
  assert.equal(canonicalTime('2:3', 'minute'), '02:03')
  assert.equal(canonicalTime('2:3:4', 'minute'), '')
  assert.equal(canonicalTime('2:3:4', 'second'), '02:03:04')
  assert.equal(canonicalTime('2:3:4', 'optional'), '02:03:04')
  assert.equal(canonicalTime('2:3', 'second'), '')
  assert.equal(canonicalTime('2:3', 'optional'), '02:03')
  assert.equal(canonicalTime('23:59:60', 'optional'), '')
  assert.equal(canonicalTime('24:00:00', 'second'), '')
  assert.equal(canonicalTime('2:3:4:5', 'optional'), '')
  assert.equal(isDateValue('02:30:45', 'time'), false)
  assert.equal(isDateValue('02:30:45', 'time', 'second'), true)
  assert.equal(isDateValue('02:30', 'time', 'second'), false)
  assert.equal(isDateValue('02:30:45', 'time', 'optional'), true)
  assert.equal(
    isDateValue('2026-12-23T02:30:45', 'datetime-local', 'second'),
    true,
  )
  assert.equal(isDateValue('2026-12-23T02:30:45', 'datetime-local'), false)
})

test('second-precision range ordering handles minute precision as zero seconds only for comparison', () => {
  assert.equal(
    compareRange('02:30:45', '02:30', 'time', false, 'optional'),
    'reversed',
  )
  assert.equal(
    compareRange('02:30:00', '02:30', 'time', false, 'optional'),
    'valid',
  )
  assert.equal(
    compareRange('23:59:59', '00:00:00', 'time', true, 'second'),
    'overnight',
  )
  assert.equal(compareRange('23:59:59', '00:00:00', 'time'), 'invalid')
  assert.equal(
    compareRange(
      '2026-12-23T02:30:45',
      '2026-12-23 02:30',
      'datetime-local',
      false,
      'optional',
    ),
    'reversed',
  )
})

test('typed input normalizes only complete calendar and clock values on blur', () => {
  assert.equal(normalizeTypedDateValue('9:5', 'time'), '09:05')
  assert.equal(normalizeTypedDateValue('9:5:4', 'time', 'optional'), '09:05:04')
  assert.equal(normalizeTypedDateValue('9:5:4', 'time'), undefined)
  assert.equal(normalizeTypedDateValue('9:', 'time'), undefined)
  assert.equal(normalizeTypedDateValue('24:00', 'time'), undefined)
  assert.equal(normalizeTypedDateValue('', 'time'), '')
  assert.equal(
    normalizeTypedDateValue('2026-12-23T9:5', 'datetime-local'),
    '2026-12-23 09:05',
  )
  assert.equal(
    normalizeTypedDateValue('2026-12-23 9:5:4', 'datetime-local', 'second'),
    '2026-12-23 09:05:04',
  )
  assert.equal(
    normalizeTypedDateValue('2026-02-31 9:5', 'datetime-local'),
    undefined,
  )
  assert.equal(
    normalizeTypedDateValue('2026-12-23 9:5 extra', 'datetime-local'),
    undefined,
  )
  assert.equal(normalizeTypedDateValue('2026-12-23', 'date'), '2026-12-23')
})

test('unified datetime range requires complete independent calendar and clock drafts', () => {
  const draft = {
    startDate: '2026-12-28',
    endDate: '2027-01-03',
    startTime: '9:5',
    endTime: '17:45',
  }
  assert.deepEqual(resolveDateTimeRangeDraft(draft), {
    start: '2026-12-28 09:05',
    end: '2027-01-03 17:45',
    status: 'valid',
  })
  assert.equal(resolveDateTimeRangeDraft({ ...draft, startTime: '' }).start, '')
  assert.equal(
    resolveDateTimeRangeDraft({ ...draft, startTime: '' }).status,
    'incomplete',
  )
  assert.equal(
    resolveDateTimeRangeDraft({ ...draft, endDate: '' }).status,
    'incomplete',
  )
  assert.equal(
    resolveDateTimeRangeDraft({ ...draft, endDate: '2026-02-31' }).status,
    'invalid',
  )
  assert.equal(
    resolveDateTimeRangeDraft({ ...draft, endDate: '2026-12-27' }).status,
    'reversed',
  )
  assert.equal(
    resolveDateTimeRangeDraft({
      ...draft,
      startDate: draft.endDate,
      startTime: '18:00',
    }).status,
    'reversed',
  )
  assert.equal(
    resolveDateTimeRangeDraft({
      ...draft,
      startDate: draft.endDate,
      startTime: '17:45',
    }).status,
    'valid',
  )
})
test('datetime range preserves independently declared seconds precision without truncation', () => {
  const draft = {
    startDate: '2026-12-28',
    endDate: '2026-12-28',
    startTime: '9:5:31',
    endTime: '9:5:32',
  }
  assert.deepEqual(resolveDateTimeRangeDraft(draft, 'second'), {
    start: '2026-12-28 09:05:31',
    end: '2026-12-28 09:05:32',
    status: 'valid',
  })
  assert.equal(resolveDateTimeRangeDraft(draft, 'minute').start, '')
  assert.equal(resolveDateTimeRangeDraft(draft, 'minute').status, 'incomplete')
  assert.equal(
    resolveDateTimeRangeDraft(
      { ...draft, endTime: '09:05' },
      'second',
      'minute',
    ).status,
    'reversed',
  )
  assert.deepEqual(
    resolveDateTimeRangeDraft(
      { ...draft, endTime: '10:00' },
      'second',
      'minute',
    ),
    {
      start: '2026-12-28 09:05:31',
      end: '2026-12-28 10:00',
      status: 'valid',
    },
  )
  assert.equal(
    resolveDateTimeRangeDraft({ ...draft, startTime: '9:5:60' }, 'second')
      .status,
    'incomplete',
  )
})

test('non-contiguous dates are sorted, unique and never expanded into a range', () => {
  assert.deepEqual(
    normalizeDateSelection([
      '2027-01-05',
      '2027-01-02',
      '2027-01-04',
      '2027-01-01',
      '2027-01-05',
    ]),
    ['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05'],
  )
  assert.deepEqual(normalizeDateSelection([]), [])
  assert.deepEqual(normalizeDateSelection(['2026-12-31', '2027-01-02']), [
    '2026-12-31',
    '2027-01-02',
  ])
  assert.equal(normalizeDateSelection(['2027-02-30']), undefined)
})

test('datetime range keeps start and end times independently selected', () => {
  const draft = {
    startDate: '2027-01-01',
    endDate: '2027-01-05',
    startTime: '08:30',
    endTime: '17:45',
  }
  assert.deepEqual(resolveDateTimeRangeDraft(draft), {
    start: '2027-01-01 08:30',
    end: '2027-01-05 17:45',
    status: 'valid',
  })
  assert.deepEqual(resolveDateTimeRangeDraft({ ...draft, endTime: '07:00' }), {
    start: '2027-01-01 08:30',
    end: '2027-01-05 07:00',
    status: 'valid',
  })
})

test('calendar month/year jumps retain future months and preserve explicit date bounds', () => {
  const month = parseDateOnly('2026-12-28')!
  const normal = calendarNavigationBounds(month)
  assert.equal(formatDateOnly(normal.startMonth), '1926-01-01')
  assert.equal(formatDateOnly(normal.endMonth), '2126-12-01')
  const min = parseDateOnly('2026-11-22')!
  const max = parseDateOnly('2027-02-10')!
  const bounded = calendarNavigationBounds(month, min, max)
  assert.equal(bounded.startMonth, min)
  assert.equal(bounded.endMonth, max)
  assert.equal(
    formatDateOnly(
      calendarNavigationBounds(parseDateOnly('0002-05-17')!).startMonth,
    ),
    '0001-01-01',
  )
  assert.equal(
    formatDateOnly(
      calendarNavigationBounds(parseDateOnly('9998-11-01')!).endMonth,
    ),
    '9999-12-01',
  )
})

test('date range day bounds preserve inclusive endpoints and reject invalid calendar dates', () => {
  const min = '2026-11-28',
    max = '2026-12-29'
  assert.equal(rangeDateInBounds(min, min, max), true)
  assert.equal(rangeDateInBounds(max, min, max), true)
  assert.equal(rangeDateInBounds('2026-12-01', min, max), true)
  assert.equal(rangeDateInBounds('2026-11-27', min, max), false)
  assert.equal(rangeDateInBounds('2026-12-30', min, max), false)
  assert.equal(rangeDateInBounds('2026-11-31', min, max), false)
})
