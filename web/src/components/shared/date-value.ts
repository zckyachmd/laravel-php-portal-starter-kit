export type DateKind = 'date' | 'datetime-local' | 'time'
export type TimePrecision = 'minute' | 'second' | 'optional'

export function normalizeTimePart(value: string | undefined, maximum: number) {
  return value && /^\d{1,2}$/.test(value) && Number(value) <= maximum
    ? String(Number(value)).padStart(2, '0')
    : undefined
}

export function canonicalTime(
  value: string,
  precision: TimePrecision = 'minute',
) {
  const parts = value.split(':')
  if (
    parts.length !== (precision === 'second' ? 3 : 2) &&
    !(precision === 'optional' && parts.length === 3)
  )
    return ''
  const normalized = parts.map((part, index) =>
    normalizeTimePart(part, index === 0 ? 23 : 59),
  )
  return normalized.every((part) => part !== undefined)
    ? normalized.join(':')
    : ''
}

export function comparableDateValue(value: string, kind: DateKind) {
  const normalized = value.replace('T', ' ')
  // Minute precision represents exactly zero seconds for ordering, not a
  // persistence conversion. Never rewrite the caller's original value.
  return kind !== 'date' &&
    /\d{2}:\d{2}$/.test(normalized) &&
    normalized.match(/:/g)?.length === 1
    ? normalized + ':00'
    : normalized
}

export function parseDateOnly(value: string): Date | undefined {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!parts) return undefined
  const year = Number(parts[1]),
    month = Number(parts[2]),
    day = Number(parts[3])
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31)
    return undefined
  const result = new Date(0)
  result.setFullYear(year, month - 1, day)
  result.setHours(12, 0, 0, 0)
  return result.getFullYear() === year &&
    result.getMonth() === month - 1 &&
    result.getDate() === day
    ? result
    : undefined
}
/** Date-only bounds are calendar values, never UTC conversions. */
export function rangeDateInBounds(value: string, min?: string, max?: string) {
  return (
    !!parseDateOnly(value) && (!min || value >= min) && (!max || value <= max)
  )
}

export function formatDateOnly(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
// DayPicker's dropdown defaults stop at the current year. A rolling window
// keeps both past and future calendar navigation available without a huge list.
export function calendarNavigationBounds(month: Date, min?: Date, max?: Date) {
  const year = month.getFullYear()
  const start = parseDateOnly(
    String(Math.max(1, year - 100)).padStart(4, '0') + '-01-01',
  )!
  const end = parseDateOnly(
    String(Math.min(9999, year + 100)).padStart(4, '0') + '-12-01',
  )!
  return {
    startMonth: min && min > start ? min : start,
    endMonth: max && max < end ? max : end,
  }
}
export function isWallTime(value: string, precision: TimePrecision = 'minute') {
  return !!value && canonicalTime(value, precision) === value
}
export function splitDateTime(value: string) {
  const separator = value.search(/[ T]/)
  return separator < 0
    ? { date: value, time: '' }
    : { date: value.slice(0, separator), time: value.slice(separator + 1) }
}
export function isDateValue(
  value: string,
  kind: DateKind,
  precision: TimePrecision = 'minute',
) {
  if (!value) return true
  if (kind === 'date') return !!parseDateOnly(value)
  if (kind === 'time') return isWallTime(value, precision)
  const { date, time } = splitDateTime(value)
  return (
    !!parseDateOnly(date) &&
    isWallTime(time, precision) &&
    /^[\d-]+[ T][\d:]+$/.test(value)
  )
}
// Direct typing may use single-digit clock segments; normalize only complete
// valid drafts on blur. Invalid dates, partial entry and extra seconds are not
// coerced, truncated or replaced by today's date/time.
export function normalizeTypedDateValue(
  value: string,
  kind: DateKind,
  precision: TimePrecision = 'minute',
): string | undefined {
  if (!value) return ''
  if (kind === 'date') return parseDateOnly(value) ? value : undefined
  if (kind === 'time') return canonicalTime(value, precision) || undefined
  const { date, time } = splitDateTime(value)
  const normalized = canonicalTime(time, precision)
  return parseDateOnly(date) && normalized ? date + ' ' + normalized : undefined
}

export function compareRange(
  start: string,
  end: string,
  kind: DateKind,
  allowOvernight = false,
  precision: TimePrecision = 'minute',
) {
  if (
    !isDateValue(start, kind, precision) ||
    !isDateValue(end, kind, precision)
  )
    return 'invalid'
  if (!start || !end) return 'incomplete'
  const a = comparableDateValue(start, kind),
    b = comparableDateValue(end, kind)
  return a <= b
    ? 'valid'
    : kind === 'time' && allowOvernight
      ? 'overnight'
      : 'reversed'
}

// Calendar date and clock editors are independent draft values. Joining them
// never invents a missing endpoint or truncates unsupported clock precision.
export function resolveDateTimeRangeDraft(
  draft: {
    startDate: string
    endDate: string
    startTime: string
    endTime: string
  },
  startPrecision: TimePrecision = 'minute',
  endPrecision: TimePrecision = startPrecision,
) {
  const dateRange = compareRange(draft.startDate, draft.endDate, 'date')
  const start =
    normalizeTypedDateValue(
      draft.startDate + ' ' + draft.startTime,
      'datetime-local',
      startPrecision,
    ) ?? ''
  const end =
    normalizeTypedDateValue(
      draft.endDate + ' ' + draft.endTime,
      'datetime-local',
      endPrecision,
    ) ?? ''
  const status =
    dateRange === 'invalid' || dateRange === 'reversed'
      ? dateRange
      : !start || !end
        ? 'incomplete'
        : compareRange(start, end, 'datetime-local', false, 'optional')
  return { start, end, status }
}

/** Stable set of calendar dates: no implied interval, no UTC conversion. */
export function normalizeDateSelection(
  values: readonly string[],
): string[] | undefined {
  if (values.some((value) => !parseDateOnly(value))) return undefined
  return [...new Set(values)].sort()
}
