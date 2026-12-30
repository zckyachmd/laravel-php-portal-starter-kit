export const logActorKinds = ['account', 'system'] as const
export const logTargetTypes = [
  'account',
  'role',
  'policy',
  'settings',
  'navigation',
  'export',
  'member',
  'join_code',
  'team',
  'invitation',
  'request',
] as const
export type LogTargetType = (typeof logTargetTypes)[number]

export const logChangedKeys = [
  'role.name',
  'role.description',
  'team.access_requests_open',
  ...[
    'force_mfa',
    'passkeys_enabled',
    'allow_username_sign_in',
    'allow_username_edit',
    'password_require_uppercase',
    'password_require_lowercase',
    'password_require_digit',
    'password_require_symbol',
    'analytics_enabled',
    'exports_enabled',
    'password_expiry_days',
    'password_min_length',
    'username_min_length',
    'username_max_length',
    'rules_count',
    'analytics_retention_days',
    'activity_visibility_days',
    'audit_visibility_days',
    'export_expiry_hours',
    'locale_locked',
    'timezone_locked',
    'branding_upload_enabled',
    'profile_cover_upload_enabled',
    'registration_enabled',
    'forgot_password_enabled',
    'reset_email_enabled',
    'invitation_enabled',
  ].map((name) => 'settings.' + name),
]

export type AdvancedLogFields = {
  actor_kind?: (typeof logActorKinds)[number]
  target_type?: LogTargetType
  event_ref?: string
  changed_key?: string
}

export function validEventReference(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 80 &&
    /^[a-z_]+:[A-Za-z0-9-]+$/.test(value)
  )
}

export function validateAdvancedLogFields(
  input: Record<string, unknown>,
): AdvancedLogFields {
  const result: AdvancedLogFields = {}
  const actor = logActorKinds.find((key) => key === input.actor_kind)
  const target = logTargetTypes.find((key) => key === input.target_type)
  if (actor) result.actor_kind = actor
  if (target) result.target_type = target
  if (validEventReference(input.event_ref)) result.event_ref = input.event_ref
  if (
    typeof input.changed_key === 'string' &&
    logChangedKeys.includes(input.changed_key)
  )
    result.changed_key = input.changed_key
  return result
}
