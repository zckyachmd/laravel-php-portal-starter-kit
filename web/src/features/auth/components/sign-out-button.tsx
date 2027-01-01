import { useAuthLanguage } from './auth-language-context'
import { WorkingButton } from './auth-action'
import { useLogout } from './auth-session-context'
export function SignOutButton({
  variant = 'ghost',
  label,
}: {
  label?: string
  variant?: 'ghost' | 'outline'
}) {
  const { t } = useAuthLanguage()
  const signout = useLogout()
  return (
    <WorkingButton
      variant={variant}
      type="button"
      busy={false}
      onClick={signout}
    >
      {label ?? t('Sign out', 'Keluar')}
    </WorkingButton>
  )
}
