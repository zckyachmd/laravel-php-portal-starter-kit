import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { useAuthLanguage } from '@/features/auth'

export function SettingsError({
  code,
  retry,
}: {
  code: 403 | 500
  retry?: () => void
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="portal-error-center">
      <PortalErrorPanel
        code={code}
        codeLabel={t('Error', 'Kesalahan')}
        title={
          code === 403
            ? t('Access restricted', 'Akses dibatasi')
            : t('Something went wrong', 'Terjadi kesalahan')
        }
        description={
          code === 403
            ? t(
                'Your current account does not have permission to open this area. Return to your permitted workspace or contact an administrator if you expected access.',
                'Akun Anda tidak memiliki izin untuk membuka area ini. Kembali ke ruang kerja yang diizinkan atau hubungi administrator jika seharusnya memiliki akses.',
              )
            : t(
                'We could not load this page right now. Try reloading the page or return to your dashboard.',
                'Halaman belum dapat dimuat. Coba muat ulang atau kembali ke dasbor.',
              )
        }
        actions={
          code === 403 ? (
            <>
              <Button asChild>
                <Link to="/dashboard">
                  {t('Back to dashboard', 'Kembali ke dasbor')}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/guide">{t('Get help', 'Bantuan')}</Link>
              </Button>
            </>
          ) : (
            <>
              <Button onClick={retry}>{t('Try again', 'Coba lagi')}</Button>
              <Button asChild variant="outline">
                <Link to="/dashboard">
                  {t('Back to dashboard', 'Kembali ke dasbor')}
                </Link>
              </Button>
            </>
          )
        }
      />
    </div>
  )
}
