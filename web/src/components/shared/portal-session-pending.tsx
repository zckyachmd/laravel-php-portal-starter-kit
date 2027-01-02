import { Skeleton } from '@/components/ui/skeleton'
import { SidebarNavigationLoading } from './sidebar-navigation-loading'
import { DashboardEntryLoading } from './dashboard-loading-anatomy'

export function PortalSessionPending({
  label,
  dashboardMetricCount,
}: {
  label: string
  dashboardMetricCount?: number
}) {
  return (
    <div
      className="portal-shell portal-session-pending"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <aside className="portal-sidebar" aria-hidden="true">
        <div className="portal-sidebar-inner">
          <div className="portal-brand">
            <Skeleton className="size-9 shrink-0" />
            <Skeleton className="h-5 w-28" />
          </div>
          <Skeleton className="h-9 w-full" />
          <div className="portal-nav">
            <SidebarNavigationLoading />
          </div>
        </div>
      </aside>
      <div className="portal-workspace-panel" aria-hidden="true">
        <header className="portal-topbar">
          <div className="flex items-center gap-3">
            <Skeleton className="size-8 shrink-0" />
            <Skeleton className="h-4 w-20 sm:w-32" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="size-8" />
            <Skeleton className="size-8" />
          </div>
        </header>
        <main className="portal-main space-y-5">
          {dashboardMetricCount !== undefined ? (
            <DashboardEntryLoading count={dashboardMetricCount} label={label} />
          ) : (
            <div className="space-y-3 rounded-xl border bg-card p-5">
              <Skeleton className="h-7 w-40 max-w-full" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          )}
        </main>
        <footer className="portal-content-footer">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-12" />
        </footer>
      </div>
    </div>
  )
}
