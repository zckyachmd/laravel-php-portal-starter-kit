import {
  useCallback,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { ThemeContext, type ThemeMode } from '@/lib/theme-context'
const key = 'portal-appearance'
const defaultKey = 'portal-default-appearance'
const accountKey = 'portal-account-appearance'
function validTheme(value: unknown): ThemeMode | null {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : null
}
function getStoredTheme(storageKey = key): ThemeMode | null {
  try {
    return validTheme(localStorage.getItem(storageKey))
  } catch {
    return null
  }
}
function subscribe(callback: () => void) {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [personalTheme, setPersonalTheme] = useState<ThemeMode | null>(() =>
    getStoredTheme(),
  )
  const [defaultTheme, setDefaultTheme] = useState<ThemeMode>(
    () => getStoredTheme(defaultKey) ?? 'system',
  )
  const [bootstrapAccountTheme, setBootstrapAccountTheme] =
    useState<ThemeMode | null>(() =>
      validTheme(document.documentElement.dataset.portalBootAccount),
    )
  const [accountTheme, setVerifiedAccountTheme] = useState<ThemeMode | null>(
    null,
  )
  const theme =
    accountTheme ?? bootstrapAccountTheme ?? personalTheme ?? defaultTheme
  const applyDefaultTheme = useCallback((next: ThemeMode) => {
    setDefaultTheme(next)
    try {
      localStorage.setItem(defaultKey, next)
    } catch {
      /* optional visual hint */
    }
  }, [])
  const setAccountTheme = useCallback((next: ThemeMode | null) => {
    setVerifiedAccountTheme(next)
    setBootstrapAccountTheme(null)
    delete document.documentElement.dataset.portalBootAccount
    try {
      if (next) sessionStorage.setItem(accountKey, next)
      else sessionStorage.removeItem(accountKey)
    } catch {
      /* optional visual hint */
    }
  }, [])
  const prefersDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
    () => false,
  )
  const resolvedTheme =
    theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
  const setTheme = useCallback((next: ThemeMode) => {
    setPersonalTheme(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      /* Preference remains usable for this session. */
    }
  }, [])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark')
    document.documentElement.style.colorScheme = resolvedTheme
  }, [resolvedTheme])
  return (
    <ThemeContext.Provider
      value={{
        theme,
        resolvedTheme,
        setTheme,
        setAccountTheme,
        applyDefaultTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}
