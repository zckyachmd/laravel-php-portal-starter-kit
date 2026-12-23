import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  UserRound,
  SlidersHorizontal,
  ShieldCheck,
} from 'lucide-react'
import { useAuthLanguage } from '@/features/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthError } from '@/features/auth'

export function AccountLayout({
  children,
  title,
  description,
}: {
  children: ReactNode
  title: string
  description: string
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-w-0 space-y-5">
      <div className="space-y-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/dashboard">
            <ArrowLeft aria-hidden="true" />
            {t('Dashboard', 'Dasbor')}
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t('My account', 'Akun saya')}
          </h1>
          <p className="text-sm mt-1 text-muted-foreground">
            {t(
              'Manage your personal information, preferences and security.',
              'Kelola informasi pribadi, preferensi, dan keamanan Anda.',
            )}
          </p>
        </div>
      </div>
      <nav
        aria-label={t('Account sections', 'Bagian akun')}
        className="flex flex-wrap gap-1 border-b"
      >
        {[
          {
            to: '/account/profile' as const,
            label: t('Profile', 'Profil'),
            icon: UserRound,
          },
          {
            to: '/account/preferences' as const,
            label: t('Preferences', 'Preferensi'),
            icon: SlidersHorizontal,
          },
          {
            to: '/account/security' as const,
            label: t('Security', 'Keamanan'),
            icon: ShieldCheck,
          },
        ].map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeProps={{ className: 'border-primary text-foreground' }}
            className="inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-2 sm:px-4 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}
export function AccountPending({
  error,
  retry,
}: {
  error?: unknown
  retry?: () => void
}) {
  const { t } = useAuthLanguage()
  return (
    <Card>
      <CardContent className="space-y-4 pt-2">
        {error ? (
          <>
            <AuthError error={error} />
            <Button variant="outline" onClick={retry}>
              {t('Try again', 'Coba lagi')}
            </Button>
          </>
        ) : (
          <div
            role="status"
            aria-label={t('Loading account', 'Memuat akun')}
            className="space-y-3"
          >
            <Skeleton className="h-6 w-2/5" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
