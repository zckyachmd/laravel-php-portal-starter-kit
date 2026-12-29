import { useEffect } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import {
  availableAuthenticationSettingsTabs,
  resolveAuthenticationSettingsTab,
  validateAuthenticationSettingsSearch,
  type AuthenticationSettingsTab,
} from '../authentication-route-state'
import { SettingsError } from '../components/settings-error'
import { AuthenticationPolicyPanel } from './authentication-settings-page'
import { AccessRegistrationPolicyPanel } from './access-registration-settings-page'

export function UnifiedAuthenticationSettingsPage() {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const navigate = useNavigate()
  const { tab: requested } = useSearch({ strict: false })
  const allowed = availableAuthenticationSettingsTabs(session.capabilities)
  const tab = resolveAuthenticationSettingsTab(
    validateAuthenticationSettingsSearch({ tab: requested }).tab,
    session.capabilities,
  )
  const names = {
    mfa: {
      wide: t('Security', 'Keamanan'),
      compact: t('Security', 'Keamanan'),
    },
    registration: {
      wide: t('Registration & access', 'Pendaftaran & akses'),
      compact: t('Registration', 'Pendaftaran'),
    },
    recovery: {
      wide: t('Password recovery', 'Pemulihan kata sandi'),
      compact: t('Recovery', 'Pemulihan'),
    },
  }

  useEffect(() => {
    if (tab && requested !== tab) {
      void navigate({
        to: '/settings/authentication',
        search: { tab },
        replace: true,
      })
    }
  }, [navigate, requested, tab])

  function change(next: string) {
    const candidate = validateAuthenticationSettingsSearch({ tab: next }).tab
    if (candidate && candidate !== tab && allowed.includes(candidate)) {
      void navigate({
        to: '/settings/authentication',
        search: { tab: candidate },
      })
    }
  }

  function panel(section: AuthenticationSettingsTab) {
    return section === 'mfa' ? (
      <AuthenticationPolicyPanel />
    ) : (
      <AccessRegistrationPolicyPanel key={section} section={section} />
    )
  }

  if (!tab) return <SettingsError code={403} />
  return (
    <div className="min-w-0 space-y-5">
      <header className="space-y-2 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('Authentication', 'Autentikasi')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Manage application-wide security, registration and password recovery policies.',
            'Kelola kebijakan keamanan, pendaftaran, dan pemulihan kata sandi aplikasi.',
          )}
        </p>
      </header>
      <Tabs
        value={tab}
        onValueChange={change}
        activationMode="manual"
        className="min-w-0 gap-4"
      >
        <TabsList
          aria-label={t('Authentication sections', 'Bagian autentikasi')}
          variant="line"
          className="min-h-11 w-full justify-start gap-0 border-b p-0 sm:gap-5"
        >
          {allowed.map((section) => (
            <TabsTrigger
              key={section}
              value={section}
              className="min-h-11 rounded-none px-1 text-xs sm:flex-none sm:px-0 sm:text-sm"
            >
              <span className="hidden sm:inline">{names[section].wide}</span>
              <span className="sm:hidden">{names[section].compact}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {allowed.map((section) => (
          <TabsContent key={section} value={section} className="min-w-0">
            {tab === section ? panel(section) : null}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
