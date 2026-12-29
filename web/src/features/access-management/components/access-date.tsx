import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
export function useAccessDate() {
  const { language } = useAuthLanguage(),
    session = useSessionIdentity()
  const preferences = useAccountPreferences(session.user?.id ?? ''),
    descriptor = useApplicationDescriptor()
  const zone = descriptor.data?.timezone_locked
    ? descriptor.data.default_timezone
    : (preferences.data?.timezone ?? descriptor.data?.default_timezone)
  return (value: string | null | undefined) => {
    if (!value || !zone) return '—'
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return '—'
    try {
      return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: zone,
      }).format(date)
    } catch {
      return '—'
    }
  }
}
