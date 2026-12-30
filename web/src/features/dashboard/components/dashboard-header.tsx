import { useEffect, useState } from 'react'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import {
  dashboardClock,
  defaultDashboardTimezone,
} from '../pages/dashboard-clock'
import { greetingLabel } from '@/lib/local-greeting'
import '../pages/dashboard-clock.css'

export function useDashboardIdentity() {
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const preferences = useAccountPreferences(id)
  const descriptor = useApplicationDescriptor()
  return {
    name: session.user?.name.trim().split(/\s+/, 1)[0] ?? '',
    timezone: descriptor.data?.timezone_locked
      ? descriptor.data.default_timezone
      : (preferences.data?.timezone ??
        descriptor.data?.default_timezone ??
        defaultDashboardTimezone),
  }
}

export function DashboardHeader({
  name,
  timezone,
}: {
  name: string
  timezone: string
}) {
  const { t, language } = useAuthLanguage()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>
    function tick() {
      const instant = new Date()
      setNow(instant)
      timeout = setTimeout(tick, 60_000 - (instant.getTime() % 60_000) + 25)
    }
    tick()
    return () => clearTimeout(timeout)
  }, [])
  const clock = dashboardClock(now, timezone, language)
  const greeting = greetingLabel(clock.hour, language)
  return (
    <header className="portal-dashboard-header">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          {t('Dashboard', 'Dasbor')}
        </h1>
        <p className="mt-1.5 break-words text-sm text-muted-foreground sm:text-[15px]">
          {greeting}
          {name ? ', ' + name : ''}.
        </p>
      </div>
      <div className="portal-dashboard-clock">
        <time
          dateTime={now.toISOString()}
          title={timezone}
          aria-label={clock.time}
          className="text-xl font-semibold tracking-tight tabular-nums text-sidebar-primary sm:text-2xl"
        >
          <span aria-hidden="true">
            {clock.time.slice(0, 2)}
            <span className="portal-dashboard-clock-colon">:</span>
            {clock.time.slice(3)}
          </span>
        </time>
        <span className="text-xs text-muted-foreground">{clock.date}</span>
      </div>
    </header>
  )
}
