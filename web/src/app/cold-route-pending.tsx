import { PageHeaderLoading } from '@/components/shared/page-header'
import { AddonSettingsLoadingAnatomy } from '@/components/shared/addon-settings-loading-anatomy'
import { RoleEditorLoadingAnatomy } from '@/components/shared/role-editor-loading-anatomy'
import { useRouterState } from '@tanstack/react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent } from '@/components/ui/card'
import {
  AnnouncementEditorLoadingAnatomy,
  AnnouncementRouteLoading,
} from '@/components/shared/announcement-loading-anatomy'
import { ChatWorkspaceLoadingAnatomy } from '@/components/shared/chat-loading-anatomy'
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
        <PageHeaderLoading divider={false} />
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
        className="min-w-0 space-y-4"
      >
        <PageHeaderLoading back />
        <RoleEditorLoadingAnatomy
          mode={search.editor}
          teamRole={search.tab === 'team'}
        />
      </div>
    ) : ['/roles', '/teams', '/users', '/modules'].includes(pathname) ? (
      <>
        <PageHeaderLoading
          actions
          summary={pathname === '/teams' || pathname === '/users'}
        />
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
    ) : pathname === '/chat' || /^\/workspace\/[^/]+\/chat$/.test(pathname) ? (
      <div className="min-w-0 space-y-4">
        <PageHeaderLoading actions />
        <ChatWorkspaceLoadingAnatomy
          label={label}
          loadingThread={typeof search.conversation === 'string'}
        />
      </div>
    ) : pathname === '/announcements' ||
      /^\/workspace\/[^/]+\/announcements$/.test(pathname) ? (
      <>
        <PageHeaderLoading back={typeof search.id === 'string'} />
        <AnnouncementRouteLoading
          label={label}
          detail={typeof search.id === 'string'}
        />
      </>
    ) : /\/announcements\/manage$/.test(pathname) ? (
      <>
        <PageHeaderLoading actions />
        <DirectoryLoadingSkeleton
          label={label}
          variant="announcements"
          filters={2}
        />
      </>
    ) : /\/announcements\/manage\/(?:create|[^/]+\/edit)$/.test(pathname) ? (
      <>
        <PageHeaderLoading back />
        <AnnouncementEditorLoadingAnatomy label={label} />
      </>
    ) : pathname === '/email-delivery' ? (
      <>
        <PageHeaderLoading divider={false} />
        <DirectoryLoadingSkeleton
          label={label}
          variant="mail-delivery"
          filters={3}
        />
      </>
    ) : pathname === '/guide' ? (
      <GuideRouteLoading
        label={label}
        detail={typeof search.topic === 'string'}
      />
    ) : pathname === '/settings/modules/chat' ||
      pathname === '/settings/modules/announcements' ? (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className="min-w-0 space-y-4"
      >
        <PageHeaderLoading actions />
        <AddonSettingsLoadingAnatomy
          variant={pathname.endsWith('chat') ? 'chat' : 'announcements'}
          label={label}
        />
      </div>
    ) : pathname === '/settings/application' ? (
      <>
        <PageHeaderLoading />
        <SettingsLoadingSkeleton
          label={label}
          variant="application"
          canManage={false}
        />
      </>
    ) : pathname === '/settings/authentication' ||
      pathname === '/settings/access-registration' ? (
      <>
        <PageHeaderLoading divider={false} />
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
        <PageHeaderLoading />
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
        className="min-w-0 space-y-4"
      >
        <PageHeaderLoading
          divider={false}
          back={
            pathname === '/account/profile/edit' ||
            pathname === '/account/security/totp' ||
            pathname === '/account/security/passkeys/add'
          }
        />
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
        <PageHeaderLoading actions divider={false} actionLayout="inline" />
      </div>
    ) : portal ? (
      <>
        <PageHeaderLoading />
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

function GuideRouteLoading({
  label,
  detail,
}: {
  label: string
  detail: boolean
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-w-0 space-y-4"
    >
      <PageHeaderLoading back={detail} actions={!detail} />
      <div
        aria-hidden="true"
        className={detail ? 'min-w-0 space-y-4' : 'min-w-0 space-y-8'}
      >
        {detail
          ? [0, 1].map((i) => (
              <Card key={i} className="min-w-0 gap-0 py-0">
                <CardContent className="space-y-4 p-4 sm:p-6">
                  <Skeleton className="h-5 w-32 max-w-full" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/5" />
                </CardContent>
              </Card>
            ))
          : [0, 1].map((i) => (
              <div key={i} className="min-w-0 space-y-3">
                <div className="space-y-1">
                  <Skeleton className="h-5 w-32 max-w-full" />
                  <Skeleton className="h-4 w-4/5 max-w-md" />
                </div>
                <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {[0, 1, 2].map((j) => (
                    <Card key={j} className="min-w-0 gap-0 py-0">
                      <CardContent className="flex min-w-0 items-start gap-3 p-4">
                        <Skeleton className="size-9 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <Skeleton className="h-4 w-32 max-w-full" />
                          <Skeleton className="h-3 w-full" />
                          <Skeleton className="h-3 w-3/4" />
                        </div>
                        <Skeleton className="size-4 shrink-0" />
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
      </div>
    </div>
  )
}
