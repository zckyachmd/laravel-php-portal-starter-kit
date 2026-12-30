import { useNavigate, useSearch } from '@tanstack/react-router'
import { encodeTeamDirectoryContext } from '@/features/access-management/directory-filter-state'
import { validTeamId } from '@/features/access-management/route-state'
import { TeamsPage } from './teams-page'
export function TeamsRoutePage() {
  const navigate = useNavigate()
  const search = useSearch({ from: '/auth-flow/teams' })
  return (
    <TeamsPage
      onOpenTeam={(id) => {
        if (validTeamId(id))
          void navigate({
            to: '/teams/$teamId',
            params: { teamId: id },
            search: encodeTeamDirectoryContext(search),
          })
      }}
    />
  )
}
