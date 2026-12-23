import type { Language } from './auth-language-context'
import type { ThemeMode } from '@/lib/theme-context'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, Layers, Moon, ShieldCheck, Sun } from 'lucide-react'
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
    <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-7 sm:py-5 min-h-[68px]">
      <Link
        to="/"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="portal-brand-mark !size-10 !rounded-xl">
          <Layers aria-hidden="true" className="size-5" />
        </span>
        <span className="min-w-0">
          <strong className="block truncate text-base font-semibold leading-tight">
            Portal
          </strong>
          <small className="block truncate text-xs leading-relaxed text-muted-foreground">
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

export function AuthLayout({
  children,
  split = false,
  wide = false,
  exit,
}: {
  children: ReactNode
  split?: boolean
  wide?: boolean
  exit?: ReactNode
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <AuthHeader exit={exit} />
      <main className="flex min-w-0 flex-1 items-center justify-center px-3 pb-9 pt-3 sm:px-6 sm:py-10">
        <Card
          className={
            'w-full overflow-hidden rounded-[var(--portal-radius-panel)] border shadow-[var(--portal-shadow-panel)] p-0 gap-0 ' +
            (split
              ? 'max-w-[540px] lg:max-w-[980px] xl:max-w-[1056px] grid lg:grid-cols-[minmax(0,1.06fr)_minmax(0,.94fr)]'
              : wide
                ? 'max-w-[640px]'
                : 'max-w-[500px]')
          }
        >
          <section
            className={
              'min-w-0 w-full mx-auto space-y-5 p-5 sm:p-8 ' +
              (split ? 'lg:max-w-[520px] lg:px-10 lg:py-11 xl:px-12' : 'sm:p-9')
            }
          >
            {children}
          </section>
          {split && (
            <aside className="portal-auth-brand portal-highlight relative hidden min-w-0 flex-col justify-between overflow-hidden rounded-[calc(var(--portal-radius-panel)-6px)] m-1.5 p-9 xl:p-11 lg:flex">
              <div className="relative z-10 space-y-6 max-w-[34ch]">
                <span className="inline-flex items-center gap-2 text-xs font-medium tracking-wide opacity-90">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  {t('Secure sign-in', 'Masuk secara aman')}
                </span>
                <h2 className="text-[34px] xl:text-[40px] font-semibold leading-[1.12] tracking-[-0.035em] max-w-[13ch]">
                  {t('Access your workspace', 'Akses ruang kerja Anda')}
                </h2>
                <p className="text-sm leading-relaxed opacity-90 max-w-[31ch]">
                  {t(
                    'Your account gives you access to the tools and information you are authorized to use.',
                    'Akun Anda memberikan akses ke fitur dan informasi sesuai izin Anda.',
                  )}
                </p>
              </div>
              <div className="portal-auth-brand-art" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="relative z-10 flex items-center gap-3 text-xs font-medium opacity-85">
                <span
                  className="h-px w-7 bg-current opacity-80"
                  aria-hidden="true"
                />
                {t('Internal workspace', 'Ruang kerja internal')}
              </div>
            </aside>
          )}
        </Card>
      </main>
      <footer className="px-4 pb-4 text-center text-xs text-muted-foreground">
        {t('© Portal · Internal workspace', '© Portal · Ruang kerja internal')}
      </footer>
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
      className="-ml-2 min-w-0 justify-start px-2"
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
