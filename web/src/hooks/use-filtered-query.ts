import {
  hashKey,
  useQuery,
  type QueryFunction,
  type PlaceholderDataFunction,
  type QueryKey,
  type UseQueryOptions,
} from '@tanstack/react-query'
import { useContext, useEffect, useState } from 'react'
import { sessionContext } from '@/features/auth/components/auth-session-context'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import {
  FILTER_REQUEST_DELAY,
  waitForFilterStability,
  nextFilterRequest,
  filteredObserverKey,
  settleFilterRequest,
  type FilterRequestState,
} from './filter-request-delay'

type NonFunctionData<T> = T extends Function ? never : T
type FilteredOptions<TQueryFnData, TError, TData, TKey extends QueryKey> = Omit<
  UseQueryOptions<TQueryFnData, TError, TData, TKey>,
  'queryFn' | 'placeholderData'
> & {
  queryFn: QueryFunction<TQueryFnData, TKey>
  filterScope: QueryKey
  filterDelay?: number
  placeholderData?: PlaceholderDataFunction<
    NonFunctionData<TQueryFnData>,
    TError,
    NonFunctionData<TQueryFnData>,
    TKey
  >
}

/**
 * The selected filter and exact query identity change immediately; only the
 * network read waits for a same-scope burst to settle. TanStack Query aborts
 * the superseded key (including our wait), so a typed character or a rapid
 * sort/facet change never fetches a stale combination of page parameters.
 * Initial reads and account/team/admission changes are not debounced.
 */
export function useFilteredQuery<
  TQueryFnData,
  TError = Error,
  TData = TQueryFnData,
  TKey extends QueryKey = QueryKey,
>(input: FilteredOptions<TQueryFnData, TError, TData, TKey>) {
  const {
    filterScope: scope,
    filterDelay: delay = FILTER_REQUEST_DELAY,
    ...options
  } = input
  const session = useContext(sessionContext)
  const scopeKey = hashKey([
    authBoundaryIdentity(session ?? undefined),
    ...scope,
  ])
  const key = hashKey(options.queryKey)
  const [request, setRequest] = useState<FilterRequestState>({
    scope: scopeKey,
    key,
    generation: 0,
    waiting: false,
  })
  const next = nextFilterRequest(request, scopeKey, key)
  if (next !== request) setRequest(next)
  const { waiting, generation } = next
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(
      () => setRequest((current) => settleFilterRequest(current, generation)),
      delay,
    )
    return () => clearTimeout(timer)
  }, [waiting, generation, delay])

  const priorData = options.placeholderData
  const disabled = options.enabled === false
  return useQuery({
    ...options,
    queryKey: filteredObserverKey(options.queryKey, disabled),
    meta: { ...options.meta, portalFilterScope: scopeKey },
    queryFn: async (context) => {
      if (disabled) throw new Error('Filtered read unavailable')
      if (waiting) await waitForFilterStability(context.signal, delay)
      return options.queryFn(context)
    },
    // A retained list is a presentation only. Never carry it through a change
    // of actor, access revision, endpoint scope, or dialog target.
    placeholderData:
      priorData && !disabled
        ? (previous, previousQuery) =>
            previousQuery?.meta?.portalFilterScope === scopeKey
              ? priorData(previous, previousQuery)
              : undefined
        : undefined,
  })
}
