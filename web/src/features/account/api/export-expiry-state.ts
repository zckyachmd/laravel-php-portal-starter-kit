/** The server's known expiry is display metadata only; eligibility always requires current server authority. */
export function exportExpiryState(
  expiresAt: string | undefined,
  available: boolean,
  now: number,
) {
  const expiry = expiresAt === undefined ? NaN : Date.parse(expiresAt)
  if (Number.isFinite(expiry) && expiry <= now) return 'expired' as const
  return available ? ('available' as const) : ('unavailable' as const)
}

export function formatExportExpiry(
  expiresAt: string,
  locale: 'en' | 'id',
  timezone?: string,
) {
  const instant = new Date(expiresAt)
  if (!Number.isFinite(instant.getTime())) return undefined
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName:
      timezone === undefined || timezone === 'UTC' ? 'short' : 'shortOffset',
    timeZone: timezone ?? 'UTC',
  }
  try {
    return new Intl.DateTimeFormat(
      locale === 'id' ? 'id-ID' : 'en-GB',
      options,
    ).format(instant)
  } catch {
    return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
      ...options,
      timeZone: 'UTC',
      timeZoneName: 'short',
    }).format(instant)
  }
}
