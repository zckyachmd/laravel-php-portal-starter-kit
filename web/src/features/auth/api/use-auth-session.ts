import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { getAuthOptions, getSession } from './auth-client'
import {
  authBoundaryIdentity,
  canUseBackgroundSessionCheck,
  isPrivateQueryKey,
  sessionKey,
  shouldCheckRestrictedAccess,
  type Session,
} from './session-state'

export { authBoundaryIdentity, sessionKey } from './session-state'

export function useAuthSession() {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) =>
      getSession(
        signal,
        canUseBackgroundSessionCheck(client.getQueryData<Session>(sessionKey)),
      ),
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    gcTime: 0,
  })
  const restricted = query.data?.state === 'access_required'
  const refetch = query.refetch
  useEffect(() => {
    if (!restricted) return
    const timer = setInterval(() => {
      if (
        shouldCheckRestrictedAccess(
          client.getQueryData<Session>(sessionKey),
          document.visibilityState === 'visible',
          document.hasFocus(),
          navigator.onLine,
        )
      )
        void refetch({ cancelRefetch: false })
    }, 30_000)
    return () => clearInterval(timer)
  }, [client, restricted, refetch])
  return query
}

export function useAuthBoundary(session?: Session, generation = 0) {
  const client = useQueryClient()
  const identity = authBoundaryIdentity(session)
  const key = identity ? identity + ':' + generation : ''
  const [boundary, setBoundary] = useState({ key, ready: false })
  if (boundary.key !== key) setBoundary({ key, ready: false })

  useEffect(() => {
    let active = true
    void client
      .cancelQueries({ predicate: (q) => isPrivateQueryKey(q.queryKey) })
      .then(() => {
        if (!active) return
        client.removeQueries({
          predicate: (q) => isPrivateQueryKey(q.queryKey),
        })
        if (key) setBoundary({ key, ready: true })
      })
    return () => {
      active = false
    }
  }, [client, key])
  return !!key && boundary.key === key && boundary.ready
}

export function useSessionRefresh() {
  const client = useQueryClient()
  return useCallback(async () => {
    await client.cancelQueries({ queryKey: sessionKey })
    await client.cancelQueries({
      predicate: (q) => isPrivateQueryKey(q.queryKey),
    })
    client.removeQueries({
      predicate: (q) => isPrivateQueryKey(q.queryKey),
    })
    return client.fetchQuery({
      queryKey: sessionKey,
      queryFn: ({ signal }) => getSession(signal),
      staleTime: 0,
      retry: false,
    })
  }, [client])
}

export function useAuthOptions({
  enabled = true,
  refetchOnMount = true,
}: { enabled?: boolean; refetchOnMount?: boolean } = {}) {
  return useQuery({
    queryKey: ['auth', 'options'],
    enabled,
    refetchOnMount,
    queryFn: ({ signal }) => getAuthOptions(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
}
