import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import { SettingsError } from '@/features/settings/components/settings-error'
import { decodeTeamDirectoryContext } from '@/features/access-management/directory-filter-state'
import { validTeamId } from '@/features/access-management/route-state'
import { TeamDetailPage } from './team-detail-page'
export function TeamDetailRoutePage() {
  const navigate = useNavigate()
  const params = useParams({ strict: false })
  const session = useSessionIdentity()
  const search = useSearch({ from: '/auth-flow/teams/$teamId' })
  if (!validTeamId(params.teamId)) return <SettingsError code={403} />
  return (
    <TeamDetailPage
      teamId={params.teamId}
      activeTab={search.tab}
      onTabChange={(tab, replace) => {
        if (!validTeamId(params.teamId)) return
        void navigate({
          to: '/teams/$teamId',
          params: { teamId: params.teamId },
          search: (previous) => ({ ...previous, tab, member: undefined }),
          replace,
          resetScroll: false,
        })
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
