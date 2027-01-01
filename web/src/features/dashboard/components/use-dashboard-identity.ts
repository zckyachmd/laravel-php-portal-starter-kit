import { useSessionIdentity } from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { defaultDashboardTimezone } from '../pages/dashboard-clock'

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
