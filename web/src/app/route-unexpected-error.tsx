import type { ErrorComponentProps } from '@tanstack/react-router'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { AuthLanguageProvider } from '@/features/auth/components/auth-language'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { Button } from '@/components/ui/button'

function ErrorContent() {
  const { t } = useAuthLanguage()
  return (
    <AuthLayout full>
      <main className="flex flex-1 items-center justify-center px-4">
        <PortalErrorPanel
          code="unexpected"
          standalone
          codeLabel={null}
          title={t('We couldn’t load this page', 'Halaman tidak dapat dimuat')}
          description={t(
            'Reload this page. Check whether interrupted changes were saved before repeating them.',
            'Muat ulang halaman ini. Periksa apakah perubahan yang terputus sudah tersimpan sebelum mengulanginya.',
          )}
          actions={
            <>
              <Button onClick={() => window.location.reload()}>
                {t('Reload', 'Muat ulang')}
              </Button>
              <Button variant="text" onClick={() => window.history.back()}>
                {t('Go back', 'Kembali')}
              </Button>
            </>
          }
        />
      </main>
    </AuthLayout>
  )
}
export function RouteUnexpectedError(_props: ErrorComponentProps) {
  return (
    <AuthLanguageProvider>
      <ErrorContent />
    </AuthLanguageProvider>
  )
}
