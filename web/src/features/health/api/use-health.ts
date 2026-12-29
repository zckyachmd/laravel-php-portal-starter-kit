import { useQuery } from '@tanstack/react-query'
import { getHealth } from './get-health'

export function useHealth(monitor = false) {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => getHealth(signal),
    networkMode: 'always',
    retry: false,
    refetchOnReconnect: 'always',
    refetchInterval: monitor ? 30_000 : false,
  })
}
