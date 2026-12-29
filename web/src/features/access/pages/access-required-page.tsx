import { useState, type FormEvent } from 'react'
import {
  AuthLayout,
  AuthError,
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
} from '@/features/auth'
import { useNavigate } from '@tanstack/react-router'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import {
  invitationAvailable,
  prepareInvitation,
} from '@/features/invitations/api/invitation-client'
import { validInvitationCode } from '@/features/invitations/api/invitation-link'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AccessRequestPanel } from '../components/access-request-panel'

function CodeEntry() {
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  const action = useAuthAction()
  const [code, setCode] = useState('')
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!validInvitationCode(code) || action.busy) return
    const value = code
    setCode('')
    void action.run(async () => {
      await prepareInvitation(value)
      await navigate({ to: '/invitation' })
    })
  }
  return (
    <Card className="min-w-0 gap-2 py-4 shadow-sm">
      <CardHeader className="px-4 pb-0">
        <CardTitle className="text-base">
          {t(
            'Use an invitation or join code',
            'Gunakan undangan atau kode bergabung',
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4">
        <form className="space-y-2" onSubmit={submit}>
          <Label htmlFor="access-invitation-code">{t('Code', 'Kode')}</Label>
          <Input
            id="access-invitation-code"
            type="password"
            value={code}
            placeholder={t('Enter invitation code', 'Masukkan kode undangan')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            disabled={action.busy}
            onChange={(event) => {
              setCode(event.target.value.trim())
              action.clear()
            }}
          />
          <AuthError error={action.error} />
          <WorkingButton
            type="submit"
            busy={action.busy}
            disabled={!validInvitationCode(code) || action.busy}
            className="min-h-11"
          >
            {t('Continue', 'Lanjutkan')}
          </WorkingButton>
        </form>
      </CardContent>
    </Card>
  )
}
export function AccessRequiredPage() {
  const descriptor = useApplicationDescriptor()
  const options = useAuthOptions()
  return (
    <AuthLayout gate full>
      <AccessRequestPanel
        restricted
        timezone={descriptor.data?.default_timezone ?? 'UTC'}
        invitationAction={
          !options.isError && invitationAvailable(options.data) && <CodeEntry />
        }
      />
    </AuthLayout>
  )
}
