import { useNavigate, useSearch } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import {
  validTeamId,
  validUserId,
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
          search: { tab },
          replace,
          resetScroll: false,
        })
      }
      selectedUserId={validUserId(search.user) ? search.user : undefined}
      onSelectUser={(id) => {
        if (id === null || validUserId(id))
          void navigate({
            to: '/users',
            search: { tab: 'users', user: id ?? undefined },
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
