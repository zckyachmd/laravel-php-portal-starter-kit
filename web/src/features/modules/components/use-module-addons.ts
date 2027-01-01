import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useSessionIdentity } from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
} from '@/features/auth/api/session-state'
import { authorizedNavigationKey } from '@/features/account/api/authorized-navigation'
import {
  addonSettingsPaths,
  registeredAddonSettingsRoutes,
  type ModuleAddonDescriptor,
} from '../addon-registry-contract'
import { getAddons } from '../api/addon-client'
import { useAddonActivation } from './use-addon-activation'
import { moduleAddonActions } from '../module-directory'

/** Shared table receives the same authorized descriptor source and review infrastructure. */
export function useModuleAddons(authorityReady: boolean) {
  const session = useSessionIdentity()
  const identity = authBoundaryIdentity(session)
  const accountId = session.user?.id ?? ''
  const router = useRouter()
  const qc = useQueryClient()
  const enabled =
    session.state === 'authenticated' &&
    session.capabilities.includes('modules.view') &&
    !!accountId
  const query = useQuery({
    queryKey: ['modules', accountId, 'addons', identity],
    queryFn: ({ signal }) => getAddons(signal),
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const descriptors = enabled && !query.isError ? (query.data ?? []) : []
  const registeredSettingsRoutes = registeredAddonSettingsRoutes(
    Object.keys(router.routesByPath),
  )
  const ready =
    enabled && authorityReady && query.isSuccess && !query.isFetching
  const activation = useAddonActivation({
    identity,
    descriptors,
    capabilities: session.capabilities,
    authorityReady: ready,
    refresh: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: sessionKey, exact: true }),
        qc.invalidateQueries({ queryKey: ['news', accountId] }),
        qc.invalidateQueries({ queryKey: ['modules', accountId, 'addons'] }),
        qc.invalidateQueries({
          queryKey: ['modules', accountId, 'registry'],
          exact: true,
        }),
        qc.invalidateQueries({
          queryKey: authorizedNavigationKey(accountId),
          exact: true,
        }),
      ]),
  })
  function actions(descriptor: ModuleAddonDescriptor) {
    const { model, intent, settings } = moduleAddonActions(
      descriptor,
      session.capabilities,
      registeredSettingsRoutes,
      ready,
      activation.busy || !!activation.review,
    )
    return {
      model,
      intent,
      settings,
      activate: () => {
        if (intent) void activation.start(intent)
      },
      openSettings: () => {
        if (
          settings &&
          model?.canOpenSettings &&
          registeredSettingsRoutes.includes(settings)
        )
          void router.navigate({ to: addonSettingsPaths[settings] as never })
      },
    }
  }
  return { descriptors, query, activation, accountId, actions }
}
