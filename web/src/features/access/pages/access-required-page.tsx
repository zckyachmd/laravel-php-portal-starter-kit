import { AuthLayout } from '@/features/auth'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AccessRequestPanel } from '../components/access-request-panel'

export function AccessRequiredPage() {
  const descriptor = useApplicationDescriptor()
  return (
    <AuthLayout gate>
      <AccessRequestPanel
        restricted
        timezone={descriptor.data?.default_timezone ?? 'UTC'}
      />
    </AuthLayout>
  )
}
