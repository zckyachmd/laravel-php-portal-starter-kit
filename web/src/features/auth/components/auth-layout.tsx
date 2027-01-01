import type { Language } from './auth-language-context'
import type { ThemeMode } from '@/lib/theme-context'
import { useState, useRef, type ReactNode } from 'react'
import './auth-layout.css'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, ChevronDown, Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'
import { LanguageSelect } from './auth-language'
import {
  BrandMark,
  BrandArtwork,
} from '@/features/settings/components/branding-media'
import { BrandStackArtwork } from '@/features/settings/components/brand-stack-artwork'
import { draftBrandUrl } from '@/features/settings/components/brand-assets'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useAuthLanguage } from './auth-language-context'

export function AuthHeader({
  exit,
  onLanguageChange,
  onAppearanceChange,
  preferencesDisabled,
  hidePreferences = false,
}: {
  exit?: ReactNode
  onLanguageChange?: (language: Language) => void
  onAppearanceChange?: (theme: ThemeMode, origin: HTMLElement) => void
  preferencesDisabled?: boolean
  hidePreferences?: boolean
}) {
  const { t } = useAuthLanguage()
  const descriptor = useApplicationDescriptor()
  const { theme, setTheme } = useTheme()
  const appearanceTrigger = useRef<HTMLButtonElement>(null)
  const appearanceLabel = t('Appearance', 'Tampilan')
  const appearanceOptions = {
    system: t('System', 'Sistem'),
    light: t('Light', 'Terang'),
    dark: t('Dark', 'Gelap'),
  }
  return (
    <header className="auth-review-header flex items-center justify-between gap-3 px-3 py-2 sm:px-8 min-h-[64px] shrink-0 border-b bg-card">
      <Link
        to="/"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="portal-brand-mark !size-9 !rounded-lg">
          <BrandMark
            src={draftBrandUrl('logo', undefined, descriptor.data?.brand?.logo)}
          />
        </span>
        <span className="min-w-0">
          <strong className="block truncate text-base font-semibold leading-tight">
            {descriptor.data?.name ?? 'Portal'}
          </strong>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-1">
        {!hidePreferences && (
          <>
            <LanguageSelect
              onChange={onLanguageChange}
              disabled={preferencesDisabled}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={appearanceTrigger}
                  type="button"
                  variant="outline"
                  size="icon"
                  className="auth-review-control"
                  disabled={preferencesDisabled}
                  aria-label={appearanceLabel + ': ' + appearanceOptions[theme]}
                >
                  {theme === 'system' ? (
                    <Monitor aria-hidden="true" />
                  ) : theme === 'dark' ? (
                    <Moon aria-hidden="true" />
                  ) : (
                    <Sun aria-hidden="true" />
                  )}
                  <ChevronDown
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={theme}
                  onValueChange={(value) => {
                    if (
                      value !== 'system' &&
                      value !== 'light' &&
                      value !== 'dark'
                    )
                      return
                    const origin = appearanceTrigger.current
                    if (origin && onAppearanceChange)
                      onAppearanceChange(value, origin)
                    else if (origin)
                      revealAppearance(origin, () => setTheme(value))
                    else setTheme(value)
                  }}
                >
                  {(['light', 'dark', 'system'] as const).map((value) => (
                    <DropdownMenuRadioItem key={value} value={value}>
                      {appearanceOptions[value]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        {exit}
      </div>
    </header>
  )
}

export function AuthFooter({ end }: { end?: ReactNode }) {
  const { t } = useAuthLanguage()
  const [year] = useState(() => new Date().getFullYear())
  const descriptor = useApplicationDescriptor()
  return (
    <footer className="auth-review-footer flex min-h-12 shrink-0 items-center justify-between gap-3 border-t bg-card px-3 py-2 text-xs text-muted-foreground sm:px-8">
      <span className="min-w-0">
        © {year} {descriptor.data?.name ?? 'Portal'}.{' '}
        {t('All rights reserved.', 'Hak cipta dilindungi.')}
      </span>
      {end ?? (
        <Button
          asChild
          variant="text"
          size="sm"
          className="min-h-11 min-w-0 px-2"
        >
          <Link to="/help" search={{ topic: undefined }}>
            {t('Help', 'Bantuan')}
          </Link>
        </Button>
      )}
    </footer>
  )
}

function authFrameClass(
  split: boolean,
  intent?: 'login' | 'register',
  gate = false,
) {
  return (
    'auth-review-page min-h-dvh flex flex-col ' +
    (split
      ? 'auth-review-split ' +
        (intent === 'register' ? 'auth-review-register' : '')
      : 'auth-review-single ' + (gate ? 'auth-review-gate' : ''))
  )
}
type AuthLayoutProps = {
  children: ReactNode
  split?: boolean
  wide?: boolean | 'recovery' | 'compact'
  intent?: 'login' | 'register'
  exit?: ReactNode
  hideHelp?: boolean
  gate?: boolean
  hidePreferences?: boolean
  footerEnd?: ReactNode
  full?: boolean
  guestFrame?: boolean
}

function AuthFrame({
  children,
  split = false,
  intent,
  gate = false,
  exit,
  hidePreferences = false,
  hideHelp = false,
  footerEnd,
  guestFrame = false,
}: AuthLayoutProps) {
  return (
    <div
      className={authFrameClass(split, intent, gate)}
      data-auth-layout
      data-portal-guest-frame={guestFrame ? '' : undefined}
    >
      <AuthHeader exit={exit} hidePreferences={hidePreferences} />
      {children}
      <AuthFooter end={footerEnd ?? (hideHelp ? <span /> : undefined)} />
    </div>
  )
}

/** Guest routes own only content. This stable boundary owns the chrome. */
export function GuestAuthFrame({
  path,
  children,
}: {
  path: string
  children: ReactNode
}) {
  const split = path === '/login' || path === '/register'
  return (
    <AuthFrame
      guestFrame
      split={split}
      intent={path === '/register' ? 'register' : undefined}
    >
      {children}
    </AuthFrame>
  )
}

export function AuthLayout(props: AuthLayoutProps) {
  return (
    <AuthFrame {...props}>
      {props.full ? props.children : <AuthContent {...props} />}
    </AuthFrame>
  )
}

export function AuthContent({
  children,
  split = false,
  wide = false,
  hideHelp = false,
}: AuthLayoutProps) {
  const descriptor = useApplicationDescriptor()
  const { t } = useAuthLanguage()
  const [year] = useState(() => new Date().getFullYear())
  const appName = descriptor.data?.name ?? 'Portal'
  return split ? (
    <main className="auth-review-main min-w-0 flex-1">
      <div className="auth-review-split-card">
        <section className="auth-review-form min-w-0 flex flex-col justify-center gap-5">
          {children}
        </section>
        <aside
          data-custom-artwork={descriptor.data?.brand?.artwork ? '' : undefined}
          className="auth-review-artwork portal-auth-brand portal-highlight relative hidden min-w-0 flex-col justify-between overflow-hidden lg:flex"
        >
          <div className="auth-review-artwork-image">
            <BrandArtwork
              src={draftBrandUrl(
                'artwork',
                undefined,
                descriptor.data?.brand?.artwork,
              )}
            >
              <BrandStackArtwork className="mx-auto w-full max-w-[310px] shrink-0" />
            </BrandArtwork>
          </div>
          <div className="auth-review-panel-name relative flex items-center gap-2 font-semibold">
            <span className="size-6">
              <BrandMark
                src={draftBrandUrl(
                  'logo',
                  undefined,
                  descriptor.data?.brand?.logo,
                )}
              />
            </span>
            {appName}
          </div>
          <div className="auth-review-panel-copy relative space-y-2">
            <p className="max-w-[300px] text-3xl leading-tight font-semibold tracking-tight">
              {t('Your workspace, connected.', 'Ruang kerja Anda, terhubung.')}
            </p>
          </div>
          <div className="auth-review-panel-footer relative flex items-center justify-between gap-2 border-t py-4 text-xs">
            <span>
              © {year} {appName}.{' '}
              {t('All rights reserved.', 'Hak cipta dilindungi.')}
            </span>
            {!hideHelp && (
              <Link
                to="/help"
                search={{ topic: undefined }}
                className="flex items-center gap-1 shrink-0"
              >
                {t('Help', 'Bantuan')}
              </Link>
            )}
          </div>
        </aside>
      </div>
    </main>
  ) : (
    <main className="auth-review-main min-w-0 flex-1">
      <Card
        className={
          'auth-review-card w-full overflow-hidden border p-0 ' +
          (wide === 'recovery'
            ? 'max-w-[760px]'
            : wide === 'compact'
              ? 'max-w-[420px]'
              : wide
                ? 'max-w-[640px]'
                : 'max-w-[500px]')
        }
      >
        <section className="auth-review-card-body mx-auto w-full min-w-0 space-y-5">
          {children}
        </section>
      </Card>
    </main>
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
      <h1 className="auth-review-heading text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]">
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
      className="-ml-2 min-h-11 min-w-0 w-fit self-start justify-start px-2"
      variant="text"
      size="sm"
      disabled={disabled}
      onClick={onClick}
    >
      <ArrowLeft aria-hidden="true" />
      {children}
    </Button>
  )
}
