import { useInfiniteQuery } from '@tanstack/react-query'
import { getAccountNotifications } from './account-notifications'
export const accountInboxPrefix = (accountId: string) =>
  ['account', accountId, 'notifications'] as const
/** Account boundary participates in the key so an old revision's download capability is never retained. */
export function useAccountInboxPages(
  accountId: string,
  identity: string,
  unreadOnly: boolean,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: [...accountInboxPrefix(accountId), identity, unreadOnly],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      getAccountNotifications(unreadOnly, pageParam, signal),
    getNextPageParam: (page, pages, _last, params) =>
      page.next_cursor && !params.includes(page.next_cursor) && pages.length
        ? page.next_cursor
        : undefined,
    enabled: !!accountId && enabled,
    retry: false,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
  })
}
