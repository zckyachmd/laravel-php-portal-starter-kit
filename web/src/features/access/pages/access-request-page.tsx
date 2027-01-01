import { useSessionIdentity } from '@/features/auth'
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AccessRequestPanel } from '../components/access-request-panel'

export function AccessRequestPage() {
  const session = useSessionIdentity()
  const application = useApplicationDescriptor()
  const preferences = useAccountPreferences(session.user?.id ?? '')
  const timezone =
    (!application.data?.timezone_locked && preferences.data?.timezone) ||
    application.data?.default_timezone ||
    'UTC'
  return <AccessRequestPanel restricted={false} timezone={timezone} />
}
