import { TeamIcon } from '@/components/shared/team-icon'
import { resolveTeamTab, type TeamTab } from '../team-tab-state'
import {
  DirectoryLoadingSkeleton,
  TeamDetailLoadingSkeleton,
} from '@/components/shared/page-loading-skeleton'
import {
  RowActionMenuContent,
  RowActionMenuItem,
} from '@/components/shared/action-menu'
import { useNavigate } from '@tanstack/react-router'
import { canViewTeamRoles } from '@/features/access-management/route-state'
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronLeft,
  ArrowUpRight,
  Pencil,
  Archive,
  ArchiveRestore,
  Ellipsis,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuSeparator,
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
import { LogsPanel } from '@/features/operations/pages/logs-page'
import {
  getOperationsAccess,
  operationsKey,
} from '@/features/operations/api/operations-client'
import { TeamStatus } from './teams-page'
export function TeamDetailPage({
  teamId,
  onBack,
  activeTab,
  onTabChange,
  renderInvitations,
  renderRequests,
}: {
  teamId: string
  onBack?: () => void
  activeTab?: TeamTab
  onTabChange: (tab: TeamTab, replace: boolean) => void
  renderInvitations?: (team: TeamDetail) => ReactNode
  renderRequests?: (team: TeamDetail) => ReactNode
}) {
  const { t } = useAuthLanguage()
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
      fallback={
        <TeamDetailLoadingSkeleton
          label={t('Loading team', 'Memuat tim')}
          tab={activeTab}
          hasBack={!!onBack}
        />
      }
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {query.data && (
        <TeamDetailContent
          key={teamId}
          team={query.data}
          accountId={accountId}
          onBack={onBack}
          activeTab={activeTab}
          onTabChange={onTabChange}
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
  activeTab,
  onTabChange,
  renderInvitations,
  renderRequests,
  onSaved,
}: {
  team: TeamDetail
  accountId: string
  onBack?: () => void
  activeTab?: TeamTab
  onTabChange: (tab: TeamTab, replace: boolean) => void
  renderInvitations?: (team: TeamDetail) => ReactNode
  renderRequests?: (team: TeamDetail) => ReactNode
  onSaved: () => Promise<void>
}) {
  const { t } = useAuthLanguage(),
    [action, setAction] = useState<'edit' | 'archive' | 'restore' | null>(null)
  const caps = team.capabilities
  const session = useSessionIdentity()
  const navigate = useNavigate()
  const rolesShortcut =
    caps.view_roles && canViewTeamRoles(session.capabilities)
  const opsScope = {
    teamId: team.id,
    teamName: team.name,
    context: 'console' as const,
  }
  const opsAccess = useQuery({
    queryKey: [...operationsKey(accountId, opsScope), 'access'],
    queryFn: ({ signal }) => getOperationsAccess(opsScope, signal),
    enabled: caps.view_activity || caps.view_audit,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const ops = opsAccess.isSuccess ? opsAccess.data : undefined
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
              <AccessLoadState
                loading={opsAccess.isPending}
                error={opsAccess.error}
                onRetry={() => void opsAccess.refetch()}
                fallback={
                  <DirectoryLoadingSkeleton
                    label={t('Loading history', 'Memuat riwayat')}
                    variant="logs-activity"
                    scoped
                    filters={2}
                  />
                }
              >
                <LogsPanel
                  kind="activity"
                  scope={opsScope}
                  detailAllowed={ops?.can_activity_detail === true}
                  scopedOptions={ops?.log_options.activity ?? undefined}
                />
              </AccessLoadState>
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
              <AccessLoadState
                loading={opsAccess.isPending}
                error={opsAccess.error}
                onRetry={() => void opsAccess.refetch()}
                fallback={
                  <DirectoryLoadingSkeleton
                    label={t('Loading history', 'Memuat riwayat')}
                    variant="logs-audit"
                    scoped
                    filters={2}
                  />
                }
              >
                <LogsPanel
                  kind="audit"
                  scope={opsScope}
                  detailAllowed={ops?.can_audit_detail === true}
                  scopedOptions={ops?.log_options.audit ?? undefined}
                />
              </AccessLoadState>
            ),
          },
        ]
      : []),
  ]
  const selected = resolveTeamTab(
    activeTab,
    tabList.map((tab) => tab.id),
  ) as TeamTab | undefined
  useEffect(() => {
    if (activeTab === 'roles' && rolesShortcut) {
      void navigate({
        to: '/roles',
        search: { tab: 'team', team: team.id },
        replace: true,
      })
      return
    }
    if (selected && selected !== activeTab) onTabChange(selected, true)
  }, [activeTab, selected, onTabChange, rolesShortcut, navigate, team.id])
  const close = () => setAction(null)
  const saved = async () => {
    close()
    await onSaved()
  }
  return (
    <main className="min-w-0 space-y-4">
      <AccessPageHeader
        title={team.name}
        titleIcon={
          <TeamIcon name={team.name} icon={team.icon} className="size-11" />
        }
        description={team.description ?? undefined}
        back={
          onBack && (
            <Button
              variant="text"
              className="-ml-2.5 min-h-11 px-2.5"
              onClick={onBack}
            >
              <ChevronLeft aria-hidden />
              {t('Back to teams', 'Kembali ke tim')}
            </Button>
          )
        }
        stats={
          <span className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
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
          </span>
        }
        actions={
          caps.manage || rolesShortcut ? (
            <>
              {caps.manage && (
                <Button
                  className="min-h-11 whitespace-nowrap"
                  variant="outline"
                  onClick={() => setAction(team.active ? 'edit' : 'restore')}
                >
                  {team.active ? (
                    <Pencil aria-hidden />
                  ) : (
                    <ArchiveRestore aria-hidden />
                  )}
                  {team.active
                    ? t('Edit team', 'Edit tim')
                    : t('Restore team', 'Pulihkan tim')}
                </Button>
              )}
              {(rolesShortcut || (caps.manage && team.active)) && (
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
                    {rolesShortcut && (
                      <RowActionMenuItem
                        label={t('Manage team roles', 'Kelola peran tim')}
                        className="min-h-11 gap-2"
                        onSelect={() =>
                          void navigate({
                            to: '/roles',
                            search: { tab: 'team', team: team.id },
                          })
                        }
                      >
                        <ArrowUpRight aria-hidden />
                      </RowActionMenuItem>
                    )}
                    {rolesShortcut && caps.manage && team.active && (
                      <DropdownMenuSeparator />
                    )}
                    {caps.manage && team.active && (
                      <RowActionMenuItem
                        label={t('Archive team', 'Arsipkan tim')}
                        className="min-h-11 gap-2"
                        variant="destructive"
                        onSelect={() => setAction('archive')}
                      >
                        <Archive aria-hidden />
                      </RowActionMenuItem>
                    )}
                  </RowActionMenuContent>
                </DropdownMenu>
              )}
            </>
          ) : undefined
        }
      />
      {selected && (
        <Tabs
          value={selected}
          onValueChange={(tab) => {
            if (tabList.some((item) => item.id === tab))
              onTabChange(tab as TeamTab, false)
          }}
        >
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="min-h-11 w-max min-w-full justify-start lg:min-w-0"
            >
              {tabList.map((tab) => (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  className="min-h-11 px-3 whitespace-nowrap group-data-horizontal/tabs:after:bottom-0"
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
          target={{ label: t('Target team', 'Tim target'), name: team.name }}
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
