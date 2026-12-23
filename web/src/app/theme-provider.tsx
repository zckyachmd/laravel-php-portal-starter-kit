import {
  useCallback,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { ThemeContext, type ThemeMode } from '@/lib/theme-context'
const key = 'portal-appearance'
function getStoredTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(key)
    return value === 'light' || value === 'dark' || value === 'system'
      ? value
      : 'system'
  } catch {
    return 'system'
  }
}
function subscribe(callback: () => void) {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setMode] = useState<ThemeMode>(getStoredTheme)
  const prefersDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
    () => false,
  )
  const resolvedTheme =
    theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
  const setTheme = useCallback((next: ThemeMode) => {
    setMode(next)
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
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
