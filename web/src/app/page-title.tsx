import { useLayoutEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useDocumentLanguage } from './document-language'
import { pageTitle } from './page-title-state'
import { router } from './router'

export function PageTitle() {
  const location = useRouterState({
    router,
    select: (state) => state.resolvedLocation ?? state.location,
  })
  const language = useDocumentLanguage()
  const descriptor = useApplicationDescriptor()
  const title = pageTitle(
    location.pathname,
    location.search,
    language,
    descriptor.data?.name ?? 'Portal',
  )
  useLayoutEffect(() => {
    document.title = title
  }, [title])
  return null
}
