import { Mail, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/shared/page-header'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'

type Translation = (en: string, id: string) => string

export function SupportContact({ t }: { t: Translation }) {
  const descriptor = useApplicationDescriptor()
  const address = descriptor.data?.support_email
  return (
    <article
      className="w-full min-w-0 max-w-3xl space-y-4"
      data-support-contact
    >
      <PageHeader
        title={t('Get support', 'Dapatkan bantuan')}
        description={t(
          'Find the right contact for account, access or application issues.',
          'Temukan kontak yang tepat untuk kendala akun, akses, atau aplikasi.',
        )}
      />
      <Card className="gap-0 py-0">
        <CardHeader variant="section">
          <CardTitle>
            {t('Contact your organization', 'Hubungi organisasi Anda')}
          </CardTitle>
          <CardDescription>
            {t(
              'For access or permission issues, contact the administrator responsible for your account.',
              'Untuk kendala akses atau izin, hubungi administrator penanggung jawab akun Anda.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          {descriptor.isPending ? (
            <div
              aria-busy="true"
              aria-label={t('Loading support contact', 'Memuat kontak bantuan')}
              className="space-y-2"
            >
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-11 w-36 max-w-full" />
            </div>
          ) : address && !descriptor.isError ? (
            <div className="flex min-w-0 flex-col items-start gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('Support email', 'Email bantuan')}
                </p>
                <p className="break-all text-sm font-medium">{address}</p>
              </div>
              <Button
                asChild
                variant="outline"
                className="min-h-11 w-full shrink-0 sm:w-auto"
              >
                <a
                  href={
                    'mailto:' +
                    address.split('@').map(encodeURIComponent).join('@')
                  }
                >
                  <Mail aria-hidden="true" />
                  {t('Email support', 'Kirim email bantuan')}
                </a>
              </Button>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {descriptor.isError
                ? t(
                    'The support contact could not be loaded. Use your established organization support channel.',
                    'Kontak bantuan tidak dapat dimuat. Gunakan kanal bantuan resmi organisasi Anda.',
                  )
                : t(
                    'Use your established organization support channel.',
                    'Gunakan kanal bantuan resmi organisasi Anda.',
                  )}
            </p>
          )}
        </CardContent>
      </Card>
      <Card className="gap-0 py-0">
        <CardHeader variant="section">
          <CardTitle>
            {t('What to include', 'Informasi yang perlu disertakan')}
          </CardTitle>
          <CardDescription>
            {t(
              'A few details help your organization understand and reproduce the issue.',
              'Beberapa informasi membantu organisasi Anda memahami dan mereproduksi kendala.',
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 py-4">
          <ul className="space-y-2 pl-5 text-sm leading-relaxed list-disc marker:text-muted-foreground">
            <li>
              {t(
                'The page and action you were trying to complete.',
                'Halaman dan tindakan yang ingin Anda lakukan.',
              )}
            </li>
            <li>
              {t(
                'What happened, including the visible error message if safe to share.',
                'Apa yang terjadi, termasuk pesan kesalahan jika aman untuk dibagikan.',
              )}
            </li>
            <li>
              {t(
                'When it happened, including your time zone.',
                'Kapan kendala terjadi, termasuk zona waktu Anda.',
              )}
            </li>
          </ul>
          <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                {t('Keep your account safe', 'Jaga keamanan akun Anda')}
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {t(
                  'Never include passwords, passkey verification details, authentication secrets or recovery codes. Share only information the recipient is authorized to see.',
                  'Jangan sertakan kata sandi, detail verifikasi passkey, rahasia autentikasi, atau kode pemulihan. Bagikan hanya informasi yang berhak dilihat penerima.',
                )}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </article>
  )
}
