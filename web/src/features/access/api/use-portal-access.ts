import { useQuery } from '@tanstack/react-query'
import {
  matchesPreparedRead,
  preparedReadFreshness,
  type PreparedRead,
} from '../../team-workspace/prepared-read.ts'
import { getAccess } from './get-access'
export function usePortalAccess(identity: string, prepared?: PreparedRead) {
  return useQuery({
    queryKey: ['access', identity],
    queryFn: ({ signal }) => getAccess(signal),
    retry: false,
    retryOnMount: !prepared,
    refetchOnMount: (query) => !matchesPreparedRead(query.state, prepared),
    staleTime: (query) => preparedReadFreshness(query.state, prepared),
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}
