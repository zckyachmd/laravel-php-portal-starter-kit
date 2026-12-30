import { usePageFilters } from '@/hooks/use-page-filters'
import { helpPageFilters, validateHelpSearch } from '../api/session-state'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useState, type ReactNode } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronRight,
  CircleHelp,
  BookOpen,
  Smartphone,
  Monitor,
  Layers,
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
import { cn } from '@/lib/utils'
import { AuthLayout } from '../components/auth-layout'
import { PortalInstallAction } from '../components/portal-install-action'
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
      key: 'install',
      icon: Layers,
      title: t('Use Portal as an app', 'Gunakan Portal sebagai aplikasi'),
      description: t(
        'Browser installation guidance for your device.',
        'Panduan pemasangan melalui browser untuk perangkat Anda.',
      ),
      steps: [],
    },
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
  query,
}: {
  children: ReactNode
  to: '/help' | '/guide' | (typeof sessionRoutes)[keyof typeof sessionRoutes]
  topic?: HelpTopic
  query?: string
}) {
  return (
    <Button
      variant="text"
      asChild
      className="min-h-11 min-w-0 justify-start gap-2 -ml-2 px-2"
    >
      {to === '/help' || to === '/guide' ? (
        <Link to={to} search={{ topic, q: query || undefined }}>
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

type Platform = 'ios' | 'android' | 'desktop'

function suggestedPlatform(): Platform {
  const agent = navigator.userAgent
  if (
    /iPad|iPhone|iPod/i.test(agent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(agent))
  )
    return 'ios'
  if (/Android/i.test(agent)) return 'android'
  return 'desktop'
}

function InstallArticle({ t }: { t: Translation }) {
  const [suggested] = useState(suggestedPlatform)
  const [platform, setPlatform] = useState(suggested)
  const installed =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  const steps =
    platform === 'ios'
      ? [
          [
            t('Open Safari’s page menu', 'Buka menu halaman Safari'),
            t('Choose Share.', 'Pilih Bagikan.'),
          ],
          [
            t('Add to Home Screen', 'Tambahkan ke Layar Utama'),
            t(
              'If hidden, find it under Edit Actions.',
              'Jika tersembunyi, cari di Edit Tindakan.',
            ),
          ],
          [
            t('Open as Web App', 'Buka sebagai App Web'),
            t(
              'Enable if offered, then tap Add.',
              'Aktifkan jika tersedia, lalu ketuk Tambahkan.',
            ),
          ],
        ]
      : platform === 'android'
        ? [
            [
              t('Open Chrome’s menu', 'Buka menu Chrome'),
              t(
                'Tap More beside the address bar.',
                'Ketuk Lainnya di samping bilah alamat.',
              ),
            ],
            [
              t('Install and create shortcut', 'Instal dan buat pintasan'),
              t('Choose Install if offered.', 'Pilih Instal jika tersedia.'),
            ],
          ]
        : [
            [
              t('Open the browser menu', 'Buka menu browser'),
              t(
                'In Chrome, choose Cast, save, and share.',
                'Di Chrome, pilih Transmisikan, simpan, dan bagikan.',
              ),
            ],
            [
              t('Install page as app', 'Instal halaman sebagai aplikasi'),
              t(
                'Confirm in the browser if the option is available.',
                'Konfirmasi di browser jika opsi tersedia.',
              ),
            ],
          ]
  return (
    <>
      {installed ? (
        <p className="rounded-md bg-secondary px-4 py-3 text-sm">
          {t(
            'Portal is currently open in app mode.',
            'Portal sedang dibuka dalam mode aplikasi.',
          )}
        </p>
      ) : null}
      <PortalInstallAction t={t} />
      <div
        aria-hidden="true"
        className="hidden items-center justify-center gap-8 rounded-lg border bg-secondary/60 py-5 md:flex"
      >
        <div className="grid h-24 w-40 place-items-center rounded-lg border bg-card shadow-sm">
          <Layers className="size-10 text-primary" />
        </div>
        <span className="text-muted-foreground">⇆</span>
        <div className="grid h-28 w-16 place-items-center rounded-xl border-2 bg-card shadow-sm">
          <Layers className="size-7 text-primary" />
        </div>
      </div>
      <section id="install-device" className="scroll-mt-4 space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          {t('Install on your device', 'Pasang pada perangkat Anda')}
        </h2>
        <div
          role="group"
          aria-label={t('Device platform', 'Platform perangkat')}
          className="grid grid-cols-3 border-b"
        >
          {(['ios', 'android', 'desktop'] as const).map((value) => {
            const Icon = value === 'desktop' ? Monitor : Smartphone
            return (
              <button
                key={value}
                type="button"
                aria-pressed={platform === value}
                onClick={() => setPlatform(value)}
                className={cn(
                  'flex min-h-11 items-center justify-center gap-1.5 border-b-2 -mb-px text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring',
                  platform === value
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {value === 'ios'
                  ? 'iOS'
                  : value === 'android'
                    ? 'Android'
                    : 'Desktop'}
              </button>
            )
          })}
        </div>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {platform === 'ios'
            ? 'iPhone / iPad · Safari'
            : platform === 'android'
              ? 'Android · Chrome'
              : 'Desktop · Chrome'}
          {platform === suggested && (
            <span className="rounded bg-secondary px-2 py-1 text-foreground">
              {t('Suggested for this device', 'Disarankan untuk perangkat ini')}
            </span>
          )}
        </p>
        <StepList
          steps={steps.map(([title, description]) => ({ title, description }))}
        />
        {platform === 'desktop' && (
          <p className="text-sm leading-relaxed">
            <strong>Safari on Mac:</strong>{' '}
            {t(
              'use File or Share, then Add to Dock if supported.',
              'gunakan File atau Bagikan, lalu Tambahkan ke Dock jika didukung.',
            )}
          </p>
        )}
        <p className="rounded-r-md border-l-2 border-primary bg-secondary/60 px-4 py-3 text-sm leading-relaxed">
          <strong>
            {t('No install option?', 'Tidak ada opsi instalasi?')}
          </strong>{' '}
          {t(
            'Continue using Portal in your browser. Installation is managed by the browser.',
            'Lanjutkan menggunakan Portal di browser. Pemasangan dikelola oleh browser.',
          )}
        </p>
      </section>
      <section id="after-install" className="space-y-2 scroll-mt-4">
        <h2 className="text-xl font-semibold tracking-tight">
          {t('After installation', 'Setelah pemasangan')}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t(
            'Use the app while connected. It does not store private pages or queue offline changes.',
            'Gunakan aplikasi ketika terhubung. Aplikasi tidak menyimpan halaman pribadi atau mengantrekan perubahan offline.',
          )}
        </p>
      </section>
    </>
  )
}

function StepList({ steps }: { steps: Topic['steps'] }) {
  return (
    <ol className="space-y-5">
      {steps.map((step, index) => (
        <li key={step.title} className="flex min-w-0 gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full border bg-card text-sm font-medium text-primary">
            {index + 1}
          </span>
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold text-sm">{step.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {step.description}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function HelpContent({ guide }: { guide: boolean }) {
  const { t } = useAuthLanguage()
  const descriptor = useApplicationDescriptor()
  const session = useSessionIdentity()
  const { topic } = useSearch({ strict: false })
  const filters = usePageFilters(helpPageFilters, validateHelpSearch)
  const query = filters.value.q
  const setQuery = filters.bind('q').onChange
  const path = guide ? '/guide' : '/help'
  const restricted = session.state !== 'guest'
  const returnPath = sessionRoutes[session.state]
  const returnLabel =
    session.state === 'guest'
      ? t('Back to sign in', 'Kembali masuk')
      : session.state === 'verification_required'
        ? t('Back to email verification', 'Kembali ke verifikasi email')
        : t('Return to current step', 'Kembali ke langkah saat ini')
  const available = topics(t).filter(
    (item) =>
      item.key === 'install' ||
      (guide
        ? ['profile', 'preferences', 'security'].includes(item.key)
        : ['signin', 'recovery', 'access'].includes(item.key) ||
          (restricted && item.key === 'email')),
  )
  const activeTopic = available.find((item) => item.key === topic)
  const matched = available.filter((item) =>
    (item.title + ' ' + item.description)
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  )
  const install = available.find((item) => item.key === 'install')!
  const account = available.filter((item) => item.key !== 'install')
  const landing = !activeTopic && topic !== 'support'
  const guideLabel = guide ? t('Guide', 'Panduan') : t('Help', 'Bantuan')
  const backLabel = guide
    ? t('Back to Guide', 'Kembali ke Panduan')
    : t('Back to Help', 'Kembali ke Bantuan')
  const title = t('How can we help?', 'Apa yang bisa kami bantu?')
  const description = guide
    ? t(
        'Find answers about your account and using Portal on your device.',
        'Temukan jawaban tentang akun Anda dan penggunaan Portal pada perangkat Anda.',
      )
    : t(
        'Find help signing in, verifying your identity and getting access.',
        'Temukan bantuan untuk masuk, memverifikasi identitas, dan mendapatkan akses.',
      )
  const itemLink = (item: Topic, featured = false) => (
    <Link
      key={item.key}
      to={path}
      search={{ topic: item.key, q: query || undefined }}
      className={cn(
        'group flex min-h-14 items-center gap-3 rounded-sm py-3 text-left hover:text-primary focus-visible:ring-2 focus-visible:ring-ring',
        featured
          ? 'rounded-lg border bg-card/70 px-4 hover:border-ring'
          : 'border-t border-border/80',
      )}
    >
      {featured && (
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-sidebar-primary">
          <item.icon aria-hidden="true" className="size-6" />
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <strong className="block text-sm font-semibold">{item.title}</strong>
        <span className="block text-sm leading-relaxed text-muted-foreground">
          {item.description}
        </span>
      </div>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  )
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1120px] px-4 py-5 sm:px-10 sm:py-9">
      {(!landing || !guide) && (
        <div className="mb-5">
          <BackLink to={landing ? returnPath : path} query={query}>
            {landing ? returnLabel : backLabel}
          </BackLink>
        </div>
      )}
      {activeTopic ? (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_176px] lg:gap-12">
          <article className="min-w-0 max-w-[760px] space-y-6">
            <header className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">
                {guideLabel}{' '}
                <ChevronRight className="inline size-3" aria-hidden="true" />{' '}
                {activeTopic.key === 'install'
                  ? t('Getting started', 'Memulai')
                  : guide
                    ? t('Your account', 'Akun Anda')
                    : t('Account access', 'Akses akun')}
              </p>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {activeTopic.title}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                {activeTopic.key === 'install'
                  ? t(
                      'Open Portal from your device’s launcher or Home Screen. It remains an online-first application.',
                      'Buka Portal dari peluncur perangkat atau Layar Utama. Portal tetap merupakan aplikasi online-first.',
                    )
                  : activeTopic.description}
              </p>
            </header>
            <details className="rounded-md border-y py-2 lg:hidden">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                {t('On this page', 'Pada halaman ini')}
              </summary>
              <nav className="space-y-2 text-sm">
                <a
                  className="block py-2"
                  href={
                    activeTopic.key === 'install'
                      ? '#install-device'
                      : '#article-steps'
                  }
                >
                  {activeTopic.key === 'install'
                    ? t('Install on your device', 'Pasang pada perangkat Anda')
                    : t('What to do', 'Langkah yang perlu dilakukan')}
                </a>
                {activeTopic.key === 'install' && (
                  <a className="block py-2" href="#after-install">
                    {t('After installation', 'Setelah pemasangan')}
                  </a>
                )}
              </nav>
            </details>
            {activeTopic.key === 'install' ? (
              <InstallArticle t={t} />
            ) : (
              <section id="article-steps" className="scroll-mt-4 space-y-4">
                <h2 className="text-xl font-semibold tracking-tight">
                  {t('What to do', 'Langkah yang perlu dilakukan')}
                </h2>
                <StepList steps={activeTopic.steps} />
              </section>
            )}
            {activeTopic.key !== 'install' && (
              <div className="border-t pt-4">
                <Link
                  to={path}
                  search={{ topic: 'support', q: query || undefined }}
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:underline"
                >
                  {t('Still need help?', 'Masih perlu bantuan?')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            )}
          </article>
          <aside className="hidden lg:block">
            <nav
              aria-label={t('On this page', 'Pada halaman ini')}
              className="sticky top-6 space-y-2 border-l pl-4 text-sm"
            >
              <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide">
                {t('On this page', 'Pada halaman ini')}
              </h2>
              <a
                className="block hover:text-primary"
                href={
                  activeTopic.key === 'install'
                    ? '#install-device'
                    : '#article-steps'
                }
              >
                {activeTopic.key === 'install'
                  ? t('Install on your device', 'Pasang pada perangkat Anda')
                  : t('What to do', 'Langkah yang perlu dilakukan')}
              </a>
              {activeTopic.key === 'install' && (
                <a
                  className="block text-muted-foreground hover:text-primary"
                  href="#after-install"
                >
                  {t('After installation', 'Setelah pemasangan')}
                </a>
              )}
            </nav>
          </aside>
        </div>
      ) : topic === 'support' ? (
        <article className="max-w-[720px] space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight">
            {t('Get support', 'Dapatkan bantuan')}
          </h1>
          <p className="text-sm leading-relaxed">
            {descriptor.data?.support_email ? (
              <a
                className="text-primary underline break-all"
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
            ) : (
              t(
                'Contact your organization’s established support channel.',
                'Hubungi kanal bantuan resmi organisasi Anda.',
              )
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            {t(
              'Never include a password, passkey verification details, or recovery codes in a support request.',
              'Jangan sertakan kata sandi, detail verifikasi passkey, atau kode pemulihan dalam permintaan bantuan.',
            )}
          </p>
        </article>
      ) : (
        <>
          <header className="mx-auto mb-9 flex max-w-[570px] flex-col items-center gap-3 text-center sm:mb-12 sm:pt-6">
            <span className="grid size-12 place-items-center rounded-xl bg-sidebar-accent text-sidebar-primary">
              <BookOpen aria-hidden="true" className="size-6" />
            </span>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {title}
            </h1>
            <p className="max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
            <div className="relative mt-2 w-full">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label={t('Search help topics', 'Cari topik bantuan')}
                placeholder={t('Search help…', 'Cari bantuan…')}
                className="min-h-12 bg-card pl-10 pr-12"
                value={query}
                maxLength={120}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <Button
                  type="button"
                  variant="text"
                  size="icon"
                  aria-label={t('Clear search', 'Hapus pencarian')}
                  className="absolute right-0 top-0 min-h-12 min-w-11"
                  onClick={() => setQuery('')}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
          </header>
          {query.trim() ? (
            <section aria-live="polite">
              <h2 className="mb-3 text-base font-semibold">
                {t('Search results', 'Hasil pencarian')} “{query.trim()}”
              </h2>
              {matched.length ? (
                matched.map((item) => itemLink(item))
              ) : (
                <div className="border-t py-8 text-center">
                  <p className="font-medium">
                    {t('No matching topics', 'Tidak ada topik yang cocok')}
                  </p>
                  <Button
                    variant="text"
                    className="min-h-11"
                    onClick={() => setQuery('')}
                  >
                    {t('Clear search', 'Hapus pencarian')}
                  </Button>
                </div>
              )}
            </section>
          ) : (
            <div className="grid gap-7 md:grid-cols-2 md:gap-10">
              <section
                className={cn(
                  'min-w-0 space-y-3',
                  !guide && 'md:order-2 order-2',
                )}
              >
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  <BookOpen
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  {t('Getting started', 'Memulai')}
                </h2>
                {itemLink(install, true)}
              </section>
              <section className="min-w-0 space-y-3">
                <h2 className="flex items-center gap-2 text-base font-semibold">
                  {guide ? (
                    <UserRound
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                  ) : (
                    <KeyRound
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                  )}
                  {guide
                    ? t('Your account', 'Akun Anda')
                    : t('Account access', 'Akses akun')}
                </h2>
                <div>{account.map((item) => itemLink(item))}</div>
              </section>
            </div>
          )}
          <div className="mt-8 flex items-start gap-2 border-t pt-4 text-sm leading-relaxed text-muted-foreground">
            <CircleHelp className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {t(
                'Need more help? Contact your administrator or',
                'Perlu bantuan? Hubungi administrator atau',
              )}{' '}
              <Link
                to={path}
                search={{ topic: 'support', q: query || undefined }}
                className="font-medium text-foreground underline decoration-border underline-offset-2"
              >
                {t(
                  'use available support options.',
                  'gunakan opsi bantuan yang tersedia.',
                )}
              </Link>
            </span>
          </div>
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
    <AuthLayout
      full
      footerEnd={
        <Button variant="text" asChild size="sm" className="min-h-11">
          <Link to={returnPath}>{content}</Link>
        </Button>
      }
    >
      <main className="flex-1">
        <HelpContent guide={false} />
      </main>
    </AuthLayout>
  )
}

export function GuidePage() {
  return <HelpContent guide />
}
