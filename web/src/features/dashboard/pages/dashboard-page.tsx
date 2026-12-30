import { ConnectedNewsDashboard } from '@/features/news/components/news-dashboard-connected'
import { useEffect } from 'react'
import { useLoaderData } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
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
import {
  DashboardHeader,
  useDashboardIdentity,
} from '../components/dashboard-header'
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
          <div
            role="status"
            aria-busy="true"
            aria-label={t(
              'Checking workspace access',
              'Memeriksa akses ruang kerja',
            )}
          >
            <Skeleton
              aria-hidden="true"
              className="h-16 w-full max-w-2xl rounded-xl"
            />
          </div>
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
          <ConnectedNewsDashboard
            context={{ kind: 'console', teamsEnabled: false }}
          />
          <AdminDashboardContent
            access={access.data.capabilities}
            preparedNavigation={prepared?.navigation}
          />
        </>
      ) : null}
    </div>
  )
}
