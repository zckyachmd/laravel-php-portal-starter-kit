import type { LogRow } from './api/operations-client'

export type DateWindow = { from: string; to: string }
export function dayInZone(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join('-')
}
export function dateOffset(day: string, offset: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}
export function initialDateWindow(
  timezone: string,
  now = new Date(),
): DateWindow {
  const to = dayInZone(now, timezone)
  return { from: dateOffset(to, -6), to }
}
export function dateWindowValid(
  range: DateWindow,
  historyDays = 90,
  today = range.to,
): boolean {
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
    dateOffset(value, 0) === value
  return (
    valid(range.from) &&
    valid(range.to) &&
    range.from <= range.to &&
    range.to <= today &&
    range.from >= dateOffset(today, -(historyDays - 1))
  )
}
export function operationDateTime(
  value: string,
  zone: string,
  locale: 'en' | 'id',
): string {
  try {
    return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
      timeZone: zone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(new Date(value))
  } catch {
    return '—'
  }
}
export function dateLabel(day: string, locale: 'en' | 'id'): string {
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(day + 'T12:00:00Z'))
}

// Dates are API-local calendar days, not UTC conversions of event times.
export function dailyTrend(
  range: DateWindow,
  points: ReadonlyArray<{
    date: string
    actions: number
    eligible_requests: number
  }>,
): Array<{
  date: string
  actions: number | null
  eligible_requests: number | null
}> {
  if (!dateWindowValid(range, 90)) return []
  const observed = new Map(points.map((point) => [point.date, point]))
  const daily = []
  for (let day = range.from; day <= range.to; day = dateOffset(day, 1)) {
    daily.push(
      observed.get(day) ?? {
        date: day,
        actions: null,
        eligible_requests: null,
      },
    )
  }
  return daily
}

export function outcomeLabel(
  value: LogRow['outcome'],
  t: (en: string, id: string) => string,
) {
  switch (value) {
    case 'succeeded':
      return t('Succeeded', 'Berhasil')
    case 'failed':
      return t('Failed', 'Gagal')
    case 'queued':
      return t('Queued', 'Dalam antrean')
    case 'cancelled':
      return t('Cancelled', 'Dibatalkan')
    default:
      return '—'
  }
}
export function displayActor(
  row: LogRow,
  t: (en: string, id: string) => string,
) {
  return (
    row.actor.label ??
    (row.actor.kind === 'system'
      ? t('System', 'Sistem')
      : t('Unavailable', 'Tidak tersedia'))
  )
}
