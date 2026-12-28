import { useAuthLanguage } from './auth-language-context'
import { AuthError, WorkingButton } from './auth-action'
import { useAuthAction } from './auth-action-state'
import { useSessionRefresh } from '../api/use-auth-session'
import { logout } from '../api/auth-client'
export function SignOutButton({
  variant = 'ghost',
  label,
}: {
  label?: string
  variant?: 'ghost' | 'outline'
}) {
  const { t } = useAuthLanguage()
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  return (
    <div className="space-y-2">
      <WorkingButton
        variant={variant}
        type="button"
        busy={action.busy}
        onClick={() =>
          void action.run(async () => {
            await logout()
            await refresh()
          })
        }
      >
        {label ?? t('Sign out', 'Keluar')}
      </WorkingButton>
      <AuthError error={action.error} />
    </div>
  )
}
