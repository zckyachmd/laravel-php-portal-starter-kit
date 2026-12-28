import type { ReactNode } from 'react'
import './account-actions.css'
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
  hideSectionHeading = false,
}: {
  children: ReactNode
  title: string
  description: string
  hideSectionHeading?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-w-0 flex flex-col gap-3 sm:gap-5">
      <div className="relative min-h-11 sm:min-h-0">
        <Button asChild variant="ghost" size="sm" className="-ml-1 sm:hidden">
          <Link to="/dashboard">
            <ArrowLeft aria-hidden="true" />
            {t('Admin console', 'Konsol admin')}
          </Link>
        </Button>
        <div className="sr-only sm:not-sr-only sm:space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t('My account', 'Akun saya')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Manage your personal information, preferences and security.',
              'Kelola informasi pribadi, preferensi, dan keamanan Anda.',
            )}
          </p>
        </div>
      </div>
      <nav
        aria-label={t('Account sections', 'Bagian akun')}
        className="grid grid-cols-3 gap-0 border-b min-w-0 sm:flex sm:gap-1 sm:justify-start"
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
            activeOptions={{ exact: false }}
            className="inline-flex min-h-11 min-w-0 items-center justify-center sm:justify-start gap-1.5 border-b-2 border-b-transparent px-1.5 sm:px-4 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground data-[status=active]:border-b-foreground data-[status=active]:text-foreground aria-[current=page]:border-b-foreground aria-[current=page]:text-foreground"
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </Link>
        ))}
      </nav>
      {!hideSectionHeading && (
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      )}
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
