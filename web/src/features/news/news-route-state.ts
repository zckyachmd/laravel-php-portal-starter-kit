import { newsId } from './api/news-client.ts'
export function validateNewsSearch(value: Record<string, unknown>): {
  search?: string
  audience?: 'global' | 'team'
  unread?: boolean
  id?: string
} {
  return {
    search:
      typeof value.search === 'string'
        ? value.search.slice(0, 120) || undefined
        : undefined,
    audience:
      value.audience === 'global' || value.audience === 'team'
        ? value.audience
        : undefined,
    unread: value.unread === true || value.unread === 'true' ? true : undefined,
    id: newsId(value.id) ? value.id : undefined,
  }
}

export function validateNewsManagementSearch(value: Record<string, unknown>): {
  search?: string
  status?: 'draft' | 'published' | 'expired' | 'archived'
  audience?: 'global' | 'teams'
  page?: number
} {
  const page = Number(value.page)
  return {
    search:
      typeof value.search === 'string'
        ? value.search.slice(0, 120) || undefined
        : undefined,
    status:
      value.status === 'draft' ||
      value.status === 'published' ||
      value.status === 'expired' ||
      value.status === 'archived'
        ? value.status
        : undefined,
    audience:
      value.audience === 'global' || value.audience === 'teams'
        ? value.audience
        : undefined,
    page: Number.isInteger(page) && page > 1 && page <= 1000 ? page : undefined,
  }
}
