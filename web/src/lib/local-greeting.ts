export function greetingPeriod(hour: number) {
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
}

export function greetingLabel(
  hour: number,
  language: 'en' | 'id',
  titleCase = false,
) {
  if (language === 'id') {
    return hour < 12
      ? 'Selamat pagi'
      : hour < 15
        ? 'Selamat siang'
        : hour < 18
          ? 'Selamat sore'
          : 'Selamat malam'
  }
  const period = greetingPeriod(hour)
  return (
    'Good ' + (titleCase ? period[0]!.toUpperCase() + period.slice(1) : period)
  )
}

export function signInGreeting(
  name: string | null | undefined,
  now: Date,
  timezone: string,
  language: 'en' | 'id',
): string {
  const firstName = name?.trim().split(/\s+/u, 1)[0]
  if (!firstName) return language === 'id' ? 'Selamat datang!' : 'Welcome!'
  try {
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(now)
        .find((part) => part.type === 'hour')?.value,
    )
    if (!Number.isInteger(hour))
      return language === 'id' ? 'Selamat datang!' : 'Welcome!'
    return greetingLabel(hour, language, true) + ', ' + firstName + '!'
  } catch {
    return language === 'id' ? 'Selamat datang!' : 'Welcome!'
  }
}
