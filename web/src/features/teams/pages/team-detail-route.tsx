import { validateTeamTabSearch } from '../team-tab-state'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import { decodeTeamDirectoryContext } from '@/features/access-management/directory-filter-state'
import { validTeamId } from '@/features/access-management/route-state'
import { TeamDetailPage } from './team-detail-page'
export function TeamDetailRoutePage() {
  const navigate = useNavigate()
  const params = useParams({ strict: false })
  const session = useSessionIdentity()
  const { value: search, update } = usePageRouteState(validateTeamTabSearch)
  if (!validTeamId(params.teamId)) return <SettingsError code={403} />
  return (
    <TeamDetailPage
      teamId={params.teamId}
      activeTab={search.tab}
      onTabChange={(tab, replace) => {
        if (!validTeamId(params.teamId)) return
        update({ tab, member: undefined }, { replace })
      }}
      onBack={
        session.capabilities.includes('teams.view')
          ? () =>
              void navigate({
                to: '/teams',
                search: decodeTeamDirectoryContext(search),
              })
          : undefined
      }
    />
  )
}
