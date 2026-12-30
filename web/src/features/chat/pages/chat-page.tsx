import { useParams } from '@tanstack/react-router'
import { PageHeader } from '@/components/shared/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { TeamContextShell } from '@/features/team-workspace/team-context-shell'
import { useWorkspaceList } from '@/features/team-workspace/workspace-queries'
import { eligibleWorkspace } from '@/features/team-workspace/workspace-state'
import { ChatDirectRuntime } from '../components/chat-direct-runtime'

export function ChatPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader
        title={t('Chat', 'Chat')}
        description={t(
          'Private direct conversations.',
          'Percakapan langsung privat.',
        )}
      />
      <ChatDirectRuntime
        authorityReady={session.chat_access?.application === true}
      />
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
