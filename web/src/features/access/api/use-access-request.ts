import { useQuery } from '@tanstack/react-query'
import { useSessionIdentity } from '@/features/auth'
import {
  getAccessRequestTargets,
  getOwnAccessRequest,
} from './access-request-client'

export const accessRequestKey = (id: string) =>
  ['access-request', id, 'own'] as const
const accessTargetsKey = (id: string) =>
  ['access-request', id, 'targets'] as const

export function useOwnRequest(id: string, enabled = true, watch = false) {
  return useQuery({
    queryKey: accessRequestKey(id),
    queryFn: ({ signal }) => getOwnAccessRequest(id, signal),
    enabled: enabled && !!id,
    retry: false,
    staleTime: 5000,
    refetchInterval: watch
      ? (query) =>
          query.state.status === 'success' &&
          query.state.data?.request?.state === 'pending'
            ? 5000
            : false
      : false,
    refetchOnWindowFocus: 'always',
  })
}

export function useRequestTargets(id: string, enabled = true) {
  return useQuery({
    queryKey: accessTargetsKey(id),
    queryFn: ({ signal }) => getAccessRequestTargets(signal),
    enabled: enabled && !!id,
    retry: false,
    staleTime: 30000,
    refetchOnWindowFocus: 'always',
  })
}

/** A scoped entry is shown only for an actual eligible team choice or an existing pending request. */
export function useTeamRequestEntry() {
  const session = useSessionIdentity()
  const id = session.user?.id ?? ''
  const targets = useRequestTargets(id, session.state === 'authenticated')
  const own = useOwnRequest(
    id,
    targets.data?.scope === 'team' && !targets.isError,
  )
  return {
    show:
      session.state === 'authenticated' &&
      !targets.isError &&
      targets.data?.scope === 'team' &&
      (targets.data.teams.length > 0 ||
        (!own.isError &&
          own.data?.request?.scope === 'team' &&
          own.data.request.state === 'pending')),
  }
}
