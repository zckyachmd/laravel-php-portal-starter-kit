import { useQuery } from '@tanstack/react-query'
import { accountProfileKey } from './profile-presentation'
import {
  getProfile,
  getPreferences,
  getSecurity,
  getSessions,
  getPasskeys,
} from './account-client'

export function useAccountProfile(id: string) {
  return useQuery({
    queryKey: accountProfileKey(id),
    queryFn: ({ signal }) => getProfile(signal),
    retry: false,
  })
}
export function useAccountPreferences(id: string, enabled = true) {
  return useQuery({
    queryKey: ['account', id, 'preferences'],
    enabled,
    queryFn: ({ signal }) => getPreferences(signal),
    retry: false,
  })
}
export function useAccountSecurity(id: string) {
  return useQuery({
    queryKey: ['account', id, 'security'],
    queryFn: ({ signal }) => getSecurity(signal),
    retry: false,
  })
}
export function useAccountSessions(id: string) {
  return useQuery({
    queryKey: ['account', id, 'sessions'],
    queryFn: ({ signal }) => getSessions(signal),
    retry: false,
  })
}

export function useAccountPasskeys(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['account', id, 'passkeys'],
    queryFn: ({ signal }) => getPasskeys(signal),
    enabled,
    retry: false,
  })
}
