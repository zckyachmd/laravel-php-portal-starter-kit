import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { getAuthOptions, getSession } from './auth-client'
import { isPrivateQueryKey, type Session } from './session-state'

export const sessionKey = ['auth', 'session'] as const

export function useAuthSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => getSession(signal),
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    gcTime: 0,
  })
}

export function authBoundaryIdentity(session: Session | undefined) {
  return session
    ? session.state +
        ':' +
        (session.user?.id ?? '') +
        ':' +
        [...session.capabilities].sort().join(',')
    : ''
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

export function useAuthOptions() {
  return useQuery({
    queryKey: ['auth', 'options'],
    queryFn: ({ signal }) => getAuthOptions(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
}
