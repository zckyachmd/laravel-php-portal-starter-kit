import type { QueryState } from '@tanstack/react-query'

export type PreparedRead = Pick<
  QueryState,
  'status' | 'dataUpdatedAt' | 'errorUpdatedAt'
>

export function matchesPreparedRead(
  state: QueryState,
  prepared: PreparedRead | undefined,
) {
  return (
    !!prepared &&
    state.fetchStatus === 'idle' &&
    !state.isInvalidated &&
    state.status === prepared.status &&
    state.dataUpdatedAt === prepared.dataUpdatedAt &&
    state.errorUpdatedAt === prepared.errorUpdatedAt
  )
}

/** An exact freshly loaded route read is not stale merely because an observer
 * changes its query key at commit. Invalidation, another response, focus and
 * reconnect still use normal authoritative refetch behavior. No time grace. */
export function preparedReadFreshness(
  state: QueryState,
  prepared: PreparedRead | undefined,
) {
  return matchesPreparedRead(state, prepared) ? Infinity : 0
}
