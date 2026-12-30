import { useRouterState } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { permitsSessionPath } from '@/features/auth/api/session-state'
import { useDocumentLanguage } from './document-language'

/** The router invokes pending UI only for an actually unresolved lazy route.
 * Keep the already-mounted chrome and paint a neutral content shell rather than
 * a blank outlet; fast navigation never reaches this fallback. */
export function ColdRoutePending() {
  const { pathname, hasCommitted } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      hasCommitted: state.resolvedLocation !== undefined,
    }),
  })
  const language = useDocumentLanguage()
  const label = language === 'id' ? 'Memuat halaman' : 'Loading page'
  if (hasCommitted)
    return <RouteContentPending pathname={pathname} label={label} />
  if (
    pathname !== '/invitation' &&
    permitsSessionPath('authenticated', pathname)
  )
    return <PortalSessionPending label={label} />

  return (
    <main
      className="grid min-h-dvh place-items-center bg-background p-4"
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      <div
        aria-hidden="true"
        className="w-full max-w-md space-y-5 rounded-xl border bg-card p-5 sm:p-7"
      >
        <Skeleton className="h-7 w-2/3 max-w-full" />
        <Skeleton className="h-3.5 w-4/5 max-w-full" />
        {[0, 1].map((index) => (
          <div className="space-y-2" key={index}>
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
        <Skeleton className="h-11 w-full" />
      </div>
    </main>
  )
}

function RouteContentPending({
  pathname,
  label,
}: {
  pathname: string
  label: string
}) {
  const portal =
    pathname !== '/invitation' && permitsSessionPath('authenticated', pathname)
  const directory =
    ['/roles', '/teams', '/users', '/logs', '/modules'].includes(pathname) ||
    pathname.startsWith('/teams/')
  return (
    <div
      data-route-content-pending
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-w-0 space-y-4"
    >
      <div
        aria-hidden="true"
        className={
          portal ? 'min-w-0 space-y-5' : 'mx-auto w-full max-w-md space-y-4 p-4'
        }
      >
        <div className="space-y-2">
          <Skeleton className="h-7 w-36 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        {directory && (
          <div className="flex min-w-0 flex-wrap gap-2">
            <Skeleton className="h-11 min-w-0 flex-[1_1_12rem] sm:max-w-64" />
            <Skeleton className="h-11 w-28 max-w-full" />
          </div>
        )}
        <div className="divide-y rounded-xl border bg-card">
          {Array.from({ length: directory ? 5 : 3 }, (_, index) => (
            <div key={index} className="flex min-w-0 items-center gap-3 p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-32 max-w-full" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
              {directory && <Skeleton className="h-6 w-20 max-w-[35%]" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
