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
