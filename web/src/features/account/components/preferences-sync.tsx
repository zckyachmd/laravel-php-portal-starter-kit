import { useLayoutEffect, useState, type ReactNode } from 'react'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useTheme } from '@/lib/theme-context'
import { useAccountPreferences } from '../api/account-queries'
import { SignInGreeting } from './sign-in-greeting'

export function PreferencesSync({
  children,
  fallback,
  greetingReady = false,
}: {
  children: ReactNode
  fallback?: ReactNode
  greetingReady?: boolean
}) {
  const session = useSessionIdentity()
  const { setAccountLanguage } = useAuthLanguage()
  const { setAccountTheme } = useTheme()
  const preferences = useAccountPreferences(session.user?.id ?? '')
  const locale = preferences.data?.locale
  const appearance = preferences.data?.appearance
  const [ready, setReady] = useState(false)
  const [hadPreferences, setHadPreferences] = useState(false)
  if (!ready && !preferences.isPending) setReady(true)
  if (!hadPreferences && locale && appearance) setHadPreferences(true)
  useLayoutEffect(() => {
    // A transient refetch does not erase the last verified visual preference.
    if (locale && appearance) {
      setAccountLanguage(locale)
      setAccountTheme(appearance)
    } else if (preferences.isError && !hadPreferences) {
      setAccountLanguage(null)
      setAccountTheme(null)
    }
  }, [
    session.user?.id,
    locale,
    appearance,
    preferences.isError,
    hadPreferences,
    setAccountLanguage,
    setAccountTheme,
  ])
  // The first authenticated paint awaits effective server preferences.
  return !ready && preferences.isPending ? (
    (fallback ?? null)
  ) : (
    <>
      <SignInGreeting
        session={session}
        preferences={
          preferences.isSuccess && !preferences.isFetching
            ? preferences.data
            : undefined
        }
        ready={greetingReady}
      />
      {children}
    </>
  )
}
