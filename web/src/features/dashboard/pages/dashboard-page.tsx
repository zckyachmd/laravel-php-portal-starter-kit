import { useEffect } from 'react'
import { useLoaderData } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { DashboardOverviewLoading } from '@/components/shared/dashboard-loading-anatomy'
import { projectedDashboardMetricCount } from '@/features/dashboard/dashboard-loading-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AuthOperationFeedback,
  WorkingButton,
  SignOutButton,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  useSessionIdentity,
} from '@/features/auth'
import { consolePreparation } from '@/features/team-workspace/route-read-preparation'
import { contextSwitchTracker } from '@/features/team-workspace/context-switch-feedback'
import { notifyPortal } from '@/components/shared/notify-portal'
import { usePortalAccess } from '@/features/access'
import { DashboardHeader } from '../components/dashboard-header'
import { useDashboardIdentity } from '../components/use-dashboard-identity'
import { AdminDashboardContent } from '../components/admin-dashboard-content'

export function DashboardPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  const id = session.user?.id ?? ''
  const prepared = consolePreparation(useLoaderData({ strict: false }), session)
  const access = usePortalAccess(id, prepared?.access)
  useEffect(() => {
    if (
      session.state === 'authenticated' &&
      access.isSuccess &&
      !access.isFetching &&
      contextSwitchTracker.consume(id, 'console')
    )
      notifyPortal({
        operationId: 'workspace.switch',
        title: t('Switched to Admin Console', 'Beralih ke Konsol Admin'),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
  }, [session.state, access.isSuccess, access.isFetching, id, t])
  const identity = useDashboardIdentity()
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  return (
    <div className="w-full min-w-0 space-y-4">
      <DashboardHeader {...identity} />
      {access.isPending || access.isError ? (
        access.isPending || access.isFetching ? (
          <DashboardOverviewLoading
            count={projectedDashboardMetricCount(session.capabilities)}
            label={t(
              'Checking workspace access',
              'Memeriksa akses ruang kerja',
            )}
          />
        ) : (
          <Alert className="max-w-2xl" variant="destructive">
            <ShieldCheck aria-hidden="true" />
            <AlertTitle>
              {t(
                'Workspace access could not be confirmed',
                'Akses ruang kerja tidak dapat dikonfirmasi',
              )}
            </AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                {t(
                  'Check access again to continue.',
                  'Periksa kembali akses untuk melanjutkan.',
                )}
              </p>
              <AuthOperationFeedback
                error={action.error}
                operationId="dashboard.access-check"
              />
              <div className="flex flex-wrap gap-2">
                <WorkingButton
                  busy={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await refresh()
                      await access.refetch()
                    })
                  }
                >
                  {t('Check access again', 'Periksa akses kembali')}
                </WorkingButton>
                <SignOutButton variant="outline" />
              </div>
            </AlertDescription>
          </Alert>
        )
      ) : access.isSuccess ? (
        <>
          <AdminDashboardContent
            access={access.data.capabilities}
            preparedNavigation={prepared?.navigation}
          />
        </>
      ) : null}
    </div>
  )
}
