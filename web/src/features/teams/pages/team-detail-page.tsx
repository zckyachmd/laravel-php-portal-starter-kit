import {
  RowActionMenuContent,
  RowActionMenuItem,
} from '@/components/shared/action-menu'
import { useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronLeft,
  Pencil,
  Archive,
  ArchiveRestore,
  Ellipsis,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AccessLoadState,
  AccessPageHeader,
  AccessStats,
} from '@/features/access-management/components/access-presentation'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { AccessRequestsPanel } from '@/features/access-management/components/access-requests-panel'
import { InvitationsPanel } from '@/features/access-management/components/invitations-panel'
import { getRequestRoles } from '@/features/access-management/api/admission-client'
import { getTeam, setTeamState, type TeamDetail } from '../api/teams-client'
import { TeamEditFlow } from '../components/team-edit-flow'
import { TeamStateFlow } from '../components/team-state-flow'
import { TeamMembersPanel } from '../components/team-members-panel'
import { TeamRolesPanel } from '../components/team-roles-panel'
import { TeamHistoryPanel } from '../components/team-history-panel'
import { TeamStatus } from './teams-page'
export function TeamDetailPage({
  teamId,
  onBack,
  onOpenUser,
  renderInvitations,
  renderRequests,
}: {
  teamId: string
  onBack?: () => void
  onOpenUser?: (id: string) => void
  renderInvitations?: (team: TeamDetail) => ReactNode
  renderRequests?: (team: TeamDetail) => ReactNode
}) {
  const session = useSessionIdentity(),
    client = useQueryClient(),
    accountId = session.user?.id ?? ''
  const query = useQuery({
    queryKey: ['team-admin', accountId, teamId, 'detail'],
    queryFn: ({ signal }) => getTeam(teamId, signal),
    enabled: session.state === 'authenticated',
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  if (session.state !== 'authenticated') return null
  return (
    <AccessLoadState
      loading={query.isPending}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {query.data && (
        <TeamDetailContent
          key={teamId}
          team={query.data}
          accountId={accountId}
          onBack={onBack}
          onOpenUser={onOpenUser}
          renderInvitations={renderInvitations}
          renderRequests={renderRequests}
          onSaved={async () => {
            await client.invalidateQueries({
              queryKey: ['team-admin', accountId],
            })
          }}
        />
      )}
    </AccessLoadState>
  )
}
function TeamDetailContent({
  team,
  accountId,
  onBack,
  onOpenUser,
  renderInvitations,
  renderRequests,
  onSaved,
}: {
  team: TeamDetail
  accountId: string
  onBack?: () => void
  onOpenUser?: (id: string) => void
  renderInvitations?: (team: TeamDetail) => ReactNode
  renderRequests?: (team: TeamDetail) => ReactNode
  onSaved: () => Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [action, setAction] = useState<'edit' | 'archive' | 'restore' | null>(null),
    [selectedTab, setSelectedTab] = useState('members')
  const caps = team.capabilities
  const tabList = [
    ...(caps.view_members
      ? [
          {
            id: 'members',
            label: t('Members', 'Anggota'),
            body: (
              <TeamMembersPanel
                accountId={accountId}
                team={team}
                onSaved={onSaved}
                onOpenUser={onOpenUser}
              />
            ),
          },
        ]
      : []),
    ...(caps.view_roles
      ? [
          {
            id: 'roles',
            label: t('Team roles', 'Peran tim'),
            body: (
              <TeamRolesPanel
                accountId={accountId}
                team={team}
                onSaved={onSaved}
              />
            ),
          },
        ]
      : []),
    ...(caps.manage_invitations || caps.manage_join_codes
      ? [
          {
            id: 'invitations',
            label: t('Invitations', 'Undangan'),
            body: renderInvitations ? (
              renderInvitations(team)
            ) : (
              <InvitationsPanel
                teamId={team.id}
                teamName={team.name}
                canPersonalInvitations={caps.manage_invitations}
                canJoinCodes={caps.manage_join_codes}
              />
            ),
          },
        ]
      : []),
    ...(caps.manage_requests
      ? [
          {
            id: 'requests',
            label: t('Access requests', 'Permintaan akses'),
            body: renderRequests ? (
              renderRequests(team)
            ) : (
              <AccessRequestsPanel
                teamId={team.id}
                loadRoles={getRequestRoles}
              />
            ),
          },
        ]
      : []),
    ...(caps.view_activity
      ? [
          {
            id: 'activity',
            label: t('Activity', 'Aktivitas'),
            body: (
              <TeamHistoryPanel
                accountId={accountId}
                teamId={team.id}
                kind="activity"
              />
            ),
          },
        ]
      : []),
    ...(caps.view_audit
      ? [
          {
            id: 'audit',
            label: t('Audit', 'Audit'),
            body: (
              <TeamHistoryPanel
                accountId={accountId}
                teamId={team.id}
                kind="audit"
              />
            ),
          },
        ]
      : []),
  ]
  const selected = tabList.some((tab) => tab.id === selectedTab)
    ? selectedTab
    : tabList[0]?.id
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
  }
  return (
    <main className="min-w-0 space-y-5">
      <AccessPageHeader
        title={team.name}
        description={team.description ?? undefined}
        back={
          onBack && (
            <Button
              variant="ghost"
              className="-ml-2.5 min-h-11 px-2.5"
              onClick={onBack}
            >
              <ChevronLeft aria-hidden />
              {t('Back to teams', 'Kembali ke tim')}
            </Button>
          )
        }
        stats={
          <>
            <TeamStatus active={team.active} />
            {team.members !== null && team.effective_admins !== null && (
              <AccessStats
                items={[
                  { count: team.members, label: t('members', 'anggota') },
                  {
                    count: team.effective_admins,
                    label: t('effective admins', 'admin efektif'),
                  },
                ]}
              />
            )}
          </>
        }
        actions={
          caps.manage && (
            <>
              {team.active && (
                <Button
                  className="min-h-11 whitespace-nowrap"
                  variant="outline"
                  onClick={() => setAction('edit')}
                >
                  <Pencil aria-hidden />
                  {t('Edit team', 'Edit tim')}
                </Button>
              )}
              {team.active ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-11 shrink-0"
                      aria-label={t('Team actions', 'Tindakan tim')}
                    >
                      <Ellipsis aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <RowActionMenuContent>
                    <RowActionMenuItem
                      label={t('Archive team', 'Arsipkan tim')}
                      className="min-h-11 gap-2"
                      variant="destructive"
                      onSelect={() => setAction('archive')}
                    >
                      <Archive aria-hidden />
                    </RowActionMenuItem>
                  </RowActionMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  className="min-h-11 whitespace-nowrap"
                  variant="outline"
                  onClick={() => setAction('restore')}
                >
                  <ArchiveRestore aria-hidden />
                  {t('Restore team', 'Pulihkan tim')}
                </Button>
              )}
            </>
          )
        }
      />
      {selected && (
        <Tabs value={selected} onValueChange={setSelectedTab}>
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList variant="line" className="min-h-11 justify-start">
              {tabList.map((tab) => (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  className="min-h-11 px-3 whitespace-nowrap"
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {tabList.map((tab) => (
            <TabsContent key={tab.id} value={tab.id} className="mt-3 min-w-0">
              {tab.body}
            </TabsContent>
          ))}
        </Tabs>
      )}
      {action === 'edit' && caps.manage && team.active && (
        <TeamEditFlow
          accountId={accountId}
          team={team}
          onClose={close}
          onSaved={saved}
        />
      )}
      {(action === 'archive' || action === 'restore') && caps.manage && (
        <TeamStateFlow
          accountId={accountId}
          title={
            action === 'archive'
              ? t('Archive team', 'Arsipkan tim')
              : t('Restore team', 'Pulihkan tim')
          }
          description={
            action === 'archive'
              ? t(
                  'Team members lose access to this workspace while it is archived.',
                  'Anggota kehilangan akses ke ruang kerja ini selama diarsipkan.',
                )
              : t(
                  'Restore the workspace if its membership is still eligible.',
                  'Pulihkan ruang kerja jika keanggotaannya masih memenuhi syarat.',
                )
          }
          target={team.name}
          destructive={action === 'archive'}
          onClose={close}
          onCommit={(reason) =>
            setTeamState(team.id, action, { version: team.version, reason })
          }
          onSaved={saved}
        />
      )}
    </main>
  )
}
