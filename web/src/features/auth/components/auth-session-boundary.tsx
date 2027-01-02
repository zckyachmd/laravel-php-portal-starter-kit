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
import { PortalSessionPending } from '@/components/shared/portal-session-pending'
import { projectedDashboardMetricCount } from '@/features/dashboard/dashboard-loading-state'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { PolicyRealtimeBridge } from '@/features/realtime/policy-realtime-bridge'
import { usePortalTabSync } from '@/features/realtime/use-portal-tab-sync'
import { TeamAccountShell } from '@/features/team-workspace/team-context-shell'
import { validTeamId } from '@/features/access-management/route-state'
import { isWorkspacePath } from '@/features/team-workspace/workspace-state'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { PreferencesSync, AuthenticatedPortalShell } from '@/features/account'
import { PortalPushProvider } from '@/features/account/components/portal-push-preferences'
import { ExportFeedbackProvider } from '@/features/account/components/export-feedback'
import {
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { hasInvitationContinuation } from '@/features/invitations/api/invitation-link'
import { AuthScreenLoading } from '@/components/shared/auth-screen-loading'
import { useTheme } from '@/lib/theme-context'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AuthLayout, GuestAuthFrame } from './auth-layout'
import { authRouteGeometry } from './auth-layout-geometry'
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
import {
  authBoundaryIdentity,
  sessionKey,
  useAuthBoundary,
  useAuthOptions,
  useAuthSession,
  useSessionRefresh,
} from '../api/use-auth-session'
import {
  type Session,
  type AccessRevisionRequirement,
  accessRevisionPending,
  authPendingPath,
  blocksStaleAuthOutlet,
  isPrivateQueryKey,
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
  usePortalTabSync(query.isError ? undefined : query.data)
  const client = useQueryClient()
  const [authorityGeneration, setAuthorityGeneration] = useState(0)
  const [requiredRevision, setRequiredRevision] =
    useState<AccessRevisionRequirement | null>(null)
  const receivedRevision = useRef<AccessRevisionRequirement | null>(null)
  const onAuthorizationRevision = useCallback(
    (accountId: string, version: number) => {
      const current = client.getQueryData<Session>(sessionKey)
      if (
        !current?.user ||
        current.user.id !== accountId ||
        current.user.access_revision >= version ||
        (current.state !== 'authenticated' &&
          current.state !== 'team_workspace')
      )
        return
      if (
        receivedRevision.current?.accountId === accountId &&
        receivedRevision.current.version >= version
      )
        return
      const requirement = { accountId, version }
      receivedRevision.current = requirement
      // A committed external authorization change is an immediate privacy boundary.
      flushSync(() => setRequiredRevision(requirement))
      void Promise.all([
        client.cancelQueries({ queryKey: sessionKey, exact: true }),
        client.cancelQueries({
          predicate: (q) => isPrivateQueryKey(q.queryKey),
        }),
      ]).then(() =>
        client.invalidateQueries({ queryKey: sessionKey, exact: true }),
      )
    },
    [client],
  )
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
  // Options are account-sensitive and share the private-query purge. Only
  // prepare them after a verified guest boundary, never during reconciliation.
  useAuthOptions({
    enabled:
      boundaryReady &&
      !authoritativeFailure &&
      query.data?.state === 'guest' &&
      pathname === '/login',
  })
  const committedPath = useRouterState({
    select: (state) => {
      const match = state.matches.at(-1)
      return match?.status === 'pending'
        ? (state.resolvedLocation?.pathname ?? state.location.pathname)
        : (match?.pathname ?? state.location.pathname)
    },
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
  const pathTeam = committedPath.match(
    /^\/workspace\/([^/]+)(?:\/announcements(?:\/manage)?|\/chat)?$/,
  )?.[1]
  const personalPath =
    isSelfAccountPath(committedPath) ||
    committedPath === '/guide' ||
    committedPath === '/help'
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
  const requestedTeam = pathname.match(
    /^\/workspace\/([^/]+)(?:\/announcements(?:\/manage)?|\/chat)?$/,
  )?.[1]
  const requestedPersonal =
    isSelfAccountPath(pathname) || pathname === '/guide' || pathname === '/help'
  const committedScope =
    lastContext ?? (isWorkspacePath(committedPath) ? 'workspace' : 'app')
  const requestedScope = validTeamId(requestedTeam)
    ? requestedTeam
    : requestedPersonal
      ? (lastContext ?? 'app')
      : isWorkspacePath(pathname)
        ? 'workspace'
        : 'app'
  const switchingScope =
    admittedForFeedback &&
    pathname !== committedPath &&
    requestedScope !== committedScope

  const authorizationPending = accessRevisionPending(session, requiredRevision)
  const checking =
    (session?.state === 'authenticated' ||
      session?.state === 'team_workspace') &&
    (query.isFetching || authorizationPending)
  useLayoutEffect(() => {
    if (checking || signingOut || switchingScope)
      document.documentElement.dataset.portalCheckingSession = 'true'
    else delete document.documentElement.dataset.portalCheckingSession
    return () => {
      delete document.documentElement.dataset.portalCheckingSession
    }
  }, [checking, signingOut, switchingScope])
  useLayoutEffect(() => {
    if (authorizationPending) toast.dismiss()
  }, [authorizationPending])
  if (signingOut)
    return (
      <AuthLayout split hidePreferences hideHelp>
        <AuthScreenLoading label={t('Signing out…', 'Sedang keluar…')} />
      </AuthLayout>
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
  const pendingPath = authPendingPath(
    session?.state,
    pathname,
    invitationContinuation,
  )
  const workspaceLoading =
    authorizationPending && !query.isFetching ? (
      <AuthLayout full>
        <main className="flex flex-1 items-center justify-center px-4">
          <PortalErrorPanel
            code="unexpected"
            codeLabel={null}
            standalone
            title={t('Checking updated access', 'Memeriksa perubahan akses')}
            description={t(
              'Your updated access is not confirmed yet.',
              'Perubahan akses Anda belum terkonfirmasi.',
            )}
            actions={
              <RetryAction retry={() => void query.refetch()} translate={t} />
            }
          />
        </main>
      </AuthLayout>
    ) : (
      <PortalSessionPending
        dashboardMetricCount={
          pendingPath === '/dashboard'
            ? session?.state === 'authenticated' && !authorizationPending
              ? projectedDashboardMetricCount(session.capabilities)
              : 0
            : undefined
        }
        label={
          authorizationPending
            ? t('Checking updated access', 'Memeriksa perubahan akses')
            : t('Checking session', 'Memeriksa sesi')
        }
      />
    )
  const loading =
    pendingPath !== '/invitation' &&
    permitsSessionPath('authenticated', pendingPath) ? (
      workspaceLoading
    ) : (
      <AuthLayout {...authRouteGeometry(pendingPath)}>
        <AuthScreenLoading label={t('Checking session', 'Memeriksa sesi')} />
      </AuthLayout>
    )
  if (
    !session ||
    !boundaryReady ||
    ((session.state === 'authenticated' ||
      session.state === 'team_workspace') &&
      descriptor.isPending)
  )
    return loading
  const route = sessionRoutes[session.state]
  if (
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    pathname === '/help'
  )
    return (
      <>
        <Navigate to="/guide" search={{ topic: undefined }} replace />
        {loading}
      </>
    )
  if (invitationContinuation) {
    // Preserve only a fixed non-secret intent. All ordinary identity gates
    // remain authoritative; the invitation review decides actual eligibility.
    if (
      session.state === 'authenticated' ||
      session.state === 'access_required' ||
      session.state === 'team_workspace'
    )
      return (
        <>
          <Navigate
            to="/invitation"
            search={{ invitation: 'continue' }}
            replace
          />
          {loading}
        </>
      )
    if (!permitsSessionPath(session.state, pathname)) {
      // Cancelling challenge or signing out invalidates the server claim.
      if (session.state === 'guest')
        return (
          <>
            <Navigate to="/login" replace />
            {loading}
          </>
        )
      return (
        <>
          <Navigate
            to={sessionRoutes[session.state]}
            search={{ invitation: 'continue' }}
            replace
          />
          {loading}
        </>
      )
    }
  }
  if (!permitsSessionPath(session.state, pathname))
    return (
      <>
        <Navigate to={route} replace />
        {loading}
      </>
    )
  if (blocksStaleAuthOutlet(session.state, pathname, committedPath))
    return loading

  return (
    <LogoutProvider value={() => void signout()}>
      <recoveryReceiptContext.Provider value={setReceipt}>
        <sessionContext.Provider value={session}>
          <PortalPushProvider
            key={admitted ? session.user?.id : 'guest'}
            accountId={admitted ? (session.user?.id ?? '') : ''}
            accessRevision={
              admitted ? session.user?.access_revision : undefined
            }
          >
            <PolicyRealtimeBridge
              session={session}
              onAuthorizationRevision={onAuthorizationRevision}
            >
              <ExportFeedbackProvider
                session={session}
                blocked={connectionBlocked}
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
                {!connectionBlocked && switchingScope && (
                  <PortalSessionPending
                    label={t('Changing workspace', 'Memuat ruang kerja')}
                  />
                )}
                <div
                  hidden={connectionBlocked || switchingScope}
                  inert={connectionBlocked || switchingScope}
                >
                  {(session.state === 'team_workspace' ||
                    (session.state === 'authenticated' && !!lastContext)) &&
                  (isSelfAccountPath(committedPath) ||
                    committedPath === '/guide') ? (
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
                        isWorkspacePath(committedPath))) &&
                    isWorkspacePath(committedPath) ? (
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
                    committedPath !== '/invitation' ? (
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
              </ExportFeedbackProvider>
            </PolicyRealtimeBridge>
          </PortalPushProvider>
        </sessionContext.Provider>
      </recoveryReceiptContext.Provider>
    </LogoutProvider>
  )
}
