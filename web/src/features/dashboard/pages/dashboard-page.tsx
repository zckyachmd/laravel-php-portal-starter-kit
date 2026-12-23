import { Link } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AuthLayout,
  AuthHeading,
  AuthError,
  WorkingButton,
  SignOutButton,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  useSessionIdentity,
} from '@/features/auth'
import { usePortalAccess } from '@/features/access'
export function DashboardPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  const access = usePortalAccess(session.user?.id ?? '')
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  if (access.isPending || access.isError)
    return (
      <AuthLayout>
        <AuthHeading
          title={
            access.isPending || access.isFetching
              ? t('Checking workspace access', 'Memeriksa akses ruang kerja')
              : t(
                  'Workspace access could not be confirmed',
                  'Akses ruang kerja tidak dapat dikonfirmasi',
                )
          }
          description={t(
            'Access is checked by the server before the workspace opens.',
            'Akses diperiksa oleh server sebelum ruang kerja dibuka.',
          )}
        />
        {access.isPending || access.isFetching ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <>
            <AuthError error={action.error} />
            <WorkingButton
              className="w-full"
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
          </>
        )}
      </AuthLayout>
    )
  return (
    <div className="w-full space-y-5">
      <Card className="rounded-[var(--portal-radius-panel)] shadow-[var(--portal-shadow-panel)]">
        <CardHeader>
          <CardTitle>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t('Dashboard', 'Dasbor')}
            </h1>
          </CardTitle>
          <CardDescription>
            {t('Welcome', 'Selamat datang')}, {session.user?.name}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert role="status">
            <ShieldCheck aria-hidden="true" />
            <AlertDescription>
              {t(
                'Your workspace access has been confirmed by the server.',
                'Akses ruang kerja Anda telah dikonfirmasi oleh server.',
              )}
            </AlertDescription>
          </Alert>
          <p className="text-sm text-muted-foreground">
            {t(
              'Your email is verified and your access is active. Manage your personal profile, display preferences and sign-in security from My Account.',
              'Email Anda telah terverifikasi dan akses Anda aktif. Kelola profil pribadi, preferensi tampilan, dan keamanan masuk dari Akun Saya.',
            )}
          </p>
          <Button asChild>
            <Link to="/account/profile">{t('My account', 'Akun saya')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/health">{t('API health', 'Status API')}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
