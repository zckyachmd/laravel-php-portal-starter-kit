import type { UserSummary } from './api/users-client'
export type UserShortcutAction = 'roles' | 'activate' | 'deactivate' | 'revoke'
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
