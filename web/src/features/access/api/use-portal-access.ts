import { useQuery } from '@tanstack/react-query'
import { getAccess } from './get-access'
export function usePortalAccess(identity: string) {
  return useQuery({
    queryKey: ['access', identity],
    queryFn: ({ signal }) => getAccess(signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}
