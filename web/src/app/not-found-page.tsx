import { Link } from '@tanstack/react-router'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { Button } from '@/components/ui/button'
import { AuthFooter, AuthHeader } from '@/features/auth/components/auth-layout'
import { AuthLanguageProvider } from '@/features/auth/components/auth-language'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'

function GuestNotFound() {
  const { t } = useAuthLanguage()
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AuthHeader />
      <main className="flex flex-1 items-center justify-center p-4">
        <PortalErrorPanel
          code={404}
          codeLabel={t('Error', 'Kesalahan')}
          standalone
          title={t('Page not found', 'Halaman tidak ditemukan')}
          description={t(
            'The link you followed may have moved or is no longer available. Sign in to continue or open the help center.',
            'Tautan yang Anda buka mungkin telah dipindahkan atau tidak tersedia lagi. Masuk untuk melanjutkan atau buka pusat bantuan.',
          )}
          actions={
            <Button asChild className="min-h-11 w-full">
              <Link to="/login">
                {t('Back to sign in', 'Kembali ke halaman masuk')}
              </Link>
            </Button>
          }
        />
      </main>
      <AuthFooter />
    </div>
  )
}

export function NotFoundPage() {
  return (
    <AuthLanguageProvider>
      <GuestNotFound />
    </AuthLanguageProvider>
  )
}
