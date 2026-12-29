export const joinRuleTypes = [
  'exact_email',
  'domain',
  'local_prefix',
  'local_suffix',
  'local_contains',
  'email_pattern',
] as const
export type RuleType = (typeof joinRuleTypes)[number]
export type JoinCondition =
  | { type: 'domain'; value: string; include_subdomains: boolean }
  | { type: Exclude<RuleType, 'domain'>; value: string }
export type MatchMode = 'all' | 'any'
export type JoinRuleGroup = { match: MatchMode; conditions: JoinCondition[] }
export type JoinEligibility = JoinRuleGroup & { groups: JoinRuleGroup[] }
export const emptyEligibility = (): JoinEligibility => ({
  match: 'all',
  conditions: [],
  groups: [],
})
const localLiteral = /^[a-z0-9.!#$%&'+/=?^_`{|}~-]+$/
const normalize = (value: string) =>
  value
    .replace(/^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g, '')
    .replace(/[A-Z]/g, (character) => character.toLowerCase())
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
function validDomainLiteral(domain: string) {
  return (
    domain.length <= 253 &&
    domain.split('.').length >= 2 &&
    domain.split('.').every((label) => dnsLabel.test(label))
  )
}
export function validJoinDomain(value: string) {
  return validDomainLiteral(normalize(value))
}
function validLocal(value: string) {
  return (
    value.length <= 64 &&
    localLiteral.test(value) &&
    !value.startsWith('.') &&
    !value.endsWith('.') &&
    !value.includes('..')
  )
}
export function splitJoinEmail(
  value: string,
): { local: string; domain: string } | null {
  const email = normalize(value),
    [local, domain, ...rest] = email.split('@')
  if (
    email.length > 254 ||
    !local ||
    !domain ||
    rest.length ||
    !validLocal(local) ||
    !validDomainLiteral(domain)
  )
    return null
  return { local, domain }
}
export function validJoinCondition(condition: JoinCondition) {
  const value = normalize(condition.value)
  switch (condition.type) {
    case 'exact_email':
      return splitJoinEmail(value) !== null
    case 'domain':
      return (
        validJoinDomain(value) &&
        typeof condition.include_subdomains === 'boolean'
      )
    case 'local_prefix':
    case 'local_suffix':
    case 'local_contains':
      return value.length <= 64 && localLiteral.test(value)
    case 'email_pattern': {
      const [local, domain, ...rest] = value.split('@')
      if (
        !local ||
        !domain ||
        rest.length ||
        value.length > 254 ||
        local.length > 65 ||
        !validDomainLiteral(domain)
      )
        return false
      const parts = local.split('*')
      return (
        parts.length === 2 &&
        parts.join('').length > 0 &&
        parts.every((part) => !part || localLiteral.test(part))
      )
    }
  }
}
export function normalizeJoinEligibility(
  value: JoinEligibility,
): JoinEligibility {
  const group = (g: JoinRuleGroup): JoinRuleGroup => ({
    match: g.match,
    conditions: g.conditions.map((c) =>
      c.type === 'domain'
        ? { ...c, value: normalize(c.value) }
        : { type: c.type, value: normalize(c.value) },
    ),
  })
  return { ...group(value), groups: value.groups.map(group) }
}
export type EligibilityError =
  | 'invalid_condition'
  | 'limit'
  | 'empty_group'
  | 'unrestricted_reuse'
  | 'local_requires_domain'
export function countJoinConditions(value: JoinEligibility) {
  return (
    value.conditions.length +
    value.groups.reduce((n, g) => n + g.conditions.length, 0)
  )
}
function combine(
  mode: MatchMode,
  branches: JoinCondition[][][],
): JoinCondition[][] {
  if (mode === 'any') return branches.flat()
  return branches.reduce<JoinCondition[][]>(
    (acc, part) =>
      acc.flatMap((existing) => part.map((next) => [...existing, ...next])),
    [[]],
  )
}
function groupBranches(group: JoinRuleGroup) {
  return combine(
    group.match,
    group.conditions.map((c) => [[c]]),
  )
}
export function validateJoinEligibility(
  input: JoinEligibility,
  limit: number,
): EligibilityError | null {
  if (
    !['all', 'any'].includes(input.match) ||
    input.groups.some((g) => !['all', 'any'].includes(g.match))
  )
    return 'invalid_condition'
  if (countJoinConditions(input) > 6 || input.groups.length > 3) return 'limit'
  if (input.groups.some((g) => g.conditions.length === 0)) return 'empty_group'
  if (
    [...input.conditions, ...input.groups.flatMap((g) => g.conditions)].some(
      (c) => !validJoinCondition(c),
    )
  )
    return 'invalid_condition'
  if (limit <= 1) return null
  if (countJoinConditions(input) === 0) return 'unrestricted_reuse'
  const branches = combine(input.match, [
    ...input.conditions.map((c) => [[c]]),
    ...input.groups.map(groupBranches),
  ])
  if (
    branches.some(
      (branch) =>
        branch.some((c) => c.type.startsWith('local_')) &&
        !branch.some(
          (c) =>
            c.type === 'domain' ||
            c.type === 'exact_email' ||
            c.type === 'email_pattern',
        ),
    )
  )
    return 'local_requires_domain'
  return null
}
function testCondition(
  c: JoinCondition,
  email: { local: string; domain: string },
): boolean {
  const value = normalize(c.value)
  switch (c.type) {
    case 'exact_email':
      return email.local + '@' + email.domain === value
    case 'domain':
      return (
        email.domain === value ||
        (c.include_subdomains && email.domain.endsWith('.' + value))
      )
    case 'local_prefix':
      return email.local.startsWith(value)
    case 'local_suffix':
      return email.local.endsWith(value)
    case 'local_contains':
      return email.local.includes(value)
    case 'email_pattern': {
      const [pattern, domain] = value.split('@'),
        [prefix, suffix] = pattern.split('*')
      return (
        email.domain === domain &&
        email.local.length >= prefix.length + suffix.length &&
        email.local.startsWith(prefix) &&
        email.local.endsWith(suffix)
      )
    }
  }
}
export function testJoinEmail(
  input: JoinEligibility,
  limit: number,
  value: string,
): boolean | null {
  const email = splitJoinEmail(value)
  if (!email || validateJoinEligibility(input, limit)) return null
  if (!countJoinConditions(input)) return true
  const match = (mode: MatchMode, values: boolean[]) =>
    mode === 'all' ? values.every(Boolean) : values.some(Boolean)
  return match(input.match, [
    ...input.conditions.map((c) => testCondition(c, email)),
    ...input.groups.map((g) =>
      match(
        g.match,
        g.conditions.map((c) => testCondition(c, email)),
      ),
    ),
  ])
}
export function joinEligibilitySummary(
  input: JoinEligibility,
  labels: {
    all: string
    any: string
    unrestricted: string
    subdomains: string
  },
) {
  const condition = (c: JoinCondition) =>
    c.type === 'domain' && c.include_subdomains
      ? c.value + ' (' + labels.subdomains + ')'
      : c.type === 'local_prefix'
        ? c.value + '…'
        : c.type === 'local_suffix'
          ? '…' + c.value
          : c.type === 'local_contains'
            ? '…' + c.value + '…'
            : c.value
  const join = (g: JoinRuleGroup) =>
    g.conditions.map(condition).join(' ' + labels[g.match] + ' ')
  return (
    [
      ...input.conditions.map(condition),
      ...input.groups.map((g) => '(' + join(g) + ')'),
    ].join(' ' + labels[input.match] + ' ') || labels.unrestricted
  )
}
