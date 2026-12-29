import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useState, type ReactNode } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronRight,
  CircleHelp,
  KeyRound,
  Mail,
  Search,
  Settings2,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { AuthHeader, AuthFooter } from '../components/auth-layout'
import { useAuthLanguage } from '../components/auth-language-context'
import { useSessionIdentity } from '../components/auth-session-context'
import { sessionRoutes, type HelpTopic } from '../api/session-state'

type Translation = (en: string, id: string) => string
type Topic = {
  key: HelpTopic
  title: string
  description: string
  icon: typeof Mail
  steps: Array<{ title: string; description: string }>
}

function topics(t: Translation): Topic[] {
  return [
    {
      key: 'signin',
      icon: KeyRound,
      title: t('Sign-in and passkeys', 'Masuk dan passkey'),
      description: t(
        'Trouble signing in or using your passkey?',
        'Kesulitan masuk atau menggunakan passkey?',
      ),
      steps: [
        {
          title: t('Check your sign-in details', 'Periksa informasi masuk'),
          description: t(
            'Use your email or username and current password.',
            'Gunakan email atau nama pengguna dan kata sandi saat ini.',
          ),
        },
        {
          title: t('Follow your device prompt', 'Ikuti petunjuk perangkat'),
          description: t(
            'If passkey is offered, use a registered security device. Never share its verification details.',
            'Jika passkey tersedia, gunakan perangkat keamanan yang telah didaftarkan. Jangan bagikan detail verifikasi.',
          ),
        },
        {
          title: t(
            'Need a password reset?',
            'Perlu mengatur ulang kata sandi?',
          ),
          description: t(
            'From sign-in, select Forgot password and request a link using your email.',
            'Pada halaman masuk, pilih Lupa kata sandi dan minta tautan menggunakan email.',
          ),
        },
      ],
    },
    {
      key: 'recovery',
      icon: ShieldCheck,
      title: t(
        'Verification and recovery codes',
        'Verifikasi dan kode pemulihan',
      ),
      description: t(
        'Use your authenticator or a recovery code safely.',
        'Gunakan autentikator atau kode pemulihan dengan aman.',
      ),
      steps: [
        {
          title: t('Enter your current code', 'Masukkan kode saat ini'),
          description: t(
            'Open your authenticator app for the six-digit code. Check device time if a code is rejected.',
            'Buka aplikasi autentikator untuk kode enam digit. Periksa waktu perangkat jika kode ditolak.',
          ),
        },
        {
          title: t(
            'Try a saved recovery code',
            'Coba kode pemulihan tersimpan',
          ),
          description: t(
            'Use a recovery code instead if offered. Each code is valid for one sign-in only.',
            'Gunakan kode pemulihan jika tersedia. Setiap kode hanya berlaku untuk satu kali masuk.',
          ),
        },
        {
          title: t('Keep codes private', 'Jaga kerahasiaan kode'),
          description: t(
            'Do not send passwords, authenticator secrets or recovery codes to anyone.',
            'Jangan kirim kata sandi, rahasia autentikator, atau kode pemulihan kepada siapa pun.',
          ),
        },
      ],
    },
    {
      key: 'email',
      icon: Mail,
      title: t('Email verification', 'Verifikasi email'),
      description: t(
        'Find the verification message or retry delivery.',
        'Temukan pesan verifikasi atau coba kirim ulang.',
      ),
      steps: [
        {
          title: t('Check your inbox', 'Periksa kotak masuk'),
          description: t(
            'Look for the verification message and open its link.',
            'Cari pesan verifikasi dan buka tautannya.',
          ),
        },
        {
          title: t(
            'Use resend if offered',
            'Gunakan kirim ulang jika tersedia',
          ),
          description: t(
            'Wait for the retry period if the action is temporarily unavailable.',
            'Tunggu masa jeda jika tindakan belum tersedia.',
          ),
        },
        {
          title: t('If email does not arrive', 'Jika email tidak sampai'),
          description: t(
            'Check spam or organization mail filtering and ask the established support channel.',
            'Periksa spam atau filter email organisasi dan hubungi kanal dukungan resmi.',
          ),
        },
      ],
    },
    {
      key: 'access',
      icon: Users,
      title: t('Getting access', 'Mendapatkan akses'),
      description: t(
        'Understand invitations and access checks.',
        'Pahami undangan dan pemeriksaan akses.',
      ),
      steps: [
        {
          title: t(
            'Complete required verification',
            'Selesaikan verifikasi yang diperlukan',
          ),
          description: t(
            'Your organization may require verified email and additional authentication.',
            'Organisasi dapat mewajibkan email terverifikasi dan autentikasi tambahan.',
          ),
        },
        {
          title: t(
            'Wait for authorized access',
            'Tunggu akses yang diotorisasi',
          ),
          description: t(
            'Verification alone does not grant roles. Contact your organization if access remains unavailable.',
            'Verifikasi tidak otomatis memberikan peran. Hubungi organisasi jika akses belum tersedia.',
          ),
        },
      ],
    },
    {
      key: 'profile',
      icon: UserRound,
      title: t('Manage your profile', 'Kelola profil'),
      description: t(
        'Update your personal details and sign-in information.',
        'Perbarui data pribadi dan informasi masuk.',
      ),
      steps: [
        {
          title: t('Edit your profile', 'Edit profil Anda'),
          description: t(
            'Open My account, then Profile and Edit profile.',
            'Buka Akun saya, lalu Profil dan Edit profil.',
          ),
        },
        {
          title: t('Verify email changes', 'Verifikasi perubahan email'),
          description: t(
            'A new email stays pending until its verification succeeds.',
            'Email baru berstatus tertunda hingga verifikasi berhasil.',
          ),
        },
      ],
    },
    {
      key: 'preferences',
      icon: Settings2,
      title: t('Personal preferences', 'Preferensi pribadi'),
      description: t(
        'Choose language, time zone and appearance.',
        'Pilih bahasa, zona waktu, dan tampilan.',
      ),
      steps: [
        {
          title: t('Open Preferences', 'Buka Preferensi'),
          description: t(
            'Select your language, time zone and appearance in My account.',
            'Pilih bahasa, zona waktu, dan tampilan di Akun saya.',
          ),
        },
        {
          title: t('Save your choices', 'Simpan pilihan Anda'),
          description: t(
            'Changes are applied after they are saved successfully.',
            'Perubahan diterapkan setelah berhasil disimpan.',
          ),
        },
      ],
    },
    {
      key: 'security',
      icon: ShieldCheck,
      title: t('Account security', 'Keamanan akun'),
      description: t(
        'Manage passwords, authenticator methods and sessions.',
        'Kelola kata sandi, autentikator dan sesi.',
      ),
      steps: [
        {
          title: t('Review your security', 'Periksa keamanan Anda'),
          description: t(
            'Open Security in My account. Only available methods and permitted actions are shown.',
            'Buka Keamanan di Akun saya. Hanya metode dan tindakan yang tersedia yang ditampilkan.',
          ),
        },
        {
          title: t('Protect recovery methods', 'Lindungi metode pemulihan'),
          description: t(
            'Keep recovery codes secure and revoke only sessions you recognize as no longer needed.',
            'Simpan kode pemulihan dengan aman dan cabut hanya sesi yang tidak diperlukan.',
          ),
        },
      ],
    },
  ]
}

function BackLink({
  children,
  to,
  topic,
}: {
  children: ReactNode
  to: '/help' | '/guide' | (typeof sessionRoutes)[keyof typeof sessionRoutes]
  topic?: HelpTopic
}) {
  return (
    <Button
      variant="ghost"
      asChild
      className="min-h-11 min-w-0 justify-start gap-2 -ml-2 px-2"
    >
      {to === '/help' || to === '/guide' ? (
        <Link to={to} search={{ topic }}>
          <ArrowLeft aria-hidden="true" />
          {children}
        </Link>
      ) : (
        <Link to={to}>
          <ArrowLeft aria-hidden="true" />
          {children}
        </Link>
      )}
    </Button>
  )
}

function HelpContent({ guide }: { guide: boolean }) {
  const { t } = useAuthLanguage()
  const descriptor = useApplicationDescriptor()
  const session = useSessionIdentity()
  const { topic } = useSearch({ strict: false })
  const [query, setQuery] = useState('')
  const path = guide ? '/guide' : '/help'
  const restricted = session.state !== 'guest'
  const returnPath = sessionRoutes[session.state]
  const returnLabel =
    session.state === 'guest'
      ? t('Back to sign in', 'Kembali masuk')
      : session.state === 'verification_required'
        ? t('Back to email verification', 'Kembali ke verifikasi email')
        : guide
          ? session.state === 'team_workspace'
            ? t('Back to workspace', 'Kembali ke ruang kerja')
            : t('Back to dashboard', 'Kembali ke dasbor')
          : t('Return to current step', 'Kembali ke langkah saat ini')
  const available = topics(t).filter((item) =>
    guide
      ? ['profile', 'preferences', 'security'].includes(item.key)
      : ['signin', 'recovery', 'access'].includes(item.key) ||
        (restricted && item.key === 'email'),
  )
  const activeTopic = available.find((item) => item.key === topic)
  const matched = available.filter((item) =>
    (item.title + ' ' + item.description)
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  )
  const title = guide
    ? t('Guide', 'Panduan')
    : restricted
      ? t('Help completing access', 'Bantuan menyelesaikan akses')
      : t('How can we help?', 'Apa yang bisa kami bantu?')
  const description = guide
    ? t(
        'Find instructions for your personal account.',
        'Temukan panduan untuk akun pribadi Anda.',
      )
    : restricted
      ? t(
          'Find a safe way to complete the current verification or access step.',
          'Temukan cara aman menyelesaikan verifikasi atau langkah akses saat ini.',
        )
      : t(
          'Find answers about signing in, verification, and getting access.',
          'Temukan jawaban tentang proses masuk, verifikasi, dan mendapatkan akses.',
        )
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1120px] flex-col gap-5 px-3 py-5 sm:px-8 sm:py-8">
      <div>
        <BackLink to={activeTopic || topic === 'support' ? path : returnPath}>
          {activeTopic || topic === 'support'
            ? t('Back to help', 'Kembali ke bantuan')
            : returnLabel}
        </BackLink>
      </div>
      {activeTopic ? (
        <>
          <header className="rounded-xl border bg-secondary p-5 sm:p-8">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {guide
                ? t('Guide', 'Panduan')
                : t('Account access', 'Akses akun')}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              {activeTopic.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {activeTopic.description}
            </p>
          </header>
          <Card className="gap-4 p-5 sm:p-6">
            <h2 className="text-lg font-semibold">
              {t('What to do', 'Langkah yang perlu dilakukan')}
            </h2>
            <ol className="space-y-5">
              {activeTopic.steps.map((step, index) => (
                <li key={step.title} className="flex min-w-0 gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-sm font-medium">
                    {index + 1}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-medium">{step.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          {activeTopic.key === 'email' && (
            <div className="rounded-lg border bg-secondary p-4 text-sm">
              {t(
                'Verification alone does not grant workspace roles.',
                'Verifikasi saja tidak memberikan peran ruang kerja.',
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button asChild className="min-h-11 flex-1 sm:flex-none">
              <Link to={returnPath}>{returnLabel}</Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="min-h-11 flex-1 sm:flex-none"
            >
              <Link to={path} search={{ topic: 'support' }}>
                {t('Get support', 'Dapatkan bantuan')}
              </Link>
            </Button>
          </div>
        </>
      ) : topic === 'support' ? (
        <Card className="gap-4 p-5 sm:p-6">
          <h1 className="text-2xl font-semibold">
            {t('Get support', 'Dapatkan bantuan')}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {descriptor.data?.support_email ? (
              <>
                {t(
                  'Contact the configured support address:',
                  'Hubungi alamat bantuan yang tersedia:',
                )}{' '}
                <a
                  className="font-medium text-foreground underline break-all"
                  href={
                    'mailto:' +
                    descriptor.data.support_email
                      .split('@')
                      .map(encodeURIComponent)
                      .join('@')
                  }
                >
                  {descriptor.data.support_email}
                </a>
              </>
            ) : (
              t(
                'Contact your organization’s established support channel.',
                'Hubungi kanal bantuan resmi organisasi Anda.',
              )
            )}
          </p>
          <p className="text-sm">
            {t(
              'Never include a password, passkey verification details, or recovery codes in a support request.',
              'Jangan sertakan kata sandi, detail verifikasi passkey, atau kode pemulihan dalam permintaan bantuan.',
            )}
          </p>
          <div>
            <BackLink to={returnPath}>{returnLabel}</BackLink>
          </div>
        </Card>
      ) : (
        <>
          <header className="space-y-4 rounded-xl border bg-secondary p-5 sm:p-8">
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {guide
                  ? t('Personal account', 'Akun pribadi')
                  : restricted
                    ? t('Account access', 'Akses akun')
                    : t('Help center', 'Pusat bantuan')}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-[34px]">
                {title}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>
            <div className="relative max-w-[620px]">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label={t('Search help topics', 'Cari topik bantuan')}
                placeholder={t('Search help topics', 'Cari topik bantuan')}
                className="min-h-11 bg-card pl-10 pr-12"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Clear search', 'Hapus pencarian')}
                  className="absolute right-0 top-0 min-h-11 min-w-11"
                  onClick={() => setQuery('')}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
          </header>
          <div className="flex items-end justify-between gap-4">
            <h2 className="text-lg font-semibold">
              {t('Help topics', 'Topik bantuan')}
            </h2>
            <span aria-live="polite" className="text-xs text-muted-foreground">
              {matched.length} {t('topics', 'topik')}
            </span>
          </div>
          {matched.length ? (
            <div
              className={
                'grid min-w-0 gap-3 ' +
                (matched.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2')
              }
            >
              {matched.map((item) => (
                <Link
                  to={path}
                  search={{ topic: item.key }}
                  key={item.key}
                  className="group grid min-h-[72px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-3 hover:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[152px] md:grid-cols-[minmax(0,1fr)_auto] md:content-start md:items-start md:p-5"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary md:col-start-1 md:row-start-1">
                    <item.icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0 space-y-1 md:col-span-2 md:row-start-2">
                    <strong className="block text-sm font-semibold">
                      {item.title}
                    </strong>
                    <span className="block text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 text-muted-foreground md:col-start-2 md:row-start-1 md:self-center"
                  />
                </Link>
              ))}
            </div>
          ) : (
            <Card className="items-center gap-3 py-9 text-center">
              <Search
                aria-hidden="true"
                className="size-8 text-muted-foreground"
              />
              <h3 className="font-semibold">
                {t('No matching topics', 'Tidak ada topik yang cocok')}
              </h3>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Try a different word or clear your search.',
                  'Gunakan kata lain atau hapus pencarian.',
                )}
              </p>
              <Button variant="outline" onClick={() => setQuery('')}>
                {t('Clear search', 'Hapus pencarian')}
              </Button>
            </Card>
          )}
          <Card className="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                <CircleHelp aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold">
                  {t('Still need help?', 'Masih perlu bantuan?')}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t(
                    'Find the appropriate support path for your organization.',
                    'Temukan jalur bantuan yang tepat untuk organisasi Anda.',
                  )}
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="outline"
              className="min-h-11 shrink-0 sm:w-auto"
            >
              <Link to={path} search={{ topic: 'support' }}>
                {t('Get support', 'Dapatkan bantuan')}
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          </Card>
        </>
      )}
    </div>
  )
}

export function HelpPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  const returnPath = sessionRoutes[session.state]
  const content =
    session.state === 'verification_required'
      ? t('Back to email verification', 'Kembali ke verifikasi email')
      : session.state === 'guest'
        ? t('Back to sign in', 'Kembali masuk')
        : t('Return to current step', 'Kembali ke langkah saat ini')
  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <AuthHeader />
      <main className="flex-1">
        <HelpContent guide={false} />
      </main>
      <AuthFooter
        end={
          <Button variant="ghost" asChild size="sm" className="min-h-11">
            <Link to={returnPath}>{content}</Link>
          </Button>
        }
      />
    </div>
  )
}

export function GuidePage() {
  return <HelpContent guide />
}
