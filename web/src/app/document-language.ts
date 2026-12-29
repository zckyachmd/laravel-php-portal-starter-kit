import { useSyncExternalStore } from 'react'

function readLanguage(): 'en' | 'id' {
  return document.documentElement.lang === 'id' ? 'id' : 'en'
}
function subscribeLanguage(listener: () => void) {
  const observer = new MutationObserver(listener)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  })
  return () => observer.disconnect()
}
export function useDocumentLanguage() {
  return useSyncExternalStore<'en' | 'id'>(
    subscribeLanguage,
    readLanguage,
    () => 'en',
  )
}
