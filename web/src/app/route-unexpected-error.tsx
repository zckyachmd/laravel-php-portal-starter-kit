import type { ErrorComponentProps } from '@tanstack/react-router'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { AuthLanguageProvider } from '@/features/auth/components/auth-language'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { Button } from '@/components/ui/button'

function ErrorContent({ reset }: Pick<ErrorComponentProps, 'reset'>) {
  const { t } = useAuthLanguage()
  return (
    <AuthLayout full>
      <main className="flex flex-1 items-center justify-center px-4">
        <PortalErrorPanel
          code="unexpected"
          standalone
          codeLabel={t('Page unavailable', 'Halaman tidak tersedia')}
          title={t('We couldn’t load this page', 'Halaman tidak dapat dimuat')}
          description={t(
            'Try again, or reload if the page still cannot open. Check the outcome of any interrupted changes before retrying them.',
            'Coba lagi, atau muat ulang jika halaman tetap tidak dapat dibuka. Periksa hasil perubahan yang terputus sebelum mencobanya kembali.',
          )}
          actions={
            <>
              <Button onClick={reset}>{t('Try again', 'Coba lagi')}</Button>
              <Button
                variant="outline"
                onClick={() => window.location.reload()}
              >
                {t('Reload', 'Muat ulang')}
              </Button>
              <Button variant="ghost" onClick={() => window.history.back()}>
                {t('Go back', 'Kembali')}
              </Button>
            </>
          }
        />
      </main>
    </AuthLayout>
  )
}
export function RouteUnexpectedError(props: ErrorComponentProps) {
  return (
    <AuthLanguageProvider>
      <ErrorContent reset={props.reset} />
    </AuthLanguageProvider>
  )
}
