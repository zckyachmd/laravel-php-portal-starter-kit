import { accessDenied } from '../access-management/api/use-access-list.ts'
import type { AnnouncementView } from './announcement-state.ts'

/** An old filter page is never the new filter's authorized result. Keep the
 * stable search/filter controls while showing neutral rows in the same card. */
export function announcementReaderQueryView<T>(
  query: {
    isError: boolean
    isPending: boolean
    isPlaceholderData?: boolean
    data: T | undefined
    error: unknown
  },
  enabled: boolean,
): AnnouncementView<T> {
  if (!enabled || (query.isError && accessDenied(query.error)))
    return { kind: 'unavailable' }
  if (query.isError) return { kind: 'error' }
  if (query.isPending || query.isPlaceholderData || query.data === undefined)
    return { kind: 'loading' }
  return { kind: 'ready', data: query.data }
}
