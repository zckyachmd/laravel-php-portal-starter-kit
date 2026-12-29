import { createContext, useContext } from 'react'
export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = Exclude<ThemeMode, 'system'>
export const ThemeContext = createContext<{
  theme: ThemeMode
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemeMode) => void
  setAccountTheme: (theme: ThemeMode | null) => void
  applyDefaultTheme: (theme: ThemeMode) => void
} | null>(null)
export function useTheme() {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('Theme provider is missing')
  return value
}
