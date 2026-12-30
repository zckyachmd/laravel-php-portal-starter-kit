import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useNavigate } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import {
  validTeamId,
  validUserId,
  validateUsersSearch,
} from '@/features/access-management/route-state'
import { UsersPage } from './users-page'
export function UsersRoutePage() {
  const navigate = useNavigate()
  const { value: search, update } = usePageRouteState(validateUsersSearch)
  const session = useSessionIdentity()
  return (
    <UsersPage
      requestedTab={search.tab}
      onTabChange={(tab, replace) =>
        update({ tab, user: undefined }, { replace })
      }
      invitationSettings={{
        inviteTeam: search.inviteTeam,
        inviteColumns: search.inviteColumns,
        inviteQ: search.inviteQ,
        inviteStatus: search.inviteStatus,
        inviteSort: search.inviteSort,
        inviteDirection: search.inviteDirection,
        invitePage: search.invitePage,
      }}
      onInvitationSettingsChange={(settings, replace = false) =>
        update(settings, { replace })
      }
      directorySettings={{
        userQ: search.userQ,
        userStatus: search.userStatus,
        userRole: search.userRole,
        userSort: search.userSort,
        userDirection: search.userDirection,
        userPage: search.userPage,
        userSize: search.userSize,
        userColumns: search.userColumns,
      }}
      onDirectorySettingsChange={(settings, replace = false) =>
        update(settings, { replace })
      }
      selectedUserId={validUserId(search.user) ? search.user : undefined}
      onSelectUser={(id) => {
        if (id === null || validUserId(id))
          update({ tab: 'users', user: id ?? undefined })
      }}
      onOpenTeam={
        session.capabilities.includes('teams.view')
          ? (id) => {
              if (validTeamId(id))
                void navigate({ to: '/teams/$teamId', params: { teamId: id } })
            }
          : undefined
      }
    />
  )
}
