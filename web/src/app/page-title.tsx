import { useLayoutEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useDocumentLanguage } from './document-language'
import { resolveDocumentTitle, validBrandTitleHint } from './page-title-state'
import { router } from './router'

export function PageTitle() {
  const location = useRouterState({
    router,
    select: (state) => state.resolvedLocation,
  })
  const language = useDocumentLanguage()
  const descriptor = useApplicationDescriptor()
  const verifiedName = validBrandTitleHint(descriptor.data?.name)
  const storageKey = 'portal-brand-title:' + import.meta.env.BASE_URL
  let cachedName: string | null = null
  if (!verifiedName && descriptor.isError) {
    try {
      cachedName = validBrandTitleHint(localStorage.getItem(storageKey))
    } catch {
      // Optional public brand hint.
    }
  }
  const title = resolveDocumentTitle(location, language, {
    name: verifiedName ?? cachedName ?? undefined,
    failed: descriptor.isError,
  })
  useLayoutEffect(() => {
    if (verifiedName) {
      try {
        if (localStorage.getItem(storageKey) !== verifiedName)
          localStorage.setItem(storageKey, verifiedName)
      } catch {
        // Never depend on browser storage for presentation.
      }
    }
    if (title !== null && document.title !== title) document.title = title
  }, [title, verifiedName, storageKey])
  return null
}
