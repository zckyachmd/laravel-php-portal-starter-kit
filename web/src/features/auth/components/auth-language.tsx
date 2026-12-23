import { useEffect, useState, type ReactNode } from 'react'
import { LanguageSelector } from '@/components/shared/language-selector'
import {
  languageContext,
  useAuthLanguage,
  type Language,
} from './auth-language-context'

const storageKey = 'portal-language'
export function AuthLanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem(storageKey) === 'id' ? 'id' : 'en'
    } catch {
      return 'en'
    }
  })
  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(storageKey, language)
    } catch {
      /* optional preference */
    }
    return () => {
      document.documentElement.lang = 'en'
    }
  }, [language])
  return (
    <languageContext.Provider value={{ language, setLanguage }}>
      {children}
    </languageContext.Provider>
  )
}
export function LanguageSelect({
  onChange,
  disabled,
}: { onChange?: (language: Language) => void; disabled?: boolean } = {}) {
  const { language, setLanguage, t } = useAuthLanguage()
  return (
    <LanguageSelector
      value={language}
      onChange={onChange ?? setLanguage}
      disabled={disabled}
      label={t('Language', 'Bahasa')}
    />
  )
}
