import { useNavigate, useSearch } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import {
  validTeamId,
  validUserId,
} from '@/features/access-management/route-state'
import { UsersPage } from './users-page'
export function UsersRoutePage() {
  const navigate = useNavigate()
  const search = useSearch({ strict: false })
  const session = useSessionIdentity()
  return (
    <UsersPage
      selectedUserId={validUserId(search.user) ? search.user : undefined}
      onSelectUser={(id) => {
        if (id === null || validUserId(id))
          void navigate({
            to: '/users',
            search: { user: id ?? undefined },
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
