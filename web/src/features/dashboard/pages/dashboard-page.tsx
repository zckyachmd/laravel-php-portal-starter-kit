import { useEffect, useState } from 'react'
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
import { useAccountPreferences } from '@/features/account/api/account-queries'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { dashboardClock, defaultDashboardTimezone } from './dashboard-clock'
import { greetingLabel } from '@/lib/local-greeting'
import './dashboard-clock.css'

function DashboardHeader({
  name,
  timezone,
}: {
  name: string
  timezone: string
}) {
  const { t, language } = useAuthLanguage()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>
    function tick() {
      const instant = new Date()
      setNow(instant)
      timeout = setTimeout(tick, 60_000 - (instant.getTime() % 60_000) + 25)
    }
    tick()
    return () => clearTimeout(timeout)
  }, [])
  const clock = dashboardClock(now, timezone, language)
  const greeting = greetingLabel(clock.hour, language)
  return (
    <header className="portal-dashboard-header">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          {t('Dashboard', 'Dasbor')}
        </h1>
        <p className="mt-1.5 break-words text-sm text-muted-foreground sm:text-[15px]">
          {greeting}
          {name ? ', ' + name : ''}.
        </p>
      </div>
      <div className="portal-dashboard-clock">
        <time
          dateTime={now.toISOString()}
          title={timezone}
          aria-label={clock.time}
          className="text-xl font-semibold tracking-tight tabular-nums text-sidebar-primary sm:text-2xl"
        >
          <span aria-hidden="true">
            {clock.time.slice(0, 2)}
            <span className="portal-dashboard-clock-colon">:</span>
            {clock.time.slice(3)}
          </span>
        </time>
        <span className="text-xs text-muted-foreground">{clock.date}</span>
      </div>
    </header>
  )
}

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
  const preferences = useAccountPreferences(id)
  const descriptor = useApplicationDescriptor()
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const firstName = session.user?.name.trim().split(/\s+/, 1)[0] ?? ''
  const timezone = descriptor.data?.timezone_locked
    ? descriptor.data.default_timezone
    : (preferences.data?.timezone ??
      descriptor.data?.default_timezone ??
      defaultDashboardTimezone)
  return (
    <div className="w-full min-w-0 space-y-5">
      <DashboardHeader name={firstName} timezone={timezone} />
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
      ) : null}
    </div>
  )
}
