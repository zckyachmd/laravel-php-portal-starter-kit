import { useEffect, useSyncExternalStore } from 'react'
import { notifyPortal } from '@/components/shared/notify-portal'
import { signInGreeting } from '@/lib/local-greeting'
import { signInGreetingTracker } from '@/features/auth/api/sign-in-greeting'
import type { Session } from '@/features/auth/api/session-state'
import type { AccountPreferences } from '@/services/api/generated/accountPreferences'

export function SignInGreeting({
  session,
  preferences,
  ready,
}: {
  session: Session
  preferences: AccountPreferences | undefined
  ready: boolean
}) {
  const pending = useSyncExternalStore(
    signInGreetingTracker.subscribe,
    signInGreetingTracker.snapshot,
    () => null,
  )
  useEffect(() => {
    if (
      !pending ||
      !ready ||
      !preferences ||
      !session.user ||
      !signInGreetingTracker.consume(session)
    )
      return
    const language = preferences.locale
    notifyPortal({
      operationId: 'auth.signin.greeting',
      title: signInGreeting(
        session.user.name,
        new Date(),
        preferences.timezone,
        language,
      ),
      variant: 'plain',
      dismissLabel:
        language === 'id' ? 'Tutup notifikasi' : 'Dismiss notification',
    })
  }, [pending, ready, preferences, session])
  return null
}
