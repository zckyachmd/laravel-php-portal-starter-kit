import { useLayoutEffect } from 'react'
import { PreferencesSync, AuthenticatedPortalShell } from '@/features/account'
import { Link, Navigate, Outlet, useLocation } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthLayout, AuthHeading } from './auth-layout'
import { AuthLanguageProvider } from './auth-language'
import { useAuthLanguage } from './auth-language-context'
import { sessionContext } from './auth-session-context'
import { useAuthBoundary, useAuthSession } from '../api/use-auth-session'
import {
  ownsAuthFlowPath,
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

function AuthFlowPage() {
  const { t } = useAuthLanguage()
  const query = useAuthSession()
  const boundaryReady = useAuthBoundary(query.isError ? undefined : query.data)
  const { pathname } = useLocation()
  const session = query.data
  const checking = session?.state === 'authenticated' && query.isFetching
  useLayoutEffect(() => {
    if (checking)
      document.documentElement.dataset.portalCheckingSession = 'true'
    else delete document.documentElement.dataset.portalCheckingSession
    return () => {
      delete document.documentElement.dataset.portalCheckingSession
    }
  }, [checking])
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
  const loading = (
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
  if (!session || !boundaryReady) return loading
  const route = sessionRoutes[session.state]
  if (!permitsSessionPath(session.state, pathname))
    return <Navigate to={route} replace />
  return (
    <sessionContext.Provider value={session}>
      {session.state === 'authenticated' ? (
        <>
          {checking && loading}
          <div hidden={checking} inert={checking}>
            <PreferencesSync>
              <AuthenticatedPortalShell>
                <Outlet />
              </AuthenticatedPortalShell>
            </PreferencesSync>
          </div>
        </>
      ) : (
        <Outlet />
      )}
    </sessionContext.Provider>
  )
}
