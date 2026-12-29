import { useRouterState } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { permitsSessionPath } from '@/features/auth/api/session-state'
import { useDocumentLanguage } from './document-language'

/** First lazy document only. Existing committed routes keep the normal progress
 * lifecycle without a new page skeleton or minimum loading duration. */
export function ColdRoutePending() {
  const { pathname, hasCommitted } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      hasCommitted: state.resolvedLocation !== undefined,
    }),
  })
  const language = useDocumentLanguage()
  if (hasCommitted) return null
  const label = language === 'id' ? 'Memuat halaman' : 'Loading page'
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
