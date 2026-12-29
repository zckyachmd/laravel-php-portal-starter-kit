import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react'
import { useTheme } from '@/lib/theme-context'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { LanguageSelector } from '@/components/shared/language-selector'
import {
  languageContext,
  useAuthLanguage,
  type Language,
} from './auth-language-context'

const storageKey = 'portal-language'
export function AuthLanguageProvider({ children }: { children: ReactNode }) {
  const descriptor = useApplicationDescriptor()
  const { applyDefaultTheme } = useTheme()
  const [personal, setPersonal] = useState<Language | null>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      return stored === 'id' || stored === 'en' ? stored : null
    } catch {
      return null
    }
  })
  const [accountLanguage, setAccountLanguage] = useState<Language | null>(null)
  const policy = descriptor.data
  const languageLocked = policy?.locale_locked === true
  const languageReady = !!policy && !descriptor.isError
  const language = languageLocked
    ? policy.default_locale
    : (accountLanguage ?? personal ?? policy?.default_locale ?? 'en')
  const setLanguage = useCallback(
    (value: Language) => {
      if (!languageReady || languageLocked) return
      setPersonal(value)
      try {
        localStorage.setItem(storageKey, value)
      } catch {
        /* optional local preference */
      }
    },
    [languageReady, languageLocked],
  )
  useEffect(() => {
    document.documentElement.lang = language
    return () => {
      document.documentElement.lang = 'en'
    }
  }, [language])
  useLayoutEffect(() => {
    if (policy) applyDefaultTheme(policy.default_appearance)
  }, [policy, applyDefaultTheme])
  return (
    <languageContext.Provider
      value={{
        language,
        setLanguage,
        setAccountLanguage,
        languageLocked,
        languageReady,
      }}
    >
      {children}
    </languageContext.Provider>
  )
}
export function LanguageSelect({
  onChange,
  disabled,
}: { onChange?: (language: Language) => void; disabled?: boolean } = {}) {
  const { language, setLanguage, t, languageLocked, languageReady } =
    useAuthLanguage()
  return (
    <LanguageSelector
      value={language}
      presentation="code"
      variant="outline"
      triggerClassName="auth-review-control"
      onChange={onChange ?? setLanguage}
      disabled={disabled || languageLocked || !languageReady}
      label={
        languageLocked
          ? t('Language managed by application', 'Bahasa dikelola aplikasi')
          : t('Language', 'Bahasa')
      }
    />
  )
}
