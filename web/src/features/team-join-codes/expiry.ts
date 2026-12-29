const parts = (date: Date, timezone: string) => {
  const v = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (k: string) => v.find((x) => x.type === k)?.value ?? ''
  return (
    get('year') +
    '-' +
    get('month') +
    '-' +
    get('day') +
    ' ' +
    get('hour') +
    ':' +
    get('minute') +
    ':' +
    get('second')
  )
}
export function joinExpiryWall(instant: Date, timezone: string): string {
  try {
    return parts(instant, timezone).slice(0, 16)
  } catch {
    return ''
  }
}
export function joinExpiryInstant(
  wall: string,
  timezone: string,
): string | null {
  const value = wall.replace('T', ' ')
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?$/.test(value)) return null
  const full = value.length === 16 ? value + ':00' : value
  const utc = Date.parse(full.replace(' ', 'T') + 'Z')
  if (
    !Number.isFinite(utc) ||
    new Date(utc).toISOString().slice(0, 19).replace('T', ' ') !== full
  )
    return null
  try {
    const offsets = new Set<number>()
    for (const hours of [-48, -24, 0, 24, 48]) {
      const sample = utc + hours * 3600000
      const observed = Date.parse(
        parts(new Date(sample), timezone).replace(' ', 'T') + 'Z',
      )
      if (Number.isFinite(observed)) offsets.add(observed - sample)
    }
    const matches = [...offsets]
      .map((offset) => utc - offset)
      .filter((instant) => parts(new Date(instant), timezone) === full)
    // Ambiguous or nonexistent local clock values are not guessed.
    if (matches.length !== 1) return null
    return new Date(matches[0]).toISOString().replace('.000Z', 'Z')
  } catch {
    return null
  }
}
export function validJoinExpiry(value: string | null, now = Date.now()) {
  const ms = value ? Date.parse(value) : NaN
  return Number.isFinite(ms) && ms > now && ms <= now + 168 * 3600000
}
