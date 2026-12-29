import { AuthLayout, useAuthLanguage, useAuthOptions } from '@/features/auth'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { invitationAvailable } from '@/features/invitations/api/invitation-client'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AccessRequestPanel } from '../components/access-request-panel'

export function AccessRequiredPage() {
  const descriptor = useApplicationDescriptor()
  const options = useAuthOptions()
  const { t } = useAuthLanguage()
  return (
    <AuthLayout gate full>
      <AccessRequestPanel
        restricted
        timezone={descriptor.data?.default_timezone ?? 'UTC'}
        invitationAction={
          !options.isError &&
          invitationAvailable(options.data) && (
            <Button asChild variant="outline" className="min-h-11 w-full">
              <Link to="/invitation">
                {t('Enter invitation code', 'Masukkan kode undangan')}
              </Link>
            </Button>
          )
        }
      />
    </AuthLayout>
  )
}
