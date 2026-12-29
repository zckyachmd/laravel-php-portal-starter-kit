import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'

export function WorkspaceRoutePending() {
  const { t } = useAuthLanguage()
  return (
    <PortalSessionPending
      label={t('Checking workspace access', 'Memeriksa akses ruang kerja')}
    />
  )
}
