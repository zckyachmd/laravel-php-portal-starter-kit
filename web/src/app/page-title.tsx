import { useLayoutEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useApplicationDescriptor } from '@/features/settings/api/application-settings-client'
import { useDocumentLanguage } from './document-language'
import { resolveDocumentTitle } from './page-title-state'
import { router } from './router'

export function PageTitle() {
  const location = useRouterState({
    router,
    select: (state) => state.resolvedLocation,
  })
  const language = useDocumentLanguage()
  const descriptor = useApplicationDescriptor()
  const title = resolveDocumentTitle(location, language, {
    name: descriptor.data?.name,
    failed: descriptor.isError,
  })
  useLayoutEffect(() => {
    if (title !== null && document.title !== title) document.title = title
  }, [title])
  return null
}
