import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  KeyRound,
  MailCheck,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  AuthOperationFeedback,
  WorkingButton,
  SignOutButton,
  useAuthAction,
  useAuthLanguage,
  useSessionRefresh,
  useSessionIdentity,
} from '@/features/auth'
import { usePortalAccess } from '@/features/access'
import { useAccountSecurity } from '@/features/account'

type Shortcut = {
  icon: LucideIcon
  title: string
  description: string
  to:
    '/account/profile' | '/account/preferences' | '/account/security' | '/guide'
}

function ReadinessRow({
  icon: Icon,
  title,
  description,
  status,
  positive,
}: {
  icon: LucideIcon
  title: string
  description: string
  status: string
  positive: boolean
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 px-4 py-4 sm:px-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <p className="font-semibold leading-snug">{title}</p>
          <Badge
            variant={positive ? 'outline' : 'secondary'}
            className={
              positive ? 'shrink-0 border-success/25 text-success' : 'shrink-0'
            }
          >
            {positive ? (
              <CheckCircle2 aria-hidden="true" />
            ) : (
              <Clock aria-hidden="true" />
            )}
            {status}
          </Badge>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          {description}
        </p>
      </div>
    </div>
  )
}

function DashboardHeader({ t }: { t: (en: string, id: string) => string }) {
  return (
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
        {t('Dashboard', 'Dasbor')}
      </h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t(
          'Overview of your account and workspace access.',
          'Ringkasan akun dan akses ruang kerja Anda.',
        )}
      </p>
    </header>
  )
}

export function DashboardPage() {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  const id = session.user?.id ?? ''
  const access = usePortalAccess(id)
  const security = useAccountSecurity(id)
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const firstName = session.user?.name.trim().split(/\s+/, 1)[0] ?? ''
  if (access.isPending || access.isError)
    return (
      <div className="w-full space-y-5">
        <DashboardHeader t={t} />
        {access.isPending || access.isFetching ? (
          <div
            role="status"
            aria-label={t(
              'Checking workspace access',
              'Memeriksa akses ruang kerja',
            )}
            className="grid gap-4 lg:grid-cols-2"
          >
            <Skeleton className="col-span-full h-44 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : (
          <Alert className="max-w-2xl" variant="destructive">
            <ShieldCheck aria-hidden="true" />
            <AlertTitle>
              {t(
                'Workspace access could not be confirmed',
                'Akses ruang kerja tidak dapat dikonfirmasi',
              )}
            </AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                {t(
                  'Check access again to continue.',
                  'Periksa kembali akses untuk melanjutkan.',
                )}
              </p>
              <AuthOperationFeedback
                error={action.error}
                operationId="dashboard.access-check"
              />
              <div className="flex flex-wrap gap-2">
                <WorkingButton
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
              </div>
            </AlertDescription>
          </Alert>
        )}
      </div>
    )
  const shortcuts: Shortcut[] = [
    {
      icon: UserRound,
      title: t('My account', 'Akun saya'),
      description: t(
        'Update your personal details and sign-in identity.',
        'Perbarui data pribadi dan identitas masuk.',
      ),
      to: '/account/profile',
    },
    {
      icon: SlidersHorizontal,
      title: t('Preferences', 'Preferensi'),
      description: t(
        'Choose language, time zone and appearance.',
        'Pilih bahasa, zona waktu, dan tampilan.',
      ),
      to: '/account/preferences',
    },
    {
      icon: ShieldCheck,
      title: t('Security', 'Keamanan'),
      description: t(
        'Manage your sign-in methods and sessions.',
        'Kelola metode masuk dan sesi Anda.',
      ),
      to: '/account/security',
    },
    {
      icon: BookOpen,
      title: t('Guide', 'Panduan'),
      description: t(
        'Find practical help for your account.',
        'Temukan panduan praktis untuk akun Anda.',
      ),
      to: '/guide',
    },
  ]
  const factorKnown =
    !security.isError && !security.isPending && !!security.data
  return (
    <div className="w-full min-w-0 space-y-5">
      <DashboardHeader t={t} />
      <section className="portal-dashboard-welcome portal-highlight rounded-xl p-5 shadow-[var(--portal-shadow-panel)] sm:p-7">
        <div className="relative min-w-0 max-w-[56ch] space-y-3">
          <h2 className="break-words text-xl leading-tight font-semibold tracking-tight sm:text-[28px]">
            {t('Welcome back', 'Selamat datang kembali')}
            {firstName ? ', ' + firstName : ''}
          </h2>
          <p className="text-sm leading-relaxed opacity-90 sm:text-[15px]">
            {t(
              'Your workspace is ready. Review your account details, personalize your experience, and keep your sign-in secure.',
              'Ruang kerja Anda siap. Tinjau detail akun, sesuaikan preferensi, dan jaga keamanan proses masuk.',
            )}
          </p>
          <Button
            asChild
            size="lg"
            className="mt-1 min-h-11 bg-[var(--portal-highlight-fg)] text-[var(--portal-highlight-surface)] hover:bg-[var(--portal-highlight-fg)]/85"
          >
            <Link to="/account/profile">
              {t('My account', 'Akun saya')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </section>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)]">
        <Card className="min-w-0 gap-0 py-0">
          <CardHeader className="border-b px-4 py-4 sm:px-5">
            <CardTitle className="font-semibold">
              {t('Account readiness', 'Kesiapan akun')}
            </CardTitle>
            <CardDescription>
              {t(
                'Your current identity and security status.',
                'Status identitas dan keamanan saat ini.',
              )}
            </CardDescription>
          </CardHeader>
          <div className="divide-y">
            <ReadinessRow
              icon={MailCheck}
              title={t('Email verification', 'Verifikasi email')}
              description={
                session.user?.email ?? t('Email address', 'Alamat email')
              }
              status={
                session.user?.email_verified
                  ? t('Verified', 'Terverifikasi')
                  : t('Not verified', 'Belum diverifikasi')
              }
              positive={session.user?.email_verified === true}
            />
            <ReadinessRow
              icon={ShieldCheck}
              title={t('Workspace access', 'Akses ruang kerja')}
              description={t(
                'Your portal access is active.',
                'Akses portal Anda aktif.',
              )}
              status={t('Active', 'Aktif')}
              positive
            />
            <ReadinessRow
              icon={KeyRound}
              title={t('Authenticator app', 'Aplikasi autentikator')}
              description={
                factorKnown && security.data?.totp_enabled
                  ? t(
                      'Time-based verification is enabled.',
                      'Verifikasi berbasis waktu diaktifkan.',
                    )
                  : t(
                      'Review sign-in protection in Security.',
                      'Tinjau perlindungan masuk pada Keamanan.',
                    )
              }
              status={
                security.isPending
                  ? t('Checking…', 'Memeriksa…')
                  : !factorKnown
                    ? t('Unavailable', 'Tidak tersedia')
                    : security.data?.totp_enabled
                      ? t('Enabled', 'Aktif')
                      : t('Not configured', 'Belum diatur')
              }
              positive={factorKnown && security.data?.totp_enabled === true}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
            <span className="text-xs text-muted-foreground">
              {t(
                'Keep your sign-in methods up to date.',
                'Jaga metode masuk tetap terbaru.',
              )}
            </span>
            {security.isError ? (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => void security.refetch()}
              >
                {t('Retry', 'Coba lagi')}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="min-h-11 px-2"
              >
                <Link to="/account/security">
                  {t('Review security', 'Tinjau keamanan')}
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        </Card>
        <Card className="min-w-0 gap-0 py-0">
          <CardHeader className="border-b px-4 py-4 sm:px-5">
            <CardTitle className="font-semibold">
              {t('Quick actions', 'Aksi cepat')}
            </CardTitle>
            <CardDescription>
              {t(
                'Go straight to the tools available to your account.',
                'Buka langsung fitur yang tersedia untuk akun Anda.',
              )}
            </CardDescription>
          </CardHeader>
          <div className="divide-y">
            {shortcuts.map(({ icon: Icon, title, description, to }) => (
              <Link
                key={to}
                to={to}
                className="group flex min-h-[72px] min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-foreground">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <strong className="block text-sm font-semibold">
                    {title}
                  </strong>
                  <span className="block text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
