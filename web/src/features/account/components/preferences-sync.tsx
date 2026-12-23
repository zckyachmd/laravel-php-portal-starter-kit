import { useEffect, type ReactNode } from 'react'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useTheme } from '@/lib/theme-context'
import { useAccountPreferences } from '../api/account-queries'

export function PreferencesSync({ children }: { children: ReactNode }) {
  const session = useSessionIdentity()
  const { setLanguage } = useAuthLanguage()
  const { setTheme } = useTheme()
  const preferences = useAccountPreferences(session.user?.id ?? '')
  const locale = preferences.data?.locale
  const appearance = preferences.data?.appearance
  useEffect(() => {
    if (locale) setLanguage(locale)
    if (appearance) setTheme(appearance)
  }, [locale, appearance, setLanguage, setTheme])
  return children
}
