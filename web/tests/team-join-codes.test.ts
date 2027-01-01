import test from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyEligibility,
  normalizeJoinEligibility,
  validateJoinEligibility,
  testJoinEmail,
  validJoinDomain,
  splitJoinEmail,
  type JoinEligibility,
} from '../src/features/team-join-codes/eligibility.ts'
import {
  joinExpiryWall,
  joinExpiryInstant,
  validJoinExpiry,
} from '../src/features/team-join-codes/expiry.ts'
import {
  decodeJoinCode,
  decodeJoinCodePage,
} from '../src/features/team-join-codes/join-codes-client.ts'
const domain = {
  type: 'domain',
  value: 'example.test',
  include_subdomains: false,
} as const
const prefix = { type: 'local_prefix', value: 'employee-' } as const
const exact = { type: 'exact_email', value: 'worker@partner.test' } as const
const eligibility: JoinEligibility = {
  match: 'all',
  conditions: [domain, prefix],
  groups: [],
}
test('eligible verified-email syntax matcher is local-only, anchored to exact domain and respects explicit subdomains', () => {
  assert.equal(validateJoinEligibility(eligibility, 10), null)
  assert.equal(testJoinEmail(eligibility, 10, 'Employee-1@EXAMPLE.TEST'), true)
  assert.equal(
    testJoinEmail(eligibility, 10, 'employee-1@sub.example.test'),
    false,
  )
  assert.equal(
    testJoinEmail(eligibility, 10, 'employee-1@notexample.test'),
    false,
  )
  assert.equal(testJoinEmail(eligibility, 10, 'invalid'), null)
  const sub = {
    ...eligibility,
    conditions: [{ ...domain, include_subdomains: true }, prefix],
  }
  assert.equal(testJoinEmail(sub, 10, 'employee-1@sub.example.test'), true)
  assert.equal(testJoinEmail(sub, 10, 'employee-1@notexample.test'), false)
  assert.equal(splitJoinEmail('a..b@example.test'), null)
  assert.equal(splitJoinEmail('a@ example.test'), null)
  assert.equal(splitJoinEmail('K@example.test'), null)
  assert.equal(validJoinDomain('-bad.example'), false)
  assert.equal(validJoinDomain('example'), false)
  assert.deepEqual(
    normalizeJoinEligibility({
      ...eligibility,
      conditions: [{ ...domain, value: ' EXAMPLE.TEST ' }],
    }).conditions,
    [domain],
  )
})
test('bounded AND/OR groups reject unanchored reusable local branch and empty groups', () => {
  assert.equal(validateJoinEligibility(emptyEligibility(), 1), null)
  assert.equal(testJoinEmail(emptyEligibility(), 1, 'a@example.test'), true)
  assert.equal(
    validateJoinEligibility(emptyEligibility(), 2),
    'unrestricted_reuse',
  )
  assert.equal(
    validateJoinEligibility({ ...eligibility, match: 'any' }, 10),
    'local_requires_domain',
  )
  const mixed: JoinEligibility = {
    match: 'any',
    conditions: [exact],
    groups: [{ match: 'all', conditions: [domain, prefix] }],
  }
  assert.equal(validateJoinEligibility(mixed, 10), null)
  assert.equal(testJoinEmail(mixed, 10, 'worker@partner.test'), true)
  assert.equal(testJoinEmail(mixed, 10, 'employee-1@example.test'), true)
  assert.equal(testJoinEmail(mixed, 10, 'wrong@example.test'), false)
  assert.equal(
    validateJoinEligibility(
      { ...mixed, groups: [{ match: 'all', conditions: [] }] },
      10,
    ),
    'empty_group',
  )
  assert.equal(
    validateJoinEligibility({ ...mixed, conditions: Array(7).fill(exact) }, 10),
    'limit',
  )
})
test('single wildcard allows zero chars, requires exact domain and literal, rejects multiple wildcard', () => {
  const p: JoinEligibility = {
    match: 'all',
    groups: [],
    conditions: [{ type: 'email_pattern', value: 'ab*cd@example.test' }],
  }
  assert.equal(testJoinEmail(p, 8, 'abcd@example.test'), true)
  assert.equal(testJoinEmail(p, 8, 'ab123cd@example.test'), true)
  assert.equal(testJoinEmail(p, 8, 'abcd@sub.example.test'), false)
  assert.equal(
    testJoinEmail(
      {
        ...p,
        conditions: [{ type: 'email_pattern', value: '*cd*@example.test' }],
      },
      8,
      'acd@example.test',
    ),
    null,
  )
  assert.equal(
    validateJoinEligibility(
      {
        ...p,
        conditions: [{ type: 'email_pattern', value: '*@example.test' }],
      },
      8,
    ),
    'invalid_condition',
  )
})
test('expiry preserves selected effective timezone, strict future/max168h, rejects DST gaps/ambiguity', () => {
  const now = new Date('2026-12-29T05:00:00Z')
  assert.equal(joinExpiryWall(now, 'Asia/Jakarta'), '2026-12-29 12:00')
  assert.equal(
    joinExpiryInstant('2026-12-30 12:00', 'Asia/Jakarta'),
    '2026-12-30T05:00:00Z',
  )
  assert.equal(joinExpiryInstant('2026-03-08 02:30', 'America/New_York'), null)
  assert.equal(joinExpiryInstant('2026-11-01 01:30', 'America/New_York'), null)
  assert.equal(joinExpiryInstant('2026-12-30 12:00', 'invalid/timezone'), null)
  assert.equal(validJoinExpiry('2026-12-29T05:00:00Z', now.getTime()), false)
  assert.equal(validJoinExpiry('2027-01-05T05:00:00Z', now.getTime()), true)
  assert.equal(validJoinExpiry('2027-01-05T05:00:01Z', now.getTime()), false)
  const expiry = '2026-12-29T05:00:01Z'
  assert.equal(validJoinExpiry(expiry, now.getTime()), true)
  assert.equal(validJoinExpiry(expiry, now.getTime() + 1000), false)
})
test('scoped code page decoder validates counter and prevents secret entering list projection', () => {
  const record = {
    id: 'fixture',
    name: 'Fixture code',
    team_id: 'team',
    role_id: 'role',
    role_name: 'Viewer',
    role_definition_version: 1,
    expires_at: '2027-01-01T00:00:00Z',
    join_limit: 10,
    used_count: 2,
    remaining: 8,
    state: 'active',
    version: 1,
    eligibility,
    can_rotate: true,
    can_revoke: true,
  }
  assert.deepEqual(decodeJoinCode(record, 'team'), record)
  const decoded = decodeJoinCode(
    { ...record, manual_code: 'synthetic-secret-should-not-be-returned' },
    'team',
  )
  assert.equal('manual_code' in decoded, false)
  assert.throws(() => decodeJoinCode(record, 'other'))
  assert.throws(() => decodeJoinCode({ ...record, remaining: 7 }, 'team'))
  assert.throws(() => decodeJoinCode({ ...record, join_limit: 101 }, 'team'))
  assert.equal(
    decodeJoinCodePage(
      {
        data: [record],
        current_page: 1,
        last_page: 1,
        per_page: 20,
        total: 1,
        can_create: true,
      },
      'team',
    ).items.length,
    1,
  )
  assert.throws(() =>
    decodeJoinCodePage(
      {
        data: [record, record],
        current_page: 1,
        last_page: 1,
        per_page: 20,
        total: 2,
        can_create: true,
      },
      'team',
    ),
  )
})
