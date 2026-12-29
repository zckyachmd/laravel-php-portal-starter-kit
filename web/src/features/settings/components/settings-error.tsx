import { ApiHttpError } from '@/services/api/client'
import { RetryAction } from '@/components/shared/retry-action'
import { Link } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { useAuthLanguage } from '@/features/auth'

export function SettingsError({
  code,
  retry,
  error,
  updatedAt,
}: {
  code: 403 | 500
  retry?: () => void
  error?: unknown
  updatedAt?: number
}) {
  const { t } = useAuthLanguage()
  const rateLimited =
    code !== 403 && error instanceof ApiHttpError && error.status === 429
  const unavailable = error instanceof ApiHttpError && error.status === 404
  const displayCode = rateLimited ? 429 : unavailable ? 404 : code
  const until =
    rateLimited && error.retryAfterSeconds && updatedAt
      ? updatedAt + error.retryAfterSeconds * 1000
      : undefined
  return (
    <div className="portal-error-center">
      <PortalErrorPanel
        code={displayCode}
        codeLabel={t('Error', 'Kesalahan')}
        title={
          rateLimited
            ? t('Try again shortly', 'Coba lagi nanti')
            : unavailable
              ? t('Page not found', 'Halaman tidak ditemukan')
              : code === 403
                ? t('Access restricted', 'Akses dibatasi')
                : t('Something went wrong', 'Terjadi kesalahan')
        }
        description={
          rateLimited
            ? t(
                'Too many requests. Wait before trying again.',
                'Terlalu banyak permintaan. Tunggu sebelum mencoba kembali.',
              )
            : unavailable
              ? t(
                  'This page is unavailable. Return to a page you can access.',
                  'Halaman ini tidak tersedia. Kembali ke halaman yang dapat Anda akses.',
                )
              : code === 403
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
              <RetryAction retry={retry} until={until} translate={t} />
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
