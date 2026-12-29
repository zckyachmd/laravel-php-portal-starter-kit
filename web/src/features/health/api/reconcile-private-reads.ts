import type { QueryClient, QueryState } from '@tanstack/react-query'
import { isPrivateQueryKey } from '../../auth/api/session-state.ts'
import { ApiHttpError } from '../../../services/api/client.ts'

type Outcome = 'ready' | 'denied' | 'blocked'

export function privateReadOutcome(
  states: readonly Pick<
    QueryState,
    'status' | 'fetchStatus' | 'dataUpdatedAt' | 'error'
  >[],
  started: number,
): Outcome {
  if (
    states.some(
      (state) =>
        state.status === 'error' &&
        state.error instanceof ApiHttpError &&
        [401, 403, 404].includes(state.error.status),
    )
  )
    return 'denied'
  if (
    states.some(
      (state) =>
        state.status !== 'success' ||
        state.fetchStatus !== 'idle' ||
        state.dataUpdatedAt < started,
    )
  )
    return 'blocked'
  return 'ready'
}

/** Recheck all currently enabled private reads before revealing the mounted
 * same-identity view. Inactive data cannot authorize a visible route. */
export async function reconcilePrivateReads(
  client: QueryClient,
): Promise<Outcome> {
  const filter = {
    type: 'active' as const,
    predicate: (query: { queryKey: readonly unknown[] }) =>
      isPrivateQueryKey(query.queryKey),
  }
  // A no-data in-flight fetch is otherwise reused by TanStack Query even
  // when cancelRefetch is true. It cannot establish post-outage freshness.
  await client.cancelQueries(filter)
  const started = Date.now()
  await client.refetchQueries(filter, {
    cancelRefetch: true,
    throwOnError: false,
  })
  return privateReadOutcome(
    client
      .getQueryCache()
      .findAll(filter)
      .map((query) => query.state),
    started,
  )
}
