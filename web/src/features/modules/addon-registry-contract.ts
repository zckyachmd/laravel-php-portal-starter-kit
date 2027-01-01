/**
 * Exact reviewed optional add-on HTTP descriptor contract. Only the canonical
 * policy endpoint can authorize or commit activation.
 * Ordinary module availability/navigation never synthesize an add-on descriptor.
 */
const addonPolicies = {
  announcements: {
    view: 'settings.announcements.view',
    activate: 'settings.announcements.activate',
    settingsRoute: 'settings-modules-announcements',
  },
  chat: {
    view: 'settings.chat.view',
    activate: 'settings.chat.activate',
    settingsRoute: 'settings-modules-chat',
  },
} as const

export type AddonKey = keyof typeof addonPolicies
export type AddonSettingsRouteKey =
  (typeof addonPolicies)[AddonKey]['settingsRoute']
export type AddonState = 'enabled' | 'disabled' | 'unavailable'

export type ModuleAddonDescriptor = {
  key: AddonKey
  /** Current persisted policy state, unavailable only if it cannot be verified. */
  state: AddonState
  policy_version: number | null
  /** Runtime readiness distinct from enabled policy or visible navigation. */
  deployment_available: boolean
  can_activate: boolean
  can_view_settings: boolean
  settings_route_key: AddonSettingsRouteKey | null
}

export type AddonReviewIntent = {
  key: AddonKey
  enabled: boolean
  expectedVersion: number
}

function isAddonKey(value: unknown): value is AddonKey {
  return typeof value === 'string' && Object.hasOwn(addonPolicies, value)
}

function isPolicyVersion(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value < Number.MAX_SAFE_INTEGER
  )
}

/** Unknown/malformed descriptors fail closed. Known unavailable adapters have no authority. */
export function decodeAddonDescriptor(
  value: unknown,
): ModuleAddonDescriptor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Record<string, unknown>
  if (
    Object.keys(item).length !== 7 ||
    !isAddonKey(item.key) ||
    typeof item.state !== 'string' ||
    !['enabled', 'disabled', 'unavailable'].includes(item.state) ||
    typeof item.deployment_available !== 'boolean' ||
    typeof item.can_activate !== 'boolean' ||
    typeof item.can_view_settings !== 'boolean' ||
    (item.state === 'unavailable'
      ? item.policy_version !== null ||
        item.can_activate ||
        item.deployment_available
      : !isPolicyVersion(item.policy_version)) ||
    (item.settings_route_key !== null &&
      item.settings_route_key !== addonPolicies[item.key].settingsRoute) ||
    item.can_view_settings !== (item.settings_route_key !== null) ||
    (item.state === 'disabled' &&
      !item.deployment_available &&
      item.can_activate)
  )
    return null
  return {
    key: item.key,
    state: item.state as AddonState,
    policy_version: item.policy_version as number | null,
    deployment_available: item.deployment_available,
    can_activate: item.can_activate,
    can_view_settings: item.can_view_settings,
    settings_route_key: item.settings_route_key as AddonSettingsRouteKey | null,
  }
}

/** Settings are configuration-only and require a live, enabled add-on. */
export function addonSettingsAvailable({
  enabled,
  deploymentAvailable,
  canView,
}: {
  enabled: boolean
  deploymentAvailable: boolean
  canView: boolean
}) {
  return enabled && deploymentAvailable && canView
}

export function addonControlModel({
  descriptor,
  capabilities,
  registeredSettingsRoutes,
  authorityReady,
  busy,
  surface = 'modules',
}: {
  descriptor: unknown
  capabilities: readonly string[]
  /** Route keys proven present in the current authenticated route manifest. */
  registeredSettingsRoutes: readonly string[]
  authorityReady: boolean
  busy: boolean
  surface?: 'modules' | 'settings'
}) {
  const item = decodeAddonDescriptor(descriptor)
  if (
    !item ||
    (surface === 'modules' && !capabilities.includes('modules.view'))
  )
    return null
  const policy = addonPolicies[item.key]
  if (surface === 'settings' && !capabilities.includes(policy.view)) return null
  const canActivate =
    surface === 'modules' &&
    item.can_activate &&
    [policy.view, policy.activate].every((permission) =>
      capabilities.includes(permission),
    )
  const canReviewState =
    item.state !== 'unavailable' &&
    // An enabled policy may still be safely disabled when deployment support is lost.
    (item.state === 'enabled' || item.deployment_available)
  const showSwitch = canActivate && canReviewState
  const canReview = showSwitch && authorityReady && !busy
  const settingsRoute =
    addonSettingsAvailable({
      enabled: item.state === 'enabled',
      deploymentAvailable: item.deployment_available,
      canView: item.can_view_settings,
    }) &&
    capabilities.includes(policy.view) &&
    item.settings_route_key === policy.settingsRoute &&
    registeredSettingsRoutes.includes(policy.settingsRoute)
      ? policy.settingsRoute
      : null
  return {
    state: item.state,
    deploymentAvailable: item.deployment_available,
    showSwitch,
    canReview,
    settingsRoute,
    canOpenSettings: !!settingsRoute && authorityReady && !busy,
    review(next: boolean): AddonReviewIntent | null {
      if (
        !canReview ||
        !isPolicyVersion(item.policy_version) ||
        next === (item.state === 'enabled')
      )
        return null
      return {
        key: item.key,
        enabled: next,
        expectedVersion: item.policy_version,
      }
    },
  }
}

export const addonSettingsPaths = {
  'settings-modules-announcements': '/settings/modules/announcements',
  'settings-modules-chat': '/settings/modules/chat',
} as const satisfies Record<AddonSettingsRouteKey, string>

export function registeredAddonSettingsRoutes(routePaths: readonly string[]) {
  return (Object.keys(addonSettingsPaths) as AddonSettingsRouteKey[]).filter(
    (key) => routePaths.includes(addonSettingsPaths[key]),
  )
}

export function decodeAddonList(
  value: unknown,
): ModuleAddonDescriptor[] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const envelope = value as Record<string, unknown>
  if (
    Object.keys(envelope).length !== 1 ||
    !Array.isArray(envelope.addons) ||
    envelope.addons.length > 2
  )
    return null
  const items = envelope.addons.map(decodeAddonDescriptor)
  if (
    items.some((item) => !item) ||
    new Set(items.map((item) => item?.key)).size !== items.length
  )
    return null
  return items as ModuleAddonDescriptor[]
}

export type AddonActivationReview = AddonReviewIntent & { token: string }
export type AddonActivationReceipt = {
  enabled: boolean
  policy_version: number
  deployment_available: boolean
}

export function decodeAddonReview(
  value: unknown,
  intent: AddonReviewIntent,
): AddonActivationReview | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Record<string, unknown>
  if (
    Object.keys(item).length !== 3 ||
    item.enabled !== intent.enabled ||
    item.policy_version !== intent.expectedVersion ||
    typeof item.token !== 'string' ||
    !/^[A-Za-z0-9]{64}$/.test(item.token)
  )
    return null
  return { ...intent, token: item.token }
}

export function decodeAddonReceipt(
  value: unknown,
  intent: AddonReviewIntent,
): AddonActivationReceipt | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Record<string, unknown>
  if (
    Object.keys(item).length !== 3 ||
    item.enabled !== intent.enabled ||
    item.policy_version !== intent.expectedVersion + 1 ||
    !isPolicyVersion(item.policy_version) ||
    typeof item.deployment_available !== 'boolean'
  )
    return null
  return {
    enabled: intent.enabled,
    policy_version: item.policy_version,
    deployment_available: item.deployment_available,
  }
}

export function isCurrentAddonIntent(
  intent: AddonReviewIntent,
  descriptors: readonly ModuleAddonDescriptor[],
  capabilities: readonly string[],
  surface: 'modules' | 'settings' = 'modules',
) {
  const item = descriptors.find((descriptor) => descriptor.key === intent.key)
  const current = addonControlModel({
    descriptor: item,
    capabilities,
    registeredSettingsRoutes: [],
    authorityReady: true,
    busy: false,
    surface,
  })?.review(intent.enabled)
  return (
    current?.expectedVersion === intent.expectedVersion &&
    current.key === intent.key
  )
}
