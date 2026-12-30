import { useNavigate, useSearch } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import {
  validTeamId,
  validUserId,
  validateUsersSearch,
} from '@/features/access-management/route-state'
import { UsersPage } from './users-page'
export function UsersRoutePage() {
  const navigate = useNavigate()
  const search = useSearch({ from: '/auth-flow/users' })
  const session = useSessionIdentity()
  return (
    <UsersPage
      requestedTab={search.tab}
      onTabChange={(tab, replace) =>
        void navigate({
          to: '/users',
          search: (old) =>
            validateUsersSearch({ ...old, tab, user: undefined }),
          replace,
          resetScroll: false,
        })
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
        void navigate({
          to: '/users',
          search: (old) => validateUsersSearch({ ...old, ...settings }),
          replace,
          resetScroll: false,
        })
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
        void navigate({
          to: '/users',
          search: (old) => validateUsersSearch({ ...old, ...settings }),
          replace,
          resetScroll: false,
        })
      }
      selectedUserId={validUserId(search.user) ? search.user : undefined}
      onSelectUser={(id) => {
        if (id === null || validUserId(id))
          void navigate({
            to: '/users',
            search: (old) =>
              validateUsersSearch({
                ...old,
                tab: 'users',
                user: id ?? undefined,
              }),
            resetScroll: false,
          })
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
