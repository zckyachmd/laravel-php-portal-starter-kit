import type { UserSummary, UserDetail } from './api/users-client'
export type UserShortcutAction =
  | 'roles'
  | 'activate'
  | 'deactivate'
  | 'revoke'
  | 'reset-totp'
  | 'remove-passkeys'
export function canAssignUserAccess(
  user: Pick<UserSummary, 'id' | 'team_count' | 'email_verified' | 'status'>,
  canAssign: boolean,
  accountId: string,
  capabilities: readonly string[],
) {
  return (
    (canAssign && capabilities.includes('users.assign')) ||
    (user.id !== accountId &&
      user.team_count !== null &&
      user.email_verified &&
      user.status === 'active' &&
      capabilities.includes('teams.view') &&
      capabilities.includes('teams.members.manage') &&
      capabilities.includes('admin.console.enter'))
  )
}

export function canRecoverUserFactor(
  action: 'reset-totp' | 'remove-passkeys',
  user: Pick<
    UserSummary,
    | 'id'
    | 'status'
    | 'email_verified'
    | 'can_reset_totp'
    | 'can_remove_passkeys'
  >,
  accountId: string,
  capabilities: readonly string[],
) {
  return (
    user.id !== accountId &&
    user.status === 'active' &&
    user.email_verified &&
    capabilities.includes('users.view') &&
    capabilities.includes('users.security.recover') &&
    (action === 'reset-totp'
      ? user.can_reset_totp
      : user.can_remove_passkeys) === true
  )
}
/** An available row action is only a hint; revalidate the exact fresh detail. */
export function canRunUserShortcut(
  action: UserShortcutAction,
  detail: UserDetail,
  accountId: string,
  capabilities: readonly string[],
) {
  if (!capabilities.includes('users.view')) return false
  if (action === 'roles')
    return canAssignUserAccess(
      detail.user,
      detail.can_assign,
      accountId,
      capabilities,
    )
  if (action === 'reset-totp' || action === 'remove-passkeys')
    return canRecoverUserFactor(action, detail.user, accountId, capabilities)
  return (
    detail.can_manage &&
    capabilities.includes('users.manage') &&
    (action === 'revoke' ||
      (action === 'activate'
        ? detail.user.status === 'inactive'
        : detail.user.status === 'active'))
  )
}
