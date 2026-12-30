import { useEffect } from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { PageHeader } from '@/components/shared/page-header'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { eligibleChatWorkspaces } from '@/components/shared/addon-navigation'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import {
  consoleWorkspaceOptions,
  eligibleWorkspace,
} from '@/features/team-workspace/workspace-state'
import { selectedChatTeam, validateChatSearch } from '../chat-scope-state'
import { ChatDirectRuntime } from '../components/chat-direct-runtime'

export function ChatPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  const navigate = useNavigate({ from: '/chat' })
  const search = useSearch({ strict: false, select: validateChatSearch })
  const list = useWorkspaceList(true)
  const application = session.chat_access?.application === true
  const authorized = eligibleChatWorkspaces(
    consoleWorkspaceOptions(list),
    session.chat_access?.teams,
  )
  const team = selectedChatTeam(authorized, search.team)
  const defaultTeamId = !application && !search.team ? team?.id : undefined
  useEffect(() => {
    if (defaultTeamId)
      void navigate({
        to: '/chat',
        search: { team: defaultTeamId },
        replace: true,
      })
  }, [defaultTeamId, navigate])
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader
        title={t('Chat', 'Chat')}
        description={t(
          'Private direct conversations.',
          'Percakapan langsung privat.',
        )}
        actions={
          !application && authorized.length > 0 ? (
            <SearchableOptionSelect
              className="w-full sm:w-64"
              label={t('Chat team', 'Tim chat')}
              value={team?.id ?? ''}
              options={authorized.map((entry) => ({
                value: entry.id,
                label: entry.name,
              }))}
              onChange={(id) => {
                if (authorized.some((entry) => entry.id === id))
                  void navigate({ to: '/chat', search: { team: id } })
              }}
              allowClear={false}
              responsiveSheet
              hideLabel
            />
          ) : undefined
        }
      />
      {!application && list.isPending && session.chat_access?.teams.length ? (
        <Skeleton className="h-96 w-full" />
      ) : !application && !team && authorized.length > 0 && !search.team ? (
        <Card className="min-h-80 place-content-center items-center gap-2 p-6 text-center">
          <h2 className="text-base font-semibold">
            {t('Choose a team', 'Pilih tim')}
          </h2>
          <p className="max-w-72 text-sm text-muted-foreground">
            {t(
              'Select a team above to open its conversations.',
              'Pilih tim di atas untuk membuka percakapannya.',
            )}
          </p>
        </Card>
      ) : (
        <ChatDirectRuntime
          team={application ? undefined : team?.id}
          scopeLabel={team?.name}
          authorityReady={application ? !search.team : !!team}
        />
      )}
    </div>
  )
}

export function WorkspaceChatPage() {
  const { teamId } = useParams({ strict: false })
  const session = useSessionIdentity(),
    { t } = useAuthLanguage(),
    list = useWorkspaceList()
  const membership =
    !list.isError && list.data
      ? eligibleWorkspace(list.data, teamId)
      : undefined
  return (
    <TeamContextShell
      membership={membership}
      teams={!list.isError ? (list.data ?? []) : []}
    >
      {list.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="min-w-0 space-y-4">
          <PageHeader
            title={t('Chat', 'Chat')}
            description={
              membership?.name ?? t('Team workspace', 'Ruang kerja tim')
            }
          />
          <ChatDirectRuntime
            team={teamId}
            scopeLabel={membership?.name}
            authorityReady={
              !!membership &&
              !!teamId &&
              session.chat_access?.teams.includes(teamId) === true
            }
          />
        </div>
      )}
    </TeamContextShell>
  )
}
