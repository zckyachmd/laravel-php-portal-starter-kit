import { PageHeader } from '@/components/shared/page-header'
import { useEffect, useState } from 'react'
import { useAuthLanguage } from '@/features/auth'
import { dashboardClock } from '../pages/dashboard-clock'
import { greetingLabel } from '@/lib/local-greeting'
import '../pages/dashboard-clock.css'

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
    <PageHeader
      title={t('Dashboard', 'Dasbor')}
      description={greeting + (name ? ', ' + name : '') + '.'}
      divider={false}
      actionLayout="inline"
      actions={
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
      }
    />
  )
}
