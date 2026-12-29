import { useEffect, useState } from 'react'
import { useSessionIdentity } from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { dayInZone } from '../operations-format'

export function useOperationsTimezone() {
  const id = useSessionIdentity().user?.id ?? ''
  const prefs = useAccountPreferences(id),
    app = useApplicationDescriptor()
  const timezone =
    app.isSuccess && !app.isError && app.data.timezone_locked
      ? app.data.default_timezone
      : app.isSuccess && prefs.isSuccess && !prefs.isError
        ? prefs.data.timezone
        : undefined
  return {
    timezone,
    error: app.error ?? (app.data?.timezone_locked ? null : prefs.error),
    retry: () => {
      void app.refetch()
      void prefs.refetch()
    },
  }
}

/** Keep calendar validation and reset defaults stable through midnight and foreground resumes. */
export function useOperationsDay(timezone: string): string {
  const [day, setDay] = useState(() => dayInZone(new Date(), timezone))
  useEffect(() => {
    const refresh = () => setDay(dayInZone(new Date(), timezone))
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [timezone])
  return day
}
