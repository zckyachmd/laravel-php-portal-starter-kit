import { RoleEditorLoadingAnatomy } from '@/components/shared/role-editor-loading-anatomy'
import { useRouterState } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthScreenLoading } from '@/components/shared/auth-screen-loading'
import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import {
  AnalyticsLoadingSkeleton,
  DirectoryLoadingSkeleton,
  SettingsLoadingSkeleton,
  TeamDetailLoadingSkeleton,
} from '@/components/shared/page-loading-skeleton'
import { AccountLoadingSkeleton } from '@/features/account/components/account-loading-skeleton'
import { permitsSessionPath } from '@/features/auth/api/session-state'
import { useDocumentLanguage } from './document-language'

/** Before identity/authority is known, only a public route footprint or generic
 * private shell is safe. After the first commit, a slow lazy route can reserve the
 * destination anatomy without rendering protected labels, records or controls. */
export function ColdRoutePending() {
  const { pathname, search, hasCommitted } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      search: state.location.search as Record<string, unknown>,
      hasCommitted: state.resolvedLocation !== undefined,
    }),
  })
  const language = useDocumentLanguage()
  const label = language === 'id' ? 'Memuat halaman' : 'Loading page'
  if (hasCommitted)
    return (
      <RouteContentPending pathname={pathname} search={search} label={label} />
    )
  if (
    pathname !== '/invitation' &&
    permitsSessionPath('authenticated', pathname)
  )
    return <PortalSessionPending label={label} />

  const split = pathname === '/login' || pathname === '/register'
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <div
        aria-hidden="true"
        className="flex min-h-16 items-center justify-between gap-3 border-b bg-card px-3 sm:px-8"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton className="size-9 shrink-0" />
          <Skeleton className="h-5 w-24 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="size-11" />
          <Skeleton className="size-11" />
        </div>
      </div>
      <main className="grid min-w-0 flex-1 place-items-center px-4 py-8 sm:px-5">
        <div
          className={
            split
              ? 'grid w-full max-w-[64rem] grid-cols-1 overflow-hidden rounded-[15px] border bg-card p-1.5 lg:grid-cols-[1.1fr_.9fr]'
              : 'w-full max-w-md rounded-[15px] border bg-card p-5 sm:p-8'
          }
        >
          <div
            className={split ? 'min-w-0 self-center p-4 sm:p-10' : 'min-w-0'}
          >
            <AuthScreenLoading pathname={pathname} label={label} />
          </div>
          {split && (
            <div
              aria-hidden="true"
              className="hidden min-h-[32.5rem] rounded-xl bg-muted/60 p-8 lg:block"
            >
              <Skeleton className="mx-auto mt-24 h-48 w-4/5" />
            </div>
          )}
        </div>
      </main>
      <div
        aria-hidden="true"
        className="flex min-h-12 items-center justify-between gap-3 border-t bg-card px-3 sm:px-8"
      >
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-3 w-12" />
      </div>
    </div>
  )
}

function PageHeaderPending() {
  return (
    <div aria-hidden="true" className="min-w-0 space-y-2 border-b pb-4">
      <Skeleton className="h-8 w-40 max-w-full" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
  )
}

function RouteContentPending({
  pathname,
  search,
  label,
}: {
  pathname: string
  search: Record<string, unknown>
  label: string
}) {
  const portal =
    pathname !== '/invitation' && permitsSessionPath('authenticated', pathname)
  const content =
    pathname === '/analytics' ? (
      <AnalyticsLoadingSkeleton
        label={label}
        chrome
        module={typeof search.module === 'string'}
      />
    ) : pathname === '/logs' ? (
      <>
        <PageHeaderPending />
        <DirectoryLoadingSkeleton
          label={label}
          variant={search.tab === 'audit' ? 'logs-audit' : 'logs-activity'}
          tabs={2}
          filters={3}
          overview
        />
      </>
    ) : pathname === '/roles' &&
      (search.editor === 'create' ||
        search.editor === 'edit' ||
        search.editor === 'duplicate') ? (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className="min-w-0 space-y-3 sm:space-y-4"
      >
        <Skeleton className="h-11 w-28" aria-hidden="true" />
        <PageHeaderPending />
        <RoleEditorLoadingAnatomy
          mode={search.editor}
          teamRole={search.tab === 'team'}
        />
      </div>
    ) : ['/roles', '/teams', '/users', '/modules'].includes(pathname) ? (
      <>
        <PageHeaderPending />
        <DirectoryLoadingSkeleton
          label={label}
          variant={
            pathname === '/roles'
              ? search.tab === 'team'
                ? 'team-roles'
                : 'roles'
              : pathname === '/teams'
                ? 'teams'
                : pathname === '/modules'
                  ? 'modules'
                  : search.tab === 'invitations'
                    ? 'invitations'
                    : 'records'
          }
          tabs={pathname === '/roles' || pathname === '/users' ? 2 : undefined}
          filters={2}
        />
      </>
    ) : pathname.startsWith('/teams/') ? (
      <TeamDetailLoadingSkeleton
        label={label}
        tab={typeof search.tab === 'string' ? search.tab : undefined}
        hasBack
      />
    ) : pathname === '/settings/application' ? (
      <>
        <PageHeaderPending />
        <SettingsLoadingSkeleton
          label={label}
          variant="application"
          canManage={false}
        />
      </>
    ) : pathname === '/settings/authentication' ||
      pathname === '/settings/access-registration' ? (
      <>
        <PageHeaderPending />
        <SettingsLoadingSkeleton
          label={label}
          variant={
            search.tab === 'registration'
              ? 'registration'
              : search.tab === 'recovery'
                ? 'recovery'
                : 'security'
          }
          canManage={false}
        />
      </>
    ) : pathname === '/settings/operations' ? (
      <>
        <PageHeaderPending />
        <SettingsLoadingSkeleton
          label={label}
          variant="operations"
          operationsTab={
            search.tab === 'logs' || search.tab === 'exports'
              ? search.tab
              : 'analytics'
          }
          canManage={false}
        />
      </>
    ) : pathname.startsWith('/account/') ? (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className="min-w-0 space-y-5"
      >
        <PageHeaderPending />
        <div aria-hidden="true" className="flex gap-3 border-b pb-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-24 max-w-full min-w-0" />
          ))}
        </div>
        <div aria-hidden="true">
          <AccountLoadingSkeleton
            showDock={false}
            variant={
              pathname === '/account/profile/edit'
                ? 'profile-edit'
                : pathname === '/account/preferences'
                  ? 'preferences'
                  : pathname === '/account/security/totp'
                    ? 'authenticator'
                    : pathname === '/account/security/passkeys/add'
                      ? 'passkey'
                      : pathname === '/account/security'
                        ? 'security-overview'
                        : 'profile'
            }
          />
        </div>
      </div>
    ) : pathname === '/dashboard' ? (
      <div role="status" aria-busy="true" aria-label={label}>
        <div className="portal-dashboard-header" aria-hidden="true">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
          <div className="portal-dashboard-clock">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
        </div>
      </div>
    ) : portal ? (
      <>
        <PageHeaderPending />
        <AuthScreenLoading
          pathname={pathname === '/guide' ? '/help' : pathname}
          label={label}
        />
      </>
    ) : (
      <div className="mx-auto w-full max-w-md min-w-0 p-4">
        <AuthScreenLoading pathname={pathname} label={label} />
      </div>
    )
  return (
    <div data-route-content-pending className="min-w-0 space-y-4">
      {content}
    </div>
  )
}
