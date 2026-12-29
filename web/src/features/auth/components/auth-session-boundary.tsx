import { PolicyRealtimeBridge } from '@/features/realtime/policy-realtime-bridge'
import { TeamAccountShell } from '@/features/team-workspace/team-context-shell'
import { validTeamId } from '@/features/access-management/route-state'
import { isWorkspacePath } from '@/features/team-workspace/workspace-state'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PreferencesSync, AuthenticatedPortalShell } from '@/features/account'
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { hasInvitationContinuation } from '@/features/invitations/api/invitation-link'
import { Skeleton } from '@/components/ui/skeleton'
import { useTheme } from '@/lib/theme-context'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { AuthLayout, AuthHeading, GuestAuthFrame } from './auth-layout'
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
  useAuthBoundary,
  useAuthSession,
  useSessionRefresh,
} from '../api/use-auth-session'
import {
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
  const boundaryReady = useAuthBoundary(query.isError ? undefined : query.data)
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
    !query.isError && session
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
  if (query.isError)
    return (
      <AuthLayout>
        <AuthHeading
          title={t('Cannot check your session', 'Tidak dapat memeriksa sesi')}
          description={t(
            'The authentication service is not responding. Your access has not been confirmed.',
            'Layanan autentikasi tidak merespons. Akses Anda belum terkonfirmasi.',
          )}
        />
        <Button className="w-full" onClick={() => void query.refetch()}>
          {t('Try again', 'Coba lagi')}
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link to="/health">
            {t('Check API health', 'Periksa status API')}
          </Link>
        </Button>
      </AuthLayout>
    )
  if (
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
          </PolicyRealtimeBridge>
        </sessionContext.Provider>
      </recoveryReceiptContext.Provider>
    </LogoutProvider>
  )
}
