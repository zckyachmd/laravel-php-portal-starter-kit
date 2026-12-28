import { ExternalLink } from 'lucide-react'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import google from './assets/v7-google-authenticator.png'
import microsoft from './assets/v7-microsoft-authenticator.png'
import twofas from './assets/v7-2fas-auth.png'

const apps = [
  {
    name: 'Google Authenticator',
    image: google,
    href: 'https://support.google.com/accounts/answer/1066447',
  },
  {
    name: 'Microsoft Authenticator',
    image: microsoft,
    href: 'https://support.microsoft.com/en-us/authenticator/how-to-add-your-accounts-to-microsoft-authenticator',
  },
  { name: '2FAS Auth', image: twofas, href: 'https://2fas.com/auth/' },
]

export function AuthenticatorApps({
  language,
  id,
  compact = false,
  showRecoveryHint = true,
}: {
  language: 'en' | 'id'
  id?: string
  compact?: boolean
  showRecoveryHint?: boolean
}) {
  const t = (en: string, ind: string) => (language === 'id' ? ind : en)
  return (
    <Card
      id={id}
      size={compact ? 'sm' : 'default'}
      className="min-w-0 scroll-mt-4"
    >
      <CardHeader>
        <CardTitle>
          {t('Authenticator apps', 'Aplikasi autentikator')}
        </CardTitle>
        <CardDescription>
          {t(
            'Use any app that supports six-digit time-based codes (TOTP).',
            'Gunakan aplikasi apa pun yang mendukung kode enam digit berbasis waktu (TOTP).',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y border-y">
          {apps.map(({ name, image, href }) => (
            <li key={name} className="flex items-center gap-3 py-3">
              <img
                src={image}
                alt=""
                className="size-9 shrink-0 rounded-lg border object-contain bg-white p-0.5"
                width={36}
                height={36}
                decoding="async"
                loading="lazy"
              />
              <div className="min-w-0">
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-6 items-center gap-1 font-medium break-words underline underline-offset-2 hover:text-sidebar-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {name}{' '}
                  <ExternalLink
                    aria-hidden="true"
                    className="size-3 shrink-0"
                  />
                  <span className="sr-only">
                    {t('(opens in a new tab)', '(dibuka di tab baru)')}
                  </span>
                </a>
                <p className="text-xs text-muted-foreground">Android · iOS</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="space-y-1">
          <p className="font-medium">
            {t(
              'Already use another TOTP app?',
              'Sudah menggunakan aplikasi TOTP lain?',
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {t(
              'Scan the QR or enter the key manually. No specific provider is required.',
              'Pindai QR atau masukkan kunci secara manual. Tidak ada penyedia yang wajib digunakan.',
            )}
          </p>
        </div>
        {showRecoveryHint && (
          <div className="border-t pt-4 space-y-1">
            <p className="font-medium">
              {t('Save your recovery codes', 'Simpan kode pemulihan')}
            </p>
            <p className="text-sm text-muted-foreground">
              {t(
                'Codes help you recover access if the authenticator is unavailable.',
                'Kode membantu memulihkan akses jika autentikator tidak tersedia.',
              )}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
