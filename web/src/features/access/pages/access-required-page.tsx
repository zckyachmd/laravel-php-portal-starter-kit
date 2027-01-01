import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AuthLayout,
  AuthError,
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useAuthOptions,
  useSessionIdentity,
  useSessionRefresh,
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
import { sessionMutation } from '@/services/api/session-mutation'
import { Skeleton } from '@/components/ui/skeleton'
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
      await navigate({ to: '/invitation', search: { invitation: 'continue' } })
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
  const session = useSessionIdentity()
  const refresh = useSessionRefresh()
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const attempted = useRef<string | null>(null)
  const [settled, setSettled] = useState(false)
  const pending = session.default_access_pending === true
  const accountId = session.user?.id ?? ''
  const identity =
    pending && accountId ? accountId + ':' + session.user?.access_revision : ''
  function activate() {
    if (!identity || action.busy) return
    setSettled(false)
    void action.run(
      async () => {
        await sessionMutation(
          '/api/v1/access/default-assignment',
          'POST',
          undefined,
          [204],
        )
        await refresh()
        setSettled(true)
      },
      () => setSettled(true),
    )
  }
  useEffect(() => {
    if (!identity || attempted.current === identity) return
    attempted.current = identity
    activate()
    // One automatic attempt per exact identity; transport failures require manual retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity])
  const descriptor = useApplicationDescriptor()
  const options = useAuthOptions()
  return (
    <AuthLayout gate full>
      {pending && !settled ? (
        <Card className="min-w-0 p-5">
          <div role="status" className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <p className="text-sm text-muted-foreground">
              {t(
                'Checking your configured registration access…',
                'Memeriksa akses pendaftaran yang dikonfigurasi…',
              )}
            </p>
            <Skeleton className="h-10 w-full" />
          </div>
        </Card>
      ) : (
        <>
          {pending && action.error && (
            <Card className="min-w-0 p-4 space-y-3">
              <p className="text-sm font-medium">
                {t(
                  'Default access could not be completed. You can retry or continue with the existing access options.',
                  'Akses default belum dapat diselesaikan. Anda bisa mencoba kembali atau melanjutkan dengan pilihan akses yang ada.',
                )}
              </p>
              <AuthError error={action.error} />
              <WorkingButton
                variant="outline"
                busy={action.busy}
                onClick={activate}
              >
                {t('Retry default access', 'Coba akses default lagi')}
              </WorkingButton>
            </Card>
          )}
          <AccessRequestPanel
            restricted
            timezone={descriptor.data?.default_timezone ?? 'UTC'}
            invitationAction={
              !options.isError &&
              invitationAvailable(options.data) && <CodeEntry />
            }
          />
        </>
      )}
    </AuthLayout>
  )
}
