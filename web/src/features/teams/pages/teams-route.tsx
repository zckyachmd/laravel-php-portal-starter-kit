import { useNavigate } from '@tanstack/react-router'
import { validTeamId } from '@/features/access-management/route-state'
import { TeamsPage } from './teams-page'
export function TeamsRoutePage() {
  const navigate = useNavigate()
  return (
    <TeamsPage
      onOpenTeam={(id) => {
        if (validTeamId(id))
          void navigate({ to: '/teams/$teamId', params: { teamId: id } })
      }}
    />
  )
}
