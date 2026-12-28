import type { Language } from './auth-language-context'
import type { ThemeMode } from '@/lib/theme-context'
import { useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, CircleHelp, Layers, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { revealAppearance } from '@/lib/appearance-transition'
import { LanguageSelect } from './auth-language'
import { useAppearanceLabels, useAuthLanguage } from './auth-language-context'

export function AuthHeader({
  exit,
  onLanguageChange,
  onAppearanceChange,
  preferencesDisabled,
}: {
  exit?: ReactNode
  onLanguageChange?: (language: Language) => void
  onAppearanceChange?: (theme: ThemeMode, origin: HTMLElement) => void
  preferencesDisabled?: boolean
}) {
  const { t } = useAuthLanguage()
  const { resolvedTheme, setTheme, label } = useAppearanceLabels()
  return (
    <header className="flex items-center justify-between gap-3 px-3 py-2 sm:px-8 min-h-[64px] shrink-0 border-b bg-card">
      <Link
        to="/"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="portal-brand-mark !size-9 !rounded-lg">
          <Layers aria-hidden="true" className="size-5" />
        </span>
        <span className="min-w-0">
          <strong className="block truncate text-base font-semibold leading-tight">
            Portal
          </strong>
          <small className="hidden min-[360px]:block truncate text-xs leading-relaxed text-muted-foreground">
            {t('Admin workspace', 'Ruang kerja admin')}
          </small>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-1">
        <LanguageSelect
          onChange={onLanguageChange}
          disabled={preferencesDisabled}
        />
        <Button
          type="button"
          size="icon"
          className="portal-appearance-trigger"
          variant="ghost"
          aria-label={label}
          disabled={preferencesDisabled}
          onClick={(event) => {
            const next = resolvedTheme === 'dark' ? 'light' : 'dark'
            if (onAppearanceChange)
              onAppearanceChange(next, event.currentTarget)
            else revealAppearance(event.currentTarget, () => setTheme(next))
          }}
        >
          {resolvedTheme === 'dark' ? (
            <Sun aria-hidden="true" />
          ) : (
            <Moon aria-hidden="true" />
          )}
        </Button>
        {exit}
      </div>
    </header>
  )
}

export function AuthFooter({ end }: { end?: ReactNode }) {
  const { t } = useAuthLanguage()
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-t bg-card px-3 py-2 text-xs text-muted-foreground sm:px-8">
      <span>© {year} Portal</span>
      {end ?? (
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="min-h-11 min-w-0 px-2"
        >
          <Link to="/help" search={{ topic: undefined }}>
            <CircleHelp aria-hidden="true" />
            {t('Help', 'Bantuan')}
          </Link>
        </Button>
      )}
    </footer>
  )
}

export function AuthLayout({
  children,
  split = false,
  wide = false,
  exit,
  intent = 'login',
  hideHelp = false,
}: {
  children: ReactNode
  split?: boolean
  wide?: boolean | 'recovery'
  exit?: ReactNode
  intent?: 'login' | 'register'
  hideHelp?: boolean
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <AuthHeader exit={exit} />
      {split ? (
        <main className="grid min-w-0 flex-1 bg-card lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)]">
          <section className="mx-auto flex w-full min-w-0 max-w-[505px] flex-col justify-start gap-6 px-4 pt-14 pb-10 sm:px-8 lg:justify-center lg:py-14">
            {children}
          </section>
          <aside className="portal-auth-brand portal-highlight relative hidden min-w-0 flex-col justify-between overflow-hidden p-[clamp(2.5rem,5vw,4.5rem)] lg:flex">
            <span className="text-xs font-semibold uppercase tracking-wide opacity-85">
              {t('Secure sign-in', 'Masuk secara aman')}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 280 220"
              fill="none"
              className="mx-auto my-8 w-full max-w-[340px] shrink-0"
            >
              <rect
                x="42"
                y="32"
                width="178"
                height="130"
                rx="20"
                fill="white"
                fillOpacity=".07"
                stroke="white"
                strokeOpacity=".23"
              />
              <rect
                x="64"
                y="49"
                width="178"
                height="130"
                rx="20"
                fill="white"
                fillOpacity=".06"
                stroke="white"
                strokeOpacity=".5"
              />
              <path
                d="M88 82h79M88 109h113M88 136h57"
                stroke="white"
                strokeOpacity=".72"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle
                cx="209"
                cy="141"
                r="21"
                fill="white"
                fillOpacity=".15"
                stroke="white"
                strokeOpacity=".73"
              />
              <path
                d="m201 141 6 6 10-13"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="43" cy="32" r="3.5" fill="white" fillOpacity=".86" />
              <circle
                cx="242"
                cy="179"
                r="3.5"
                fill="white"
                fillOpacity=".86"
              />
            </svg>
            <div className="space-y-3">
              <h2 className="max-w-[17ch] text-[clamp(2rem,3vw,3rem)] leading-[1.12] font-semibold tracking-tight">
                {intent === 'register'
                  ? t(
                      'Get access to your workspace',
                      'Dapatkan akses ruang kerja Anda',
                    )
                  : t('Access your workspace', 'Akses ruang kerja Anda')}
              </h2>
              <p className="max-w-[39ch] text-[15px] leading-relaxed opacity-90">
                {intent === 'register'
                  ? t(
                      'Verify your email and request access to your organization.',
                      'Verifikasi email dan ajukan akses ke organisasi Anda.',
                    )
                  : t(
                      'Sign in with your account.',
                      'Masuk menggunakan akun Anda.',
                    )}
              </p>
            </div>
          </aside>
        </main>
      ) : (
        <main className="flex min-w-0 flex-1 items-center justify-center px-3 py-8 sm:px-6 sm:py-10">
          <Card
            className={
              'w-full overflow-hidden rounded-[var(--portal-radius-panel)] border p-0 shadow-[var(--portal-shadow-panel)] ' +
              (wide === 'recovery'
                ? 'max-w-[920px]'
                : wide
                  ? 'max-w-[640px]'
                  : 'max-w-[500px]')
            }
          >
            <section className="mx-auto w-full min-w-0 space-y-5 p-5 sm:p-8">
              {children}
            </section>
          </Card>
        </main>
      )}
      <AuthFooter end={hideHelp ? <span /> : undefined} />
    </div>
  )
}
export function AuthHeading({
  title,
  description,
}: {
  title: string
  description: ReactNode
}) {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[30px]">
        {title}
      </h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  )
}
export function BackAction({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      className="-ml-2 min-h-11 min-w-0 justify-start px-2"
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={onClick}
    >
      <ArrowLeft aria-hidden="true" />
      {children}
    </Button>
  )
}
