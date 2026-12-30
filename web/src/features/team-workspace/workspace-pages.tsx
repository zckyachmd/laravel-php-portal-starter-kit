import { TeamIcon, TeamGlyph } from '@/components/shared/team-icon'
import { usePageRouteState } from '@/hooks/use-page-route-state'
import {
  resolveTeamTab,
  validateTeamTabSearch,
} from '@/features/teams/team-tab-state'
import { useCallback, useEffect, useState, lazy, Suspense } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Navigate,
  useLoaderData,
  useNavigate,
  useParams,
} from '@tanstack/react-router'
import {
  ChevronRight,
  Check,
  ShieldCheck,
  UsersRound,
  ScrollText,
  History,
  ChartNoAxesCombined,
  ListChecks,
  MailPlus,
} from 'lucide-react'
import {
  AuthLayout,
  AuthHeading,
  AuthError,
  SignOutButton,
  WorkingButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardAction,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import {
  DirectoryLoadingSkeleton,
  AnalyticsLoadingSkeleton,
} from '@/components/shared/page-loading-skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { getTeam, type TeamDetail } from '@/features/teams/api/teams-client'
import { TeamMembersPanel } from '@/features/teams/components/team-members-panel'
import {
  getOperationsAccess,
  operationsKey,
} from '@/features/operations/api/operations-client'
import { AccessRequestsPanel } from '@/features/access-management/components/access-requests-panel'
import { InvitationsPanel } from '@/features/access-management/components/invitations-panel'
import { getRequestRoles } from '@/features/access-management/api/admission-client'
import { ApiHttpError } from '@/services/api/client'
import { eligibleWorkspace, type WorkspaceMembership } from './workspace-state'
import { useWorkspaceList } from './workspace-queries'
import { TeamContextShell } from './team-context-shell'
import { TeamDashboardContent } from '@/features/dashboard/components/team-dashboard-content'
import {
  workspacePreparation,
  workspaceDetailKey,
} from './route-read-preparation'
import {
  matchesPreparedRead,
  preparedReadFreshness,
  type PreparedRead,
} from './prepared-read.ts'
import { contextSwitchTracker } from './context-switch-feedback'
import { notifyPortal } from '@/components/shared/notify-portal'
const ScopedLogs = lazy(() =>
  import('@/features/operations/pages/logs-page').then((m) => ({
    default: m.LogsPanel,
  })),
)
const ScopedAnalytics = lazy(() =>
  import('@/features/operations/pages/analytics-page').then((m) => ({
    default: m.AnalyticsPanel,
  })),
)

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  )
}

function WorkspaceLoading() {
  const { t } = useAuthLanguage()
  return (
    <PortalSessionPending
      label={t('Checking workspace access', 'Memeriksa akses ruang kerja')}
    />
  )
}

function VerifiedIdentity() {
  const { t } = useAuthLanguage()
  const user = useSessionIdentity().user
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-lg border bg-muted/25 p-3">
      <span className="portal-team-mark !size-10 !rounded-full">
        {initials(user?.name ?? '')}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">{user?.name}</p>
        <p className="text-xs text-muted-foreground">
          {t('Account identity', 'Identitas akun')}
        </p>
      </div>
      <Badge
        variant="outline"
        className="shrink-0 border-emerald-600/35 text-emerald-700 dark:text-emerald-300"
      >
        <Check aria-hidden />
        {t('Verified', 'Terverifikasi')}
      </Badge>
    </div>
  )
}

function WorkspaceUnavailable({
  error,
  alternatives = false,
}: {
  error?: unknown
  alternatives?: boolean
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const refresh = useSessionRefresh()
  const navigate = useNavigate()
  const action = useAuthAction()
  const denied =
    !error ||
    (error instanceof ApiHttpError && [403, 404].includes(error.status))
  const check = () =>
    void action.run(async () => {
      const next = await refresh()
      if (next.state === 'team_workspace' || next.state === 'authenticated')
        await navigate({ to: '/workspace', replace: true })
    })
  return (
    <AuthLayout gate full hideHelp hidePreferences>
      <main className="flex flex-1 items-center justify-center px-4">
        <PortalErrorPanel
          code={denied ? 'access' : 500}
          codeLabel={
            denied
              ? t('Workspace access', 'Akses ruang kerja')
              : t('Error', 'Kesalahan')
          }
          standalone
          title={t('Workspace unavailable', 'Ruang kerja tidak tersedia')}
          description={
            denied
              ? t(
                  'Your current account cannot open this workspace. Check your access again or contact your administrator.',
                  'Akun Anda tidak dapat membuka ruang kerja ini. Periksa kembali akses atau hubungi administrator.',
                )
              : t(
                  'We could not check your workspace access. Try again before continuing.',
                  'Akses ruang kerja belum dapat diperiksa. Coba lagi sebelum melanjutkan.',
                )
          }
          actions={
            <>
              {!denied && <AuthError error={error} />}
              <AuthError error={action.error} />
              <WorkingButton
                className="w-full min-h-11"
                busy={action.busy}
                onClick={check}
              >
                {t('Check access again', 'Periksa akses kembali')}
              </WorkingButton>
              {alternatives && (
                <Button
                  className="w-full min-h-11"
                  variant="outline"
                  onClick={() =>
                    void navigate({ to: '/workspace', replace: true })
                  }
                >
                  {t('Choose workspace', 'Pilih ruang kerja')}
                </Button>
              )}
              {session.state === 'authenticated' && (
                <Button
                  className="w-full min-h-11"
                  variant="outline"
                  onClick={() => void navigate({ to: '/dashboard' })}
                >
                  {t('Return to App Console', 'Kembali ke Konsol Aplikasi')}
                </Button>
              )}
              <SignOutButton variant="outline" />
            </>
          }
        />
      </main>
    </AuthLayout>
  )
}

function membershipLabel(
  team: WorkspaceMembership,
  t: (en: string, id: string) => string,
) {
  return team.team_admin
    ? t('Team admin', 'Admin tim')
    : t('Team member', 'Anggota tim')
}

export function WorkspaceIndexPage() {
  const query = useWorkspaceList()
  const { t } = useAuthLanguage()
  const navigate = useNavigate()
  if (query.isPending) return <WorkspaceLoading />
  if (query.isError || !query.data?.length)
    return <WorkspaceUnavailable error={query.error} />
  if (query.data.length === 1)
    return (
      <Navigate
        to="/workspace/$teamId"
        params={{ teamId: query.data[0].id }}
        replace
      />
    )
  return (
    <AuthLayout
      gate
      hideHelp
      hidePreferences
      exit={<SignOutButton variant="outline" />}
    >
      <AuthHeading
        title={t('Choose your workspace', 'Pilih ruang kerja Anda')}
        description={t(
          'You have more than one eligible membership. Choose a team to continue.',
          'Anda memiliki lebih dari satu keanggotaan yang memenuhi syarat. Pilih tim untuk melanjutkan.',
        )}
      />
      <VerifiedIdentity />
      <div className="space-y-2">
        {query.data.map((team) => (
          <Button
            variant="outline"
            key={team.id}
            aria-label={team.name + ' · ' + membershipLabel(team, t)}
            className="min-h-14 h-auto w-full min-w-0 justify-start whitespace-normal text-left px-3 py-2"
            onClick={() =>
              void navigate({
                to: '/workspace/$teamId',
                params: { teamId: team.id },
                replace: true,
              })
            }
          >
            <span className="portal-team-mark" aria-hidden="true">
              <TeamGlyph name={team.name} icon={team.icon} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{team.name}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                {membershipLabel(team, t)}
              </span>
            </span>
            <ChevronRight aria-hidden className="shrink-0" />
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(
          'Only teams with current eligible memberships are shown. You can switch workspaces later.',
          'Hanya tim dengan keanggotaan aktif yang memenuhi syarat ditampilkan. Anda dapat berpindah ruang kerja nanti.',
        )}
      </p>
    </AuthLayout>
  )
}

export function WorkspaceDetailPage() {
  const { t } = useAuthLanguage()
  const { teamId } = useParams({ strict: false })
  const session = useSessionIdentity()
  const client = useQueryClient()
  const id = session.user?.id ?? ''
  const prepared = workspacePreparation(
    useLoaderData({ strict: false }),
    session,
    teamId,
  )
  const list = useWorkspaceList(false, prepared?.list)
  const own = !list.isError && list.data && eligibleWorkspace(list.data, teamId)
  const detail = useQuery({
    queryKey: workspaceDetailKey(id, teamId ?? ''),
    queryFn: ({ signal }) => getTeam(own ? own.id : '', signal, 'workspace'),
    enabled: !!own,
    retry: false,
    retryOnMount: !prepared?.detail,
    refetchOnMount: (query) =>
      !matchesPreparedRead(query.state, prepared?.detail),
    staleTime: (query) => preparedReadFreshness(query.state, prepared?.detail),
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const entryKey = id + ':' + (teamId ?? '')
  const [entry, setEntry] = useState({ key: entryKey, ready: false })
  const entryReady = entry.key === entryKey && entry.ready
  const settled =
    !list.isPending &&
    !list.isFetching &&
    (!own || (!detail.isPending && !detail.isFetching))
  if (entry.key !== entryKey || (!entryReady && settled))
    setEntry({ key: entryKey, ready: settled })
  useEffect(() => {
    if (
      !teamId ||
      list.isPending ||
      list.isFetching ||
      (own && (detail.isPending || detail.isFetching))
    )
      return
    if (
      !own ||
      list.isError ||
      detail.isError ||
      !detail.data ||
      detail.data.id !== own.id ||
      !detail.data.active
    ) {
      contextSwitchTracker.reject(id, teamId)
      return
    }
    if (contextSwitchTracker.consume(id, teamId)) {
      notifyPortal({
        operationId: 'workspace.switch',
        title: t('Switched to ', 'Beralih ke ') + detail.data.name,
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    }
  }, [
    teamId,
    id,
    own,
    list.isPending,
    list.isFetching,
    list.isError,
    detail.isPending,
    detail.isFetching,
    detail.isError,
    detail.data,
    t,
  ])
  if (!entryReady || list.isPending || (own && detail.isPending))
    return <WorkspaceLoading />
  if (
    !own ||
    detail.isError ||
    !detail.data ||
    detail.data.id !== own.id ||
    !detail.data.active ||
    !list.data
  )
    return (
      <WorkspaceUnavailable
        error={list.error ?? detail.error}
        alternatives={
          !!list.data?.some((t) => t.id !== teamId) && !list.isError
        }
      />
    )
  return (
    <WorkspaceContent
      key={id + ':' + own.id}
      team={detail.data}
      membership={own}
      teams={list.data}
      operationsPrepared={prepared?.operations}
      onSaved={async () => {
        await client.invalidateQueries({ queryKey: ['team-workspace', id] })
      }}
    />
  )
}

function WorkspaceContent({
  team,
  membership,
  teams,
  operationsPrepared,
  onSaved,
}: {
  team: TeamDetail
  membership: WorkspaceMembership
  teams: WorkspaceMembership[]
  operationsPrepared?: PreparedRead
  onSaved: () => Promise<void>
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const {
    value: { tab },
    update,
  } = usePageRouteState(validateTeamTabSearch)
  const setTab = useCallback(
    (value: string, replace = false) =>
      update({ tab: value, member: undefined }, { replace }),
    [update],
  )
  const accountId = session.user?.id ?? ''
  const caps = team.capabilities
  const opsScope = {
    teamId: team.id,
    teamName: team.name,
    context: 'workspace' as const,
  }
  const opsAccess = useQuery({
    queryKey: [...operationsKey(accountId, opsScope), 'access'],
    queryFn: ({ signal }) => getOperationsAccess(opsScope, signal),
    retry: false,
    retryOnMount: !operationsPrepared,
    refetchOnMount: (query) =>
      !matchesPreparedRead(query.state, operationsPrepared),
    staleTime: (query) =>
      preparedReadFreshness(query.state, operationsPrepared),
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const operations = opsAccess.isError ? undefined : opsAccess.data
  const sections = [
    ...(caps.view_members
      ? [
          {
            id: 'members',
            label: t('Members', 'Anggota'),
            icon: UsersRound,
            description: t(
              'View the team member directory.',
              'Lihat direktori anggota tim.',
            ),
            body: (
              <TeamMembersPanel
                accountId={accountId}
                team={team}
                onSaved={onSaved}
                scope="workspace"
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
            icon: MailPlus,
            description: t(
              'Manage invitations to this team.',
              'Kelola undangan ke tim ini.',
            ),
            body: (
              <InvitationsPanel
                teamId={team.id}
                teamName={team.name}
                transport="workspace"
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
            short: t('Requests', 'Permintaan'),
            icon: ListChecks,
            description: t(
              'Review requests for this team.',
              'Tinjau permintaan untuk tim ini.',
            ),
            body: (
              <AccessRequestsPanel
                teamId={team.id}
                loadRoles={(id, request, signal) =>
                  getRequestRoles(id, request, signal, true)
                }
                scoped
              />
            ),
          },
        ]
      : []),
    ...(operations?.can_activity
      ? [
          {
            id: 'activity',
            label: t('Activity', 'Aktivitas'),
            icon: History,
            description: t(
              'View activity in this team.',
              'Lihat aktivitas di tim ini.',
            ),
            body: (
              <Suspense
                fallback={
                  <DirectoryLoadingSkeleton
                    label={t('Loading activity', 'Memuat aktivitas')}
                    variant="logs-activity"
                    scoped
                    filters={2}
                  />
                }
              >
                <ScopedLogs
                  kind="activity"
                  scope={opsScope}
                  detailAllowed={operations?.can_activity_detail === true}
                  scopedOptions={operations?.log_options.activity ?? undefined}
                />
              </Suspense>
            ),
          },
        ]
      : []),
    ...(operations?.can_audit
      ? [
          {
            id: 'audit',
            label: t('Audit', 'Audit'),
            icon: ScrollText,
            description: t(
              'View the team audit trail.',
              'Lihat jejak audit tim.',
            ),
            body: (
              <Suspense
                fallback={
                  <DirectoryLoadingSkeleton
                    label={t('Loading audit', 'Memuat audit')}
                    variant="logs-audit"
                    scoped
                    filters={2}
                  />
                }
              >
                <ScopedLogs
                  kind="audit"
                  scope={opsScope}
                  detailAllowed={operations?.can_audit_detail === true}
                  scopedOptions={operations?.log_options.audit ?? undefined}
                />
              </Suspense>
            ),
          },
        ]
      : []),
    ...(operations?.can_analytics
      ? [
          {
            id: 'analytics',
            label: t('Analytics', 'Analitik'),
            icon: ChartNoAxesCombined,
            description: t(
              'View aggregate usage for this team.',
              'Lihat penggunaan agregat untuk tim ini.',
            ),
            body: (
              <Suspense
                fallback={
                  <AnalyticsLoadingSkeleton
                    label={t('Loading analytics', 'Memuat analitik')}
                    chrome
                    teamScoped
                  />
                }
              >
                <ScopedAnalytics scope={opsScope} />
              </Suspense>
            ),
          },
        ]
      : []),
  ]
  const allowed = ['overview', 'details', ...sections.map((s) => s.id)]
  const selected = resolveTeamTab(tab, allowed) ?? 'overview'
  const waitingForOperations =
    opsAccess.isPending &&
    (tab === 'activity' || tab === 'audit' || tab === 'analytics')
  useEffect(() => {
    if (!waitingForOperations && selected !== tab) setTab(selected, true)
  }, [waitingForOperations, selected, tab, setTab])
  return (
    <TeamContextShell
      membership={membership}
      teams={teams}
      sectionItems={sections.map(({ id, label, icon }) => ({
        id,
        label,
        icon,
      }))}
      onSection={setTab}
      workspaceSection={
        selected === 'overview' && !waitingForOperations ? 'dashboard' : 'team'
      }
    >
      {selected === 'overview' && !waitingForOperations ? (
        <TeamDashboardContent
          team={team}
          scope={opsScope}
          operations={operations}
          operationsPending={opsAccess.isPending}
          operationsError={opsAccess.error}
          onRetryOperations={() => void opsAccess.refetch()}
          onOpenTeam={() => setTab('details')}
          onOpenActivity={() => setTab('activity')}
        />
      ) : (
        <div className="min-w-0 space-y-5">
          <header className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="flex min-w-0 items-center gap-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
                  <TeamIcon
                    name={team.name}
                    icon={team.icon}
                    className="size-11"
                  />
                  <span className="min-w-0 break-words">{team.name}</span>
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {team.description ??
                    t(
                      'Your current team workspace.',
                      'Ruang kerja tim Anda saat ini.',
                    )}
                </p>
              </div>
              <Badge variant="secondary">
                {membershipLabel(membership, t)}
              </Badge>
            </div>
          </header>
          {waitingForOperations ? (
            tab === 'analytics' ? (
              <AnalyticsLoadingSkeleton
                label={t('Loading analytics', 'Memuat analitik')}
                chrome
                teamScoped
              />
            ) : (
              <DirectoryLoadingSkeleton
                label={t('Loading team workspace', 'Memuat ruang kerja tim')}
                variant={tab === 'audit' ? 'logs-audit' : 'logs-activity'}
                filters={2}
                scoped
              />
            )
          ) : (
            <Tabs value={selected} onValueChange={setTab}>
              <div className="min-w-0 overflow-x-auto border-b">
                <TabsList
                  variant="line"
                  className="min-h-11 w-max min-w-full justify-start lg:min-w-0"
                >
                  <TabsTrigger
                    value="details"
                    className="min-h-11 px-2.5 group-data-horizontal/tabs:after:bottom-0"
                  >
                    {t('Overview', 'Ringkasan')}
                  </TabsTrigger>
                  {sections.map((s) => (
                    <TabsTrigger
                      key={s.id}
                      value={s.id}
                      className="min-h-11 px-2.5 group-data-horizontal/tabs:after:bottom-0"
                      aria-label={s.label}
                    >
                      {s.short ? (
                        <>
                          <span className="sm:hidden">{s.short}</span>
                          <span className="hidden sm:inline">{s.label}</span>
                        </>
                      ) : (
                        s.label
                      )}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
              <TabsContent value="details" className="mt-3 min-w-0 space-y-4">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader variant="section">
                      <CardTitle>{t('Your access', 'Akses Anda')}</CardTitle>
                      <CardDescription>
                        {t('Membership in ', 'Keanggotaan di ') + team.name}
                      </CardDescription>
                      <CardAction>
                        <Badge
                          variant="outline"
                          className="border-emerald-600/35 text-emerald-700 dark:text-emerald-300"
                        >
                          {t('Active', 'Aktif')}
                        </Badge>
                      </CardAction>
                    </CardHeader>
                    <CardContent>
                      <dl className="space-y-4">
                        <div>
                          <dt className="text-xs text-muted-foreground">
                            {t('Membership', 'Keanggotaan')}
                          </dt>
                          <dd className="font-medium">
                            {membershipLabel(membership, t)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">
                            {t(
                              'Assigned team roles',
                              'Peran tim yang diberikan',
                            )}
                          </dt>
                          <dd className="break-words font-medium">
                            {membership.roles.map((r) => r.name).join(', ') ||
                              '—'}
                          </dd>
                        </div>
                        <div className="border-t pt-3">
                          <dt className="text-xs text-muted-foreground">
                            {t('Workspace scope', 'Cakupan ruang kerja')}
                          </dt>
                          <dd className="break-words font-medium">
                            {team.name}
                          </dd>
                        </div>
                      </dl>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader variant="section">
                      <CardTitle>
                        {t('Available sections', 'Bagian yang tersedia')}
                      </CardTitle>
                      <CardDescription>
                        {t(
                          'Based on current scoped permissions.',
                          'Berdasarkan izin dalam cakupan saat ini.',
                        )}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {sections.length ? (
                        sections.map((s) => (
                          <Button
                            key={s.id}
                            className="h-auto min-h-14 w-full justify-start gap-3 whitespace-normal px-3 py-2 text-left"
                            variant="outline"
                            onClick={() => setTab(s.id)}
                          >
                            <s.icon aria-hidden className="shrink-0" />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium">
                                {s.label}
                              </span>
                              <span className="block text-xs font-normal text-muted-foreground">
                                {s.description}
                              </span>
                            </span>
                            <ChevronRight aria-hidden className="shrink-0" />
                          </Button>
                        ))
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {t(
                            'No additional sections are available with your current access.',
                            'Tidak ada bagian tambahan dengan akses Anda saat ini.',
                          )}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </div>
                <Alert className="bg-accent/35 border-accent">
                  <ShieldCheck aria-hidden />
                  <AlertTitle>
                    {t(
                      'Access is scoped to this team',
                      'Akses hanya dalam cakupan tim ini',
                    )}
                  </AlertTitle>
                  <AlertDescription>
                    {t(
                      'Membership and team roles do not grant App Console access.',
                      'Keanggotaan dan peran tim tidak memberikan akses Konsol Aplikasi.',
                    )}
                  </AlertDescription>
                </Alert>
              </TabsContent>
              {sections.map((s) => (
                <TabsContent key={s.id} value={s.id} className="mt-3 min-w-0">
                  {s.body}
                </TabsContent>
              ))}
            </Tabs>
          )}
        </div>
      )}
    </TeamContextShell>
  )
}
