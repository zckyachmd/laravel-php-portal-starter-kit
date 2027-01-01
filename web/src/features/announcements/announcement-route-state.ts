import {
  routeFilterPage,
  routeFilterText,
} from '../../lib/page-filter-schema.ts'
import { isAnnouncementId } from './api/announcement-client.ts'
export function validateAnnouncementSearch(value: Record<string, unknown>): {
  search?: string
  audience?: 'global' | 'team'
  unread?: boolean
  id?: string
} {
  return {
    search: routeFilterText(value.search, 120, {
      numeric: true,
      truncate: true,
    }),
    audience:
      value.audience === 'global' || value.audience === 'team'
        ? value.audience
        : undefined,
    unread: value.unread === true || value.unread === 'true' ? true : undefined,
    id: isAnnouncementId(value.id) ? value.id : undefined,
  }
}

export function validateAnnouncementManagementSearch(
  value: Record<string, unknown>,
): {
  search?: string
  status?:
    | 'draft'
    | 'scheduled'
    | 'schedule_failed'
    | 'published'
    | 'expired'
    | 'archived'
  audience?: 'global' | 'teams'
  page?: number
} {
  return {
    search: routeFilterText(value.search, 120, {
      numeric: true,
      truncate: true,
    }),
    status:
      value.status === 'draft' ||
      value.status === 'scheduled' ||
      value.status === 'schedule_failed' ||
      value.status === 'published' ||
      value.status === 'expired' ||
      value.status === 'archived'
        ? value.status
        : undefined,
    audience:
      value.audience === 'global' || value.audience === 'teams'
        ? value.audience
        : undefined,
    page: routeFilterPage(value.page, 1000),
  }
}

/** Only a deliberate save-and-review transition can set this; it never commits publication. */
export function validateAnnouncementEditorSearch(
  value: Record<string, unknown>,
): ReturnType<typeof validateAnnouncementManagementSearch> & {
  review?: 'publish' | 'schedule'
} {
  return {
    ...validateAnnouncementManagementSearch(value),
    review:
      value.review === 'publish' || value.review === 'schedule'
        ? value.review
        : undefined,
  }
}
