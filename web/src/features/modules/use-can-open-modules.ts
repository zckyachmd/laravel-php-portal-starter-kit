import { useSessionIdentity } from '@/features/auth'
import { useAuthorizedNavigation } from '@/features/account/api/authorized-navigation'

export function useCanOpenModules() {
  const session = useSessionIdentity()
  const navigation = useAuthorizedNavigation(session.user?.id ?? '')
  return (
    session.state === 'authenticated' &&
    session.capabilities.includes('modules.view') &&
    !navigation.isError &&
    navigation.data?.navigation.some((node) => node.route_key === 'modules') ===
      true
  )
}
