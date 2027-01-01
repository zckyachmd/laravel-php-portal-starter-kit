import { wallTimeToInstant } from '../../components/shared/zoned-date-time.ts'

export type AnnouncementScheduleInput = {
  scheduled_at: string
  timezone: string
  instant: string
}

/** Never guess an ambiguous/nonexistent wall clock. Preserve its exact local offset. */
export function announcementScheduleInput(
  date: string,
  time: string,
  timezone: string,
  now: number,
): AnnouncementScheduleInput | null {
  const wall = date + ' ' + time
  const instant = wallTimeToInstant(wall, timezone)
  if (!instant || Date.parse(instant) <= now) return null
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return null
  const utcWall = Date.parse(date + 'T' + time + ':00Z')
  const offset = (utcWall - Date.parse(instant)) / 60000
  if (!Number.isInteger(offset) || Math.abs(offset) > 14 * 60) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  const magnitude = Math.abs(offset)
  const suffix =
    (offset < 0 ? '-' : '+') +
    pad(Math.floor(magnitude / 60)) +
    ':' +
    pad(magnitude % 60)
  return { scheduled_at: date + 'T' + time + ':00' + suffix, timezone, instant }
}
