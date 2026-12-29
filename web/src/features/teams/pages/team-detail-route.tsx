import { useNavigate, useParams } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import {
  validTeamId,
  validUserId,
} from '@/features/access-management/route-state'
import { TeamDetailPage } from './team-detail-page'
export function TeamDetailRoutePage() {
  const navigate = useNavigate()
  const params = useParams({ strict: false })
  const session = useSessionIdentity()
  if (!validTeamId(params.teamId)) return <SettingsError code={403} />
  return (
    <TeamDetailPage
      teamId={params.teamId}
      onBack={
        session.capabilities.includes('teams.view')
          ? () => void navigate({ to: '/teams' })
          : undefined
      }
      onOpenUser={
        session.capabilities.includes('users.view')
          ? (id) => {
              if (validUserId(id))
                void navigate({ to: '/users', search: { user: id } })
            }
          : undefined
      }
    />
  )
}
