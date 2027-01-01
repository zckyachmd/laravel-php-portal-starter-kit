import { useAuthLanguage } from '@/features/auth'
import { TeamStateFlow } from '@/features/teams/components/team-state-flow'
import {
  revokeUserSessions,
  updateUserStatus,
  type UserDetail,
} from '../api/users-client'
import type { UserShortcutAction } from '../user-action-availability'
import { UserSecurityRecoveryFlow } from './user-security-recovery-flow'
import { UserAccessAssignFlow } from './user-access-assign-flow'

export function UserActionFlow({
  action,
  accountId,
  authorityReady,
  detail,
  onClose,
  onSaved,
}: {
  action: UserShortcutAction
  accountId: string
  authorityReady: boolean
  detail: UserDetail
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const { t } = useAuthLanguage()
  const user = detail.user
  if (action === 'roles') {
    return (
      <UserAccessAssignFlow
        accountId={accountId}
        authorityReady={authorityReady}
        detail={detail}
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  }
  if (action === 'reset-totp' || action === 'remove-passkeys') {
    return (
      <UserSecurityRecoveryFlow
        action={action}
        detail={detail}
        authorityReady={authorityReady}
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  }
  return (
    <TeamStateFlow
      accountId={accountId}
      authorityReady={authorityReady}
      title={
        action === 'revoke'
          ? t('Revoke sessions', 'Cabut sesi')
          : action === 'activate'
            ? t('Activate account', 'Aktifkan akun')
            : t('Deactivate account', 'Nonaktifkan akun')
      }
      description={
        action === 'revoke'
          ? t(
              'Sign this account out of its current sessions.',
              'Keluarkan akun ini dari sesinya saat ini.',
            )
          : action === 'activate'
            ? t(
                'Restore access eligibility. Existing roles still determine permissions.',
                'Pulihkan kelayakan akses. Peran yang ada tetap menentukan izin.',
              )
            : t(
                'Prevent sign-in and revoke current sessions.',
                'Cegah proses masuk dan cabut sesi saat ini.',
              )
      }
      target={{
        label: t('Target account', 'Akun target'),
        name: user.name,
        account: { secondary: user.email, verified: user.email_verified },
      }}
      destructive={action !== 'activate'}
      onClose={onClose}
      onCommit={(reason) =>
        action === 'revoke'
          ? revokeUserSessions(user.id, {
              version: user.access_revision,
              reason,
            })
          : updateUserStatus(user.id, {
              version: user.access_revision,
              active: action === 'activate',
              reason,
            })
      }
      onSaved={onSaved}
    />
  )
}
