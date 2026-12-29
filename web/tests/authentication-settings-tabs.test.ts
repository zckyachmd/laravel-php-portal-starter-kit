import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  availableAuthenticationSettingsTabs,
  blocksAuthenticationDraftNavigation,
  resolveAuthenticationSettingsTab,
  validateAuthenticationSettingsSearch,
} from '../src/features/settings/authentication-route-state.ts'
import {
  canNavigateRegisteredPath,
  decodeAuthorizedNavigation,
  projectAuthorizedNavigation,
  protectedNavigationFallback,
  registeredNavigationLabel,
  type ProjectedNavigationNode,
} from '../src/features/account/api/authorized-navigation.ts'
import { updateAccessDraft } from '../src/features/settings/api/access-registration-settings-client.ts'

const mfa = 'settings.authentication.view'
const access = 'settings.access.view'
const en = (english: string) => english
const leaf = (
  id: string,
  position: number,
  key: string,
  name: string,
): ProjectedNavigationNode => ({
  id,
  kind: 'link',
  parent_id: null,
  position,
  label_en: name,
  label_id: name,
  icon: 'shield',
  route_key: key,
  locked: true,
})
const canonical = leaf(
  'settings-authentication',
  0,
  'settings-authentication',
  'Authentication',
)
const legacy = leaf(
  'settings-access-registration',
  1,
  'settings-access-registration',
  'Access & registration',
)
const links = (navigation: ProjectedNavigationNode[], caps: string[]) =>
  projectAuthorizedNavigation(
    decodeAuthorizedNavigation({ version: 3, navigation }),
    caps,
    en,
  ).flatMap((group) => group.items)

test('settings tabs require actual view permissions and never infer access from manage or admin role', () => {
  assert.deepEqual(availableAuthenticationSettingsTabs([mfa, access]), [
    'mfa',
    'registration',
    'recovery',
  ])
  assert.deepEqual(availableAuthenticationSettingsTabs([mfa]), ['mfa'])
  assert.deepEqual(availableAuthenticationSettingsTabs([access]), [
    'registration',
    'recovery',
  ])
  assert.deepEqual(
    availableAuthenticationSettingsTabs([
      'admin.console.enter',
      'settings.access.manage',
    ]),
    [],
  )
  assert.equal(
    resolveAuthenticationSettingsTab('mfa', [access]),
    'registration',
  )
  assert.equal(resolveAuthenticationSettingsTab('recovery', [mfa]), 'mfa')
  assert.equal(
    resolveAuthenticationSettingsTab('recovery', [access]),
    'recovery',
  )
  assert.equal(
    resolveAuthenticationSettingsTab(undefined, [access]),
    'registration',
  )
  assert.equal(
    resolveAuthenticationSettingsTab(undefined, [mfa, access]),
    'mfa',
  )
  assert.equal(resolveAuthenticationSettingsTab('registration', []), undefined)
  assert.deepEqual(validateAuthenticationSettingsSearch({ tab: ['mfa'] }), {
    tab: undefined,
  })
  assert.deepEqual(validateAuthenticationSettingsSearch({ tab: 'unknown' }), {
    tab: undefined,
  })
  assert.deepEqual(
    validateAuthenticationSettingsSearch({
      tab: 'registration',
      extra: 'ignored',
    }),
    { tab: 'registration' },
  )
})

test('canonical and legacy server projections expose one Authentication link for either authorized view scope', () => {
  for (const caps of [[mfa], [access], [mfa, access]]) {
    assert.deepEqual(
      links([canonical, legacy], caps).map(({ id, label }) => [id, label]),
      [['/settings/authentication', 'Authentication']],
    )
    assert.deepEqual(
      links([canonical], caps).map(({ id }) => id),
      ['/settings/authentication'],
    )
    assert.equal(
      canNavigateRegisteredPath('/settings/authentication', caps),
      true,
    )
    assert.deepEqual(
      protectedNavigationFallback(caps, en).flatMap((group) =>
        group.items.flatMap(
          (item) => item.children?.map((child) => child.id) ?? [],
        ),
      ),
      ['/settings/authentication'],
    )
  }
  assert.deepEqual(
    links([legacy], [access]).map(({ id, label }) => [id, label]),
    [['/settings/authentication', 'Authentication']],
  )
  assert.deepEqual(links([legacy], [mfa]), [])
  assert.deepEqual(links([canonical, legacy], ['admin.console.enter']), [])
  assert.equal(
    canNavigateRegisteredPath('/settings/authentication', [
      'admin.console.enter',
    ]),
    false,
  )
  assert.equal(
    canNavigateRegisteredPath('/settings/access-registration', [mfa]),
    false,
  )
  assert.equal(
    registeredNavigationLabel('/settings/access-registration', en),
    'Settings / Authentication',
  )
})

test('dirty navigation blocks cross-tab changes and other ordinary routes but never blocks session enforcement', () => {
  const mfaFrom = {
    fullPath: '/settings/authentication',
    search: { tab: 'mfa' },
  }
  const recoveryTo = {
    fullPath: '/settings/authentication',
    search: { tab: 'recovery' },
  }
  assert.equal(
    blocksAuthenticationDraftNavigation(true, mfaFrom, recoveryTo),
    true,
  )
  assert.equal(
    blocksAuthenticationDraftNavigation(false, mfaFrom, recoveryTo),
    false,
  )
  assert.equal(
    blocksAuthenticationDraftNavigation(true, mfaFrom, mfaFrom),
    false,
  )
  assert.equal(
    blocksAuthenticationDraftNavigation(true, mfaFrom, {
      fullPath: '/dashboard',
      search: {},
    }),
    true,
  )
  assert.equal(
    blocksAuthenticationDraftNavigation(true, mfaFrom, {
      fullPath: '/mfa-enrollment',
      search: {},
    }),
    false,
  )
  assert.equal(
    blocksAuthenticationDraftNavigation(true, recoveryTo, {
      fullPath: '/login',
      search: {},
    }),
    false,
  )
})

test('section-specific access draft retains all other flags and expected policy version', () => {
  const current = {
    registration_enabled: true,
    forgot_password_enabled: false,
    reset_email_enabled: true,
    invitation_enabled: false,
    version: 7,
  }
  const registrationDraft = updateAccessDraft(
    null,
    current,
    'registration_enabled',
    false,
  )
  assert.deepEqual(registrationDraft, {
    ...current,
    registration_enabled: false,
  })
  const recoveryDraft = updateAccessDraft(
    null,
    current,
    'reset_email_enabled',
    false,
  )
  assert.deepEqual(recoveryDraft, { ...current, reset_email_enabled: false })
  assert.equal(
    updateAccessDraft(recoveryDraft, current, 'reset_email_enabled', true),
    null,
  )
})
