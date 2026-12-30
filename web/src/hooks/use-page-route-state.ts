import { useCallback } from 'react'
import {
  useRouter,
  useRouterState,
  useSearch,
  type AnyRouter,
} from '@tanstack/react-router'

type Search = Record<string, unknown>
type SearchChange = Search | ((previous: Search) => Search)
type UpdateOptions = {
  replace?: boolean
  resetScroll?: boolean
  /** Explicitly clear scope-specific query state when changing scope. */
  reset?: boolean
}

/** One router adapter for page-level shareable state and existing route validators. */
export function usePageRouteState<T extends Search>(
  validate: (search: Search) => T,
) {
  const router = useRouter<AnyRouter>()
  const path = useRouterState({ select: (state) => state.location.pathname })
  const route = useSearch({ strict: false })
  const value = validate(route)
  const update = useCallback(
    (change: SearchChange, options: UpdateOptions = {}) => {
      // A late callback may not write filters into a newly opened route/team.
      if (router.state.location.pathname !== path) return
      void router.navigate({
        to: '.',
        search: (previous: Search) => {
          const patch = typeof change === 'function' ? change(previous) : change
          return validate(options.reset ? patch : { ...previous, ...patch })
        },
        replace: options.replace ?? false,
        resetScroll: options.resetScroll ?? false,
      })
    },
    [router, path, validate],
  )
  return { value, update }
}
