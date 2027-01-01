import { useEffect, type ReactNode } from 'react'
import { Ellipsis, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu'
import { useFloatingChat } from '../floating-chat-preference'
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
import {
  selectedChatTeam,
  validateChatSearch,
  validateWorkspaceChatSearch,
} from '../chat-scope-state'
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
  const team =
    search.conversation && !search.team && !application
      ? undefined
      : selectedChatTeam(authorized, search.team)
  const defaultTeamId =
    !application && !search.team && !search.conversation ? team?.id : undefined
  useEffect(() => {
    if (defaultTeamId)
      void navigate({
        to: '/chat',
        search: { team: defaultTeamId },
        replace: true,
      })
  }, [defaultTeamId, navigate])
  const header = (start?: () => void) => (
    <ChatPageHeader
      scope={
        !application && authorized.length > 0 ? (
          <SearchableOptionSelect
            className="w-full sm:w-36"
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
      start={start}
      description={
        !application && team
          ? `${t('Direct messages and team conversations', 'Pesan langsung dan percakapan tim')} · ${team.name}`
          : t('Direct messages', 'Pesan langsung')
      }
    />
  )
  return (
    <div data-chat-page className="min-w-0 space-y-4">
      {!application && list.isPending && session.chat_access?.teams.length ? (
        <>
          {header()}
          <Skeleton className="h-96 w-full" />
        </>
      ) : !application && !team && authorized.length > 0 && !search.team ? (
        <>
          {header()}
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
        </>
      ) : (
        <ChatDirectRuntime
          header={header}
          team={application ? undefined : team?.id}
          scopeLabel={team?.name}
          authorityReady={application ? !search.team : !!team}
          focusConversation={search.conversation}
          focusKind={search.kind}
        />
      )}
    </div>
  )
}

export function WorkspaceChatPage() {
  const { teamId } = useParams({ strict: false })
  const search = useSearch({
    strict: false,
    select: validateWorkspaceChatSearch,
  })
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
        <div data-chat-page className="min-w-0 space-y-4">
          <ChatDirectRuntime
            header={(start) => (
              <ChatPageHeader
                start={start}
                description={
                  membership?.name
                    ? `${t('Direct messages and team conversations', 'Pesan langsung dan percakapan tim')} · ${membership.name}`
                    : t('Team workspace', 'Ruang kerja tim')
                }
              />
            )}
            team={teamId}
            scopeLabel={membership?.name}
            focusConversation={search.conversation}
            focusKind={search.kind}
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

function ChatPageHeader({
  scope,
  start,
  description,
}: {
  scope?: ReactNode
  start?: () => void
  description?: string
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const [floating, setFloating] = useFloatingChat(session.user?.id ?? '')
  return (
    <PageHeader
      title={t('Chat', 'Chat')}
      description={
        description ??
        t(
          'Direct messages, channels and groups.',
          'Pesan langsung, channel, dan grup.',
        )
      }
      actions={
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {scope}
          {start && (
            <Button
              className="min-h-11 flex-1 sm:min-h-10 sm:flex-none"
              onClick={start}
            >
              <Plus aria-hidden="true" />
              {t('New chat', 'Chat baru')}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="size-11 shrink-0 ml-auto sm:ml-0 sm:size-10"
                aria-label={t('Chat preferences', 'Preferensi chat')}
              >
                <Ellipsis aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>
                {t(
                  'Preferences on this browser',
                  'Preferensi pada browser ini',
                )}
              </DropdownMenuLabel>
              <DropdownMenuCheckboxItem
                checked={floating}
                onCheckedChange={setFloating}
              >
                {t('Floating Chat', 'Chat mengambang')}
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      }
    />
  )
}
