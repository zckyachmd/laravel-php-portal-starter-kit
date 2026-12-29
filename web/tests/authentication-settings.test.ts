import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeAuthenticationSettings,
  policyConflict,
  ruleKey,
  updateAuthenticationDraft,
} from '../src/features/settings/api/authentication-settings-client.ts'
import type { AuthenticationSettings } from '../src/services/api/generated/authenticationSettings.ts'
import type { MfaRule } from '../src/services/api/generated/mfaRule.ts'

const baseline: AuthenticationSettings = {
  force_mfa: false,
  version: 1,
  rules: [],
  targets: [],
  teams_mode: 'single_workspace',
  password_expiry_days: null,
  passkeys_enabled: false,
  passkeys_capable: true,
  passkeys_available: false,
  allow_username_sign_in: true,
  allow_username_edit: true,
  username_pattern: 'standard',
  username_min_length: 3,
  username_max_length: 32,
  username_allowed_separators: ['dot', 'underscore', 'hyphen'],
  password_min_length: 12,
  password_require_uppercase: false,
  password_require_lowercase: false,
  password_require_digit: false,
  password_require_symbol: false,
}
const role: MfaRule = {
  kind: 'app_role',
  app_role_id: '10',
  team_id: null,
  team_role_id: null,
}
const team: MfaRule = {
  kind: 'team',
  app_role_id: null,
  team_id: '01234567-89ab-7cde-8f01-234567890abc',
  team_role_id: null,
}

test('decodes only exact boolean policy, safe version, and mode-valid distinct identities', () => {
  assert.deepEqual(decodeAuthenticationSettings(baseline), baseline)
  const withRole = {
    ...baseline,
    rules: [role],
    targets: [{ ...role, label: 'Reviewer', team_label: null }],
  }
  assert.deepEqual(decodeAuthenticationSettings(withRole), withRole)
  for (const input of [
    null,
    {},
    { ...baseline, force_mfa: 'false' },
    { ...baseline, version: 0 },
    { ...baseline, version: Number.MAX_SAFE_INTEGER },
    { ...baseline, version: 1.1 },
    { ...baseline, rules: [role, role] },
    { ...baseline, rules: [team] },
    { ...baseline, rules: [{ ...role, team_id: team.team_id }] },
  ])
    assert.throws(() => decodeAuthenticationSettings(input))
})

test('retains a stale draft as a conflict rather than adopting a newer revision', () => {
  const current = { ...baseline, version: 3 }
  assert.equal(policyConflict(null, current), false)
  assert.equal(policyConflict({ ...current, force_mfa: true }, current), false)
  assert.equal(
    policyConflict({ ...current, force_mfa: true, version: 2 }, current),
    true,
  )
})

test('global and rule edits persist together and compare exact rule identity', () => {
  const added = updateAuthenticationDraft(null, baseline, { rules: [role] })
  assert.deepEqual(added, { ...baseline, rules: [role] })
  assert.deepEqual(
    updateAuthenticationDraft(added, baseline, { force_mfa: true }),
    { ...baseline, force_mfa: true, rules: [role] },
  )
  assert.equal(updateAuthenticationDraft(added, baseline, { rules: [] }), null)
  const on = {
    ...baseline,
    teams_mode: 'team_workspace' as const,
    rules: [team],
  }
  assert.equal(ruleKey(team), 'team:' + team.team_id)
  assert.deepEqual(decodeAuthenticationSettings(on), on)
})
