import { useSyncExternalStore } from 'react'

function readLanguage() {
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
  return useSyncExternalStore(subscribeLanguage, readLanguage, () => 'en')
}
