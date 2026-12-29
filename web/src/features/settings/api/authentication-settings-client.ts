import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AuthenticationSettings } from '@/services/api/generated/authenticationSettings'
import type { AuthenticationSettingsInput } from '@/services/api/generated/authenticationSettingsInput'
import type { MfaRule } from '@/services/api/generated/mfaRule'
import type { MfaRuleTarget } from '@/services/api/generated/mfaRuleTarget'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const roleId = /^[1-9][0-9]{0,18}$/

function decodeRule(value: unknown, teams: boolean): MfaRule {
  if (!record(value)) throw new ApiResponseError('Invalid MFA target')
  const { kind, app_role_id, team_id, team_role_id } = value
  if (
    kind === 'app_role' &&
    typeof app_role_id === 'string' &&
    roleId.test(app_role_id) &&
    team_id === null &&
    team_role_id === null
  )
    return { kind, app_role_id, team_id, team_role_id }
  if (
    teams &&
    app_role_id === null &&
    typeof team_id === 'string' &&
    uuid.test(team_id)
  ) {
    if (kind === 'team' && team_role_id === null)
      return { kind, app_role_id, team_id, team_role_id }
    if (
      kind === 'team_role' &&
      typeof team_role_id === 'string' &&
      uuid.test(team_role_id)
    )
      return { kind, app_role_id, team_id, team_role_id }
  }
  throw new ApiResponseError('Invalid MFA target')
}

export function ruleKey(rule: MfaRule): string {
  return rule.kind === 'app_role'
    ? 'app_role:' + rule.app_role_id
    : rule.kind === 'team'
      ? 'team:' + rule.team_id
      : 'team_role:' + rule.team_id + ':' + rule.team_role_id
}

export function decodeAuthenticationSettings(
  value: unknown,
): AuthenticationSettings {
  if (
    !record(value) ||
    typeof value.force_mfa !== 'boolean' ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    value.version > Number.MAX_SAFE_INTEGER - 1 ||
    (value.teams_mode !== 'single_workspace' &&
      value.teams_mode !== 'team_workspace') ||
    !Array.isArray(value.rules) ||
    value.rules.length > 100 ||
    !Array.isArray(value.targets) ||
    value.targets.length > 1500
  )
    throw new ApiResponseError('Invalid authentication policy')
  const teams = value.teams_mode === 'team_workspace'
  const rules = value.rules.map((rule) => decodeRule(rule, teams))
  const targets: MfaRuleTarget[] = value.targets.map((target) => {
    if (
      !record(target) ||
      typeof target.label !== 'string' ||
      (target.team_label !== null && typeof target.team_label !== 'string')
    )
      throw new ApiResponseError('Invalid MFA target catalog')
    const rule = decodeRule(target, teams)
    if ((rule.kind === 'team_role') !== (target.team_label !== null))
      throw new ApiResponseError('Invalid MFA target catalog')
    return { ...rule, label: target.label, team_label: target.team_label }
  })
  if (
    new Set(rules.map(ruleKey)).size !== rules.length ||
    new Set(targets.map(ruleKey)).size !== targets.length
  )
    throw new ApiResponseError('Duplicate MFA target')
  return {
    force_mfa: value.force_mfa,
    version: value.version,
    rules,
    targets,
    teams_mode: value.teams_mode,
  }
}

const path = '/api/v1/settings/authentication' as const
export function getAuthenticationSettings(signal?: AbortSignal) {
  return getJson(path, decodeAuthenticationSettings, signal, 'no-store')
}
export async function updateAuthenticationSettings(
  input: AuthenticationSettingsInput,
) {
  const response = await sessionMutation(path, 'PATCH', { ...input }, [200])
  assertPortalPrefix(response)
  if (!response.headers.get('Content-Type')?.startsWith('application/json'))
    throw new ApiResponseError('Invalid authentication policy response')
  return decodeAuthenticationSettings(await response.json())
}
export function policyConflict(
  requested: AuthenticationSettings | null,
  current: AuthenticationSettings,
): boolean {
  return requested !== null && requested.version !== current.version
}
export function updateAuthenticationDraft(
  draft: AuthenticationSettings | null,
  current: AuthenticationSettings,
  change: Partial<Pick<AuthenticationSettings, 'force_mfa' | 'rules'>>,
): AuthenticationSettings | null {
  const next = { ...(draft ?? current), ...change }
  const a = next.rules.map(ruleKey).sort()
  const b = current.rules.map(ruleKey).sort()
  return next.force_mfa === current.force_mfa &&
    a.length === b.length &&
    a.every((key, index) => key === b[index])
    ? null
    : next
}
