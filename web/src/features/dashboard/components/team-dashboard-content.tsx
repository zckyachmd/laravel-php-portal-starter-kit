import { ConnectedAnnouncementDashboard } from '@/features/announcements/components/announcement-dashboard-connected'
import { useQuery } from '@tanstack/react-query'
import { Activity, ArrowRight, UsersRound } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import type { TeamDetail } from '@/features/teams/api/teams-client'
import type {
  OperationsAccess,
  OperationsScope,
} from '@/features/operations/api/operations-client'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { TeamIcon } from '@/components/shared/team-icon'
import {
  getWorkspaceDashboardSummary,
  workspaceDashboardSummaryKey,
} from '../api/dashboard-client'
import { DashboardHeader } from './dashboard-header'
import { useDashboardIdentity } from './use-dashboard-identity'
import {
  DashboardMetric,
  DashboardMetricSkeleton,
  DashboardRetry,
  DashboardSectionTitle,
  OnlineDetail,
} from './dashboard-primitives'
import { DashboardActivity } from './dashboard-activity'

export function TeamDashboardContent({
  team,
  scope,
  operations,
  operationsPending,
  operationsError,
  onRetryOperations,
  onOpenTeam,
  onOpenActivity,
}: {
  team: TeamDetail
  scope: Exclude<OperationsScope, null>
  operations?: OperationsAccess
  operationsPending: boolean
  operationsError: unknown
  onRetryOperations: () => void
  onOpenTeam: () => void
  onOpenActivity: () => void
}) {
  const { t } = useAuthLanguage(),
    session = useSessionIdentity()
  const identity = useDashboardIdentity()
  const accountId = session.user?.id ?? ''
  const canMembers = team.active && team.capabilities.view_members
  const summary = useQuery({
    queryKey: workspaceDashboardSummaryKey(
      accountId,
      team.id,
      authBoundaryIdentity(session),
    ),
    queryFn: ({ signal }) => getWorkspaceDashboardSummary(team.id, signal),
    enabled: canMembers && !!accountId,
    retry: false,
    staleTime: 30_000,
    gcTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  return (
    <div className="min-w-0 space-y-4">
      <DashboardHeader {...identity} />
      <Card className="min-w-0 gap-0 py-0">
        <CardContent className="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <TeamIcon
              name={team.name}
              icon={team.icon}
              className="size-12 rounded-xl text-lg shrink-0"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-xs text-muted-foreground">
                {t('Current team', 'Tim saat ini')}
              </p>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="min-w-0 break-words text-lg font-semibold sm:text-xl">
                  {team.name}
                </h2>
                <Badge
                  variant="outline"
                  className="shrink-0 border-emerald-600/35 text-emerald-700 dark:text-emerald-300"
                >
                  <span
                    aria-hidden
                    className="size-1.5 rounded-full bg-current"
                  />
                  {t('Active', 'Aktif')}
                </Badge>
              </div>
              {team.description && (
                <p className="break-words text-xs text-muted-foreground">
                  {team.description}
                </p>
              )}
            </div>
          </div>
          <Button
            onClick={onOpenTeam}
            className="min-h-11 w-full shrink-0 gap-2 sm:w-auto"
          >
            {t('Open team', 'Buka tim')}
            <ArrowRight aria-hidden className="size-4" />
          </Button>
        </CardContent>
      </Card>
      <ConnectedAnnouncementDashboard
        context={{ kind: 'team', teamId: team.id, teamName: team.name }}
      />
      {canMembers && !accessDenied(summary.error) && (
        <section className="min-w-0 space-y-2.5">
          <DashboardSectionTitle>
            {t('Team at a glance', 'Ringkasan tim')}
          </DashboardSectionTitle>
          {summary.isError ? (
            <DashboardRetry onRetry={() => void summary.refetch()} />
          ) : summary.isPending ? (
            <DashboardMetricSkeleton count={2} columns={2} />
          ) : (
            summary.data && (
              <div className="grid min-w-0 grid-cols-2 gap-3">
                <DashboardMetric
                  label={t('Eligible members', 'Anggota yang memenuhi syarat')}
                  value={summary.data.members}
                  detail={t('Current team', 'Tim saat ini')}
                  icon={UsersRound}
                />
                <DashboardMetric
                  label={t('Members online', 'Anggota daring')}
                  value={summary.data.online}
                  detail={<OnlineDetail value={summary.data.online} scoped />}
                  icon={Activity}
                  online
                />
              </div>
            )
          )}
        </section>
      )}
      {team.capabilities.view_activity && (
        <DashboardActivity
          scope={scope}
          access={operations}
          accessPending={operationsPending}
          accessError={operationsError}
          onRetryAccess={onRetryOperations}
          onOpenActivity={onOpenActivity}
        />
      )}
    </div>
  )
}
