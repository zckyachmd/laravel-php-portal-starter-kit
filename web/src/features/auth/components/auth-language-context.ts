import { createContext, useContext } from 'react'
import { useTheme } from '@/lib/theme-context'
export type Language = 'en' | 'id'
export const languageContext = createContext<{
  language: Language
  setLanguage: (value: Language) => void
  setAccountLanguage: (value: Language | null) => void
  languageLocked: boolean
  languageReady: boolean
}>({
  language: 'en',
  setLanguage: () => undefined,
  setAccountLanguage: () => undefined,
  languageLocked: false,
  languageReady: false,
})
export function useAuthLanguage() {
  const {
    language,
    setLanguage,
    setAccountLanguage,
    languageLocked,
    languageReady,
  } = useContext(languageContext)
  const t = (en: string, id: string) => (language === 'id' ? id : en)
  return {
    language,
    setLanguage,
    setAccountLanguage,
    languageLocked,
    languageReady,
    t,
  }
}
export function useAppearanceLabels() {
  const { resolvedTheme, setTheme } = useTheme()
  const { t } = useAuthLanguage()
  return {
    resolvedTheme,
    setTheme,
    label:
      resolvedTheme === 'dark'
        ? t('Switch to light appearance', 'Gunakan tampilan terang')
        : t('Switch to dark appearance', 'Gunakan tampilan gelap'),
  }
}
