import { greetingPeriod } from '../../../lib/local-greeting.ts'

export const defaultDashboardTimezone = 'Asia/Jakarta'

const zoneLabels: Record<string, string> = {
  'Asia/Jakarta': 'WIB',
  'Asia/Pontianak': 'WIB',
  'Asia/Makassar': 'WITA',
  'Asia/Jayapura': 'WIT',
}

export function dashboardClock(
  now: Date,
  timezone: string,
  language: 'en' | 'id',
) {
  const locale = language === 'id' ? 'id-ID' : 'en-GB'
  const format = new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  })
  const parts = format.formatToParts(now)
  const hour = Number(parts.find((part) => part.type === 'hour')?.value)
  const minute = parts.find((part) => part.type === 'minute')?.value
  const zone =
    zoneLabels[timezone] ??
    parts.find((part) => part.type === 'timeZoneName')?.value ??
    timezone
  const greeting = greetingPeriod(hour)
  return {
    greeting,
    hour,
    time: String(hour).padStart(2, '0') + ':' + minute + ' ' + zone,
    date: new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      dateStyle: 'full',
    }).format(now),
  }
}
