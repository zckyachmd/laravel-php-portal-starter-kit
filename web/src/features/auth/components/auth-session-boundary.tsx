import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { reconcilePrivateReads } from '@/features/health/api/reconcile-private-reads'
import { ApiHttpError, ApiTransportError } from '@/services/api/client'
import { useBrowserOnline } from '@/features/health/api/use-connection'
import { useHealth } from '@/features/health/api/use-health'
import { PortalUpdateFeedback } from '@/features/health/components/portal-update-feedback'
import { ConnectionFeedback } from '@/features/health/components/connection-feedback'
import { ConnectionUnavailable } from '@/features/health/components/connection-unavailable'
import { RetryAction } from '@/components/shared/retry-action'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { PolicyRealtimeBridge } from '@/features/realtime/policy-realtime-bridge'
import { TeamAccountShell } from '@/features/team-workspace/team-context-shell'
import { validTeamId } from '@/features/access-management/route-state'
import { isWorkspacePath } from '@/features/team-workspace/workspace-state'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PreferencesSync, AuthenticatedPortalShell } from '@/features/account'
import {
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { hasInvitationContinuation } from '@/features/invitations/api/invitation-link'
import { Skeleton } from '@/components/ui/skeleton'
import { useTheme } from '@/lib/theme-context'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AuthLayout, GuestAuthFrame } from './auth-layout'
import { AuthLanguageProvider } from './auth-language'
import { useAuthLanguage } from './auth-language-context'
import { LogoutProvider, sessionContext } from './auth-session-context'
import { logout } from '../api/auth-client'
import { signInGreetingTracker } from '../api/sign-in-greeting'
import { contextSwitchTracker } from '@/features/team-workspace/context-switch-feedback'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  recoveryReceiptContext,
  canContinueToRecoverySecurity,
  type RecoveryReceipt,
} from './recovery-receipt'
import { RecoverySuccess } from './recovery-success'
import { SessionExitPending } from './session-exit-pending'
import {
  authBoundaryIdentity,
  sessionKey,
  useAuthBoundary,
  useAuthSession,
  useSessionRefresh,
} from '../api/use-auth-session'
import {
  type Session,
  ownsAuthFlowPath,
  isSelfAccountPath,
  permitsSessionPath,
  sessionRoutes,
} from '../api/session-state'
export function AuthSessionBoundary() {
  return (
    <AuthLanguageProvider>
      <AuthFlowPage />
    </AuthLanguageProvider>
  )
}

function PortalSessionPending({ label }: { label: string }) {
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
          <div className="space-y-3 pt-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-8 w-5/6" />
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
          <div className="space-y-3 rounded-xl border bg-card p-5">
            <Skeleton className="h-7 w-40 max-w-full" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
        </main>
        <footer className="portal-content-footer">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-12" />
        </footer>
      </div>
    </div>
  )
}

function usesSharedGuestChrome(path: string) {
  return [
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
  ].includes(path)
}

function AuthFlowPage() {
  const { t, setAccountLanguage } = useAuthLanguage()
  const { setAccountTheme } = useTheme()
  const descriptor = useApplicationDescriptor()
  const query = useAuthSession()
  const client = useQueryClient()
  const [authorityGeneration, setAuthorityGeneration] = useState(0)
  const browserOnline = useBrowserOnline()
  const health = useHealth(true)
  const transientSessionError =
    query.isError &&
    (query.error instanceof ApiTransportError ||
      (query.error instanceof ApiHttpError && query.error.status >= 500))
  const authoritativeFailure = query.isError && !transientSessionError
  const boundaryReady = useAuthBoundary(
    authoritativeFailure ? undefined : query.data,
    authorityGeneration,
  )
  const interruption = !browserOnline || health.isError || transientSessionError
  const [suspended, setSuspended] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const recheckActive = useRef(false)
  const recoveryAttempted = useRef(false)
  if (interruption && !suspended) setSuspended(true)
  async function recheck() {
    if (recheckActive.current || !navigator.onLine) return
    recheckActive.current = true
    setRechecking(true)
    try {
      const [nextHealth, nextSession] = await Promise.all([
        health.refetch(),
        query.refetch(),
      ])
      if (nextHealth.isSuccess && nextSession.isSuccess && navigator.onLine) {
        const sameIdentity =
          authBoundaryIdentity(query.data) ===
          authBoundaryIdentity(nextSession.data)
        if (
          query.data &&
          sameIdentity &&
          (query.data.state === 'authenticated' ||
            query.data.state === 'team_workspace')
        ) {
          const outcome = await reconcilePrivateReads(client)
          if (
            !navigator.onLine ||
            outcome === 'blocked' ||
            authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) !==
              authBoundaryIdentity(nextSession.data)
          )
            return
          if (outcome === 'denied') {
            // A scoped denial may happen without global capability changes.
            // Remount only after the auth boundary purges all old private data.
            setAuthorityGeneration((value) => value + 1)
          }
        }
        setSuspended(false)
      }
    } finally {
      setRechecking(false)
      recheckActive.current = false
    }
  }
  useEffect(() => {
    if (!browserOnline || health.isError) {
      recoveryAttempted.current = false
      return
    }
    if (suspended && !recoveryAttempted.current && health.isSuccess) {
      recoveryAttempted.current = true
      void recheck()
    }
    // Recheck explicitly only on a material reachability transition or user request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browserOnline, health.isError, health.isSuccess, suspended])
  const connectionBlocked =
    (interruption || suspended || rechecking) && !authoritativeFailure
  useLayoutEffect(() => {
    if (connectionBlocked) toast.dismiss()
  }, [connectionBlocked])
  const { pathname, search } = useLocation()
  const committedPath = useRouterState({
    select: (state) =>
      state.matches.at(-1)?.pathname ?? state.location.pathname,
  })
  const invitationContinuation = hasInvitationContinuation(pathname, search)
  const navigate = useNavigate()
  const refreshSession = useSessionRefresh()
  const exitInProgress = useRef(false)
  const [signingOut, setSigningOut] = useState(false)
  const admittedForFeedback =
    !authoritativeFailure &&
    (query.data?.state === 'authenticated' ||
      query.data?.state === 'team_workspace')
  useLayoutEffect(() => {
    if (signingOut || !admittedForFeedback) {
      toast.dismiss('portal.connection')
      toast.dismiss('portal.update')
      toast.dismiss('portal.update.guard')
    }
  }, [signingOut, admittedForFeedback])

  async function signout() {
    if (exitInProgress.current) return
    exitInProgress.current = true
    signInGreetingTracker.clear()
    contextSwitchTracker.clear()
    setSigningOut(true)
    try {
      // A failed request is ambiguous: reconcile with the server before restoring any private UI.
      try {
        await logout()
      } catch {
        /* Session reconciliation decides the outcome. */
      }
      const next = await refreshSession()
      if (next.state === 'guest') {
        await navigate({ to: '/login', replace: true, ignoreBlocker: true })
      } else {
        notifyPortal({
          operationId: 'account.signout',
          title: t('Could not sign out', 'Gagal keluar'),
          variant: 'error',
          dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
        })
      }
    } catch {
      notifyPortal({
        operationId: 'account.signout',
        title: t(
          'Could not confirm sign out',
          'Tidak dapat memastikan sesi telah berakhir',
        ),
        variant: 'error',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    } finally {
      exitInProgress.current = false
      setSigningOut(false)
    }
  }
  const session = query.data
  useEffect(() => {
    if (session && !query.isError) {
      signInGreetingTracker.observe(session)
      contextSwitchTracker.observe(session.user?.id ?? null)
    }
  }, [session, query.isError])
  const confirmedIdentity = useRef<string | null>(null)
  const observedIdentity =
    !authoritativeFailure && session
      ? session.state === 'authenticated' || session.state === 'team_workspace'
        ? (session.user?.id ?? '')
        : ''
      : null
  const [rememberedContext, setRememberedContext] = useState<{
    owner: string | null
    teamId?: string
  }>({ owner: null })
  const pathTeam = pathname.match(/^\/workspace\/([^/]+)$/)?.[1]
  const personalPath =
    isSelfAccountPath(pathname) || pathname === '/guide' || pathname === '/help'
  const contextOwner = observedIdentity || null
  const lastContext =
    contextOwner && validTeamId(pathTeam)
      ? pathTeam
      : contextOwner && rememberedContext.owner === contextOwner && personalPath
        ? rememberedContext.teamId
        : undefined
  if (
    rememberedContext.owner !== contextOwner ||
    rememberedContext.teamId !== lastContext
  )
    setRememberedContext({ owner: contextOwner, teamId: lastContext })
  useLayoutEffect(() => {
    if (observedIdentity === null) return
    if (
      !observedIdentity ||
      (confirmedIdentity.current !== null &&
        confirmedIdentity.current !== observedIdentity)
    ) {
      setAccountTheme(null)
      setAccountLanguage(null)
    }
    confirmedIdentity.current = observedIdentity
  }, [observedIdentity, setAccountTheme, setAccountLanguage])
  const [receipt, setReceipt] = useState<RecoveryReceipt | null>(null)
  const checking =
    (session?.state === 'authenticated' ||
      session?.state === 'team_workspace') &&
    query.isFetching
  useLayoutEffect(() => {
    if (checking || signingOut)
      document.documentElement.dataset.portalCheckingSession = 'true'
    else delete document.documentElement.dataset.portalCheckingSession
    return () => {
      delete document.documentElement.dataset.portalCheckingSession
    }
  }, [checking, signingOut])
  if (signingOut)
    return (
      <SessionExitPending
        name={descriptor.data?.name ?? 'Portal'}
        logo={descriptor.data?.brand?.logo}
      />
    )
  if (!ownsAuthFlowPath(pathname)) return null
  if (
    authoritativeFailure &&
    query.error instanceof ApiHttpError &&
    query.error.status === 401 &&
    pathname !== '/login'
  )
    return <Navigate to="/login" replace />
  if (authoritativeFailure)
    return (
      <AuthLayout full>
        <main className="flex flex-1 items-center justify-center px-4">
          <PortalErrorPanel
            code={
              query.error instanceof ApiHttpError && query.error.status === 403
                ? 403
                : query.error instanceof ApiHttpError &&
                    query.error.status === 429
                  ? 429
                  : 'unexpected'
            }
            codeLabel={t('Error', 'Kesalahan')}
            standalone

            title={
              query.error instanceof ApiHttpError && query.error.status === 429
                ? t('Try again shortly', 'Coba lagi nanti')
                : query.error instanceof ApiHttpError &&
                    query.error.status === 403
                  ? t('Access restricted', 'Akses dibatasi')
                  : t('Cannot check your session', 'Tidak dapat memeriksa sesi')
            }
            description={t(
              'Your access has not been confirmed. Try checking your session again.',
              'Akses Anda belum terkonfirmasi. Coba periksa kembali sesi Anda.',
            )}
            actions={
              <RetryAction
                retry={() => void query.refetch()}
                until={
                  query.error instanceof ApiHttpError &&
                  query.error.status === 429 &&
                  query.error.retryAfterSeconds
                    ? query.errorUpdatedAt +
                      query.error.retryAfterSeconds * 1000
                    : undefined
                }
                translate={t}
              />
            }
          />
        </main>
      </AuthLayout>
    )
  const admitted =
    session?.state === 'authenticated' || session?.state === 'team_workspace'
  if (connectionBlocked && (!admitted || !boundaryReady))
    return (
      <ConnectionUnavailable
        offline={!browserOnline}
        checking={rechecking}
        retry={() => void recheck()}
      />
    )
  if (
    !connectionBlocked &&
    receipt &&
    pathname === '/two-factor-challenge' &&
    session &&
    (session.state === 'two_factor_challenge' ||
      session.user?.id === receipt.userId)
  )
    return (
      <RecoverySuccess
        receipt={receipt}
        currentSession={session}
        sessionChecking={query.isFetching}
        onFinish={async (viewRecovery, refreshedSession) => {
          if (
            viewRecovery &&
            canContinueToRecoverySecurity(receipt, refreshedSession)
          ) {
            await navigate({ to: '/account/security', replace: true })
          }
          // Required sign-in steps still resolve through the normal boundary.
          setReceipt(null)
        }}
      />
    )
  if (
    receipt &&
    (pathname !== '/two-factor-challenge' ||
      session?.state === 'guest' ||
      (session?.user && session.user.id !== receipt.userId))
  )
    setReceipt(null)
  const workspaceLoading = (
    <PortalSessionPending label={t('Checking session', 'Memeriksa sesi')} />
  )
  const loading = permitsSessionPath('authenticated', pathname) ? (
    workspaceLoading
  ) : (
    <AuthLayout>
      <div
        role="status"
        aria-label={t('Checking session', 'Memeriksa sesi')}
        className="space-y-4"
      >
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </AuthLayout>
  )
  if (!session || !boundaryReady || descriptor.isPending) return loading
  const route = sessionRoutes[session.state]
  if (
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    pathname === '/help'
  )
    return <Navigate to="/guide" search={{ topic: undefined }} replace />
  if (invitationContinuation) {
    // Preserve only a fixed non-secret intent. All ordinary identity gates
    // remain authoritative; the invitation review decides actual eligibility.
    if (
      session.state === 'authenticated' ||
      session.state === 'access_required' ||
      session.state === 'team_workspace'
    )
      return <Navigate to="/invitation" replace />
    if (!permitsSessionPath(session.state, pathname)) {
      // Cancelling challenge or signing out invalidates the server claim.
      if (session.state === 'guest') return <Navigate to="/login" replace />
      return (
        <Navigate
          to={sessionRoutes[session.state]}
          search={{ invitation: 'continue' }}
          replace
        />
      )
    }
  }
  if (!permitsSessionPath(session.state, pathname))
    return <Navigate to={route} replace />
  return (
    <LogoutProvider value={() => void signout()}>
      <recoveryReceiptContext.Provider value={setReceipt}>
        <sessionContext.Provider value={session}>
          <PolicyRealtimeBridge
            session={session}
            context={
              lastContext ?? (isWorkspacePath(pathname) ? 'workspace' : 'app')
            }
          >
            {admitted && (
              <>
                <ConnectionFeedback blocked={connectionBlocked} />
                <PortalUpdateFeedback blocked={connectionBlocked} />
              </>
            )}
            {connectionBlocked && admitted && (
              <ConnectionUnavailable
                offline={!browserOnline}
                checking={rechecking}
                retry={() => void recheck()}
                retained
              />
            )}
            <div hidden={connectionBlocked} inert={connectionBlocked}>
              {(session.state === 'team_workspace' ||
                (session.state === 'authenticated' && !!lastContext)) &&
              (isSelfAccountPath(pathname) || pathname === '/guide') ? (
                <>
                  {checking && workspaceLoading}
                  <div hidden={checking} inert={checking}>
                    <PreferencesSync
                      key={session.user?.id}
                      fallback={workspaceLoading}
                      greetingReady={!checking}
                    >
                      <TeamAccountShell contextId={lastContext}>
                        <Outlet />
                      </TeamAccountShell>
                    </PreferencesSync>
                  </div>
                </>
              ) : (session.state === 'team_workspace' ||
                  (session.state === 'authenticated' &&
                    isWorkspacePath(pathname))) &&
                isWorkspacePath(pathname) ? (
                <>
                  {checking && workspaceLoading}
                  <div hidden={checking} inert={checking}>
                    <PreferencesSync
                      key={session.user?.id}
                      fallback={workspaceLoading}
                      greetingReady={!checking}
                    >
                      <Outlet />
                    </PreferencesSync>
                  </div>
                </>
              ) : session.state === 'authenticated' &&
                pathname !== '/invitation' ? (
                <>
                  {checking && workspaceLoading}
                  <div hidden={checking} inert={checking}>
                    <PreferencesSync
                      key={session.user?.id}
                      fallback={workspaceLoading}
                      greetingReady={!checking}
                    >
                      <AuthenticatedPortalShell>
                        <Outlet />
                      </AuthenticatedPortalShell>
                    </PreferencesSync>
                  </div>
                </>
              ) : session.state === 'guest' &&
                usesSharedGuestChrome(committedPath) ? (
                <GuestAuthFrame path={committedPath}>
                  <Outlet />
                </GuestAuthFrame>
              ) : (
                <Outlet />
              )}
            </div>
          </PolicyRealtimeBridge>
        </sessionContext.Provider>
      </recoveryReceiptContext.Provider>
    </LogoutProvider>
  )
}
