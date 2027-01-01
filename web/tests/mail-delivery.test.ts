import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  inertPreview,
  decodeMailDeliveryStats,
  decodeDeliveryHistory,
  validateMailSearch,
} from '../src/features/mail-delivery/mail-delivery-client.ts'
import { visibleGuideTopics } from '../src/features/auth/guide-access.ts'
import {
  projectAuthorizedNavigation,
  protectedNavigationFallback,
} from '../src/features/account/api/authorized-navigation.ts'

const secure =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';"
const valid = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${secure}"><title>Example</title></head><body><span aria-disabled="true">Private link hidden</span><img src="data:image/png;base64,iVBORw0KGgo="></body></html>`
const snapshot = (html: string) => ({
  html,
  text: 'Private link hidden',
  expires_at: '2027-01-01T00:00:00Z',
})
test('accepts only inert and bounded HTML snapshots', () => {
  assert.equal(inertPreview(snapshot(valid)).html, valid)
  for (const value of [
    valid.replace('<span', '<a href="https://external.example.test"'),
    valid.replace(
      'data:image/png;base64,iVBORw0KGgo=',
      'https://external.example.test/img.png',
    ),
    valid.replace(
      'src="data:image/png;base64,iVBORw0KGgo="',
      'src=https://external.example.test',
    ),
    valid.replace(
      '<img',
      '<img srcset="https://external.example.test/img.png"',
    ),
    valid.replace(
      '<title>',
      '<meta http-equiv="refresh" content="0; url=https://external.example.test"><title>',
    ),
    valid.replace('<span', '<span onclick="alert(1)"'),
    valid.replace(
      '<title>',
      '<style>@import "https://external.example.test";</style><title>',
    ),
  ])
    assert.throws(() => inertPreview(snapshot(value)))
})
test('mail filters remain bounded and reject unsupported values', () => {
  assert.equal(
    validateMailSearch({ page: true, state: 'open', source: 'unknown' }).page,
    undefined,
  )
  assert.equal(
    validateMailSearch({ page: true, state: 'open', source: 'unknown' }).state,
    undefined,
  )
  assert.equal(
    validateMailSearch({ page: '2', per_page: '25', state: 'accepted' })
      .per_page,
    25,
  )
  assert.equal(
    validateMailSearch({ search: 'x'.repeat(101) }).search,
    undefined,
  )
})
test('Guide and fallback navigation cannot invent monitor availability from permission alone', () => {
  const base = {
    state: 'authenticated' as const,
    capabilities: ['mail-delivery.view'],
    teamsEnabled: true,
  }
  assert.ok(!visibleGuideTopics(base).includes('email-delivery'))
  assert.ok(
    visibleGuideTopics({ ...base, mailDeliveryAvailable: true }).includes(
      'email-delivery',
    ),
  )
  assert.ok(
    !visibleGuideTopics({
      ...base,
      state: 'team_workspace',
      mailDeliveryAvailable: true,
    }).includes('email-delivery'),
  )
  const t = (en: string) => en
  assert.ok(
    !JSON.stringify(protectedNavigationFallback(base.capabilities, t)).includes(
      '/email-delivery',
    ),
  )
  const group = {
    id: 'communication',
    kind: 'group' as const,
    parent_id: null,
    position: 0,
    label_en: 'Communication',
    label_id: 'Komunikasi',
    icon: null,
    route_key: null,
    locked: true,
  }
  const link = {
    id: 'email-delivery',
    kind: 'link' as const,
    parent_id: 'communication',
    position: 0,
    label_en: 'Email Delivery',
    label_id: 'Pengiriman Email',
    icon: 'lucide:mail',
    route_key: 'email-delivery',
    locked: true,
  }
  const nav = { version: 1, navigation: [group, link] }
  assert.ok(
    JSON.stringify(
      projectAuthorizedNavigation(nav, base.capabilities, t),
    ).includes('/email-delivery'),
  )
  assert.deepEqual(projectAuthorizedNavigation(nav, [], t), [])
})

test('history keeps an unknown legacy request timestamp and rejects invented or reversed transitions', () => {
  const e = (
    event: string,
    at: string | null,
    attempt: number | null = null,
    failure_code: string | null = null,
  ) => ({ event, at, attempt, failure_code })
  const old = [
    e('requested', null),
    e('queued', '2026-12-31T01:00:00Z'),
    e('skipped', '2026-12-31T02:00:00Z', null, 'queue_expired'),
  ]
  assert.deepEqual(decodeDeliveryHistory(old), old)
  const actual = [
    e('requested', '2026-12-31T00:59:00Z'),
    e('queued', '2026-12-31T01:00:00Z'),
    e('processing', '2026-12-31T01:01:00Z', 1),
    e('accepted', '2026-12-31T01:02:00Z', 1),
  ]
  assert.deepEqual(decodeDeliveryHistory(actual), actual)
  assert.throws(() => decodeDeliveryHistory([actual[0], actual[1], actual[3]]))
  assert.throws(() =>
    decodeDeliveryHistory([
      actual[0],
      actual[1],
      { ...actual[2], at: '2026-12-31T00:00:00Z' },
    ]),
  )
  assert.throws(() =>
    decodeDeliveryHistory([actual[0], actual[1], { ...actual[2], at: null }]),
  )
})

test('mail details use a bounded dialog, newest-first timeline and separate read proof', () => {
  const dialog = readFileSync(
    new URL(
      '../src/features/mail-delivery/mail-delivery-dialog.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const page = readFileSync(
    new URL(
      '../src/features/mail-delivery/mail-delivery-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(dialog, /size="wide"[\s\S]*layout="scroll"/)
  assert.match(dialog, /\[\.\.\.history\]\.reverse\(\)\.map/)
  assert.match(dialog, /<TimelineItem/)
  assert.match(dialog, /getMailPreview\(id\)/)
  assert.match(
    dialog,
    /revealMailRecipient\(\s*id,\s*action\.recipientId,\s*password/,
  )
  assert.ok(
    page.indexOf('Accepted means the mail relay accepted') >
      page.indexOf('<DataTable\n'),
  )
})

test('email overview validates all filtered counts and never uses a page-size substitute', () => {
  const value = {
    total: 7,
    accepted: 1,
    pending: 3,
    failed: 1,
    uncertain: 1,
    skipped: 1,
  }
  assert.deepEqual(decodeMailDeliveryStats(value, 7), value)
  assert.throws(() => decodeMailDeliveryStats(value, 5))
  assert.throws(() => decodeMailDeliveryStats({ ...value, pending: 2 }, 7))
  assert.throws(() => decodeMailDeliveryStats({ ...value, pending: -1 }, 7))
  assert.deepEqual(
    decodeMailDeliveryStats(
      {
        total: 0,
        accepted: 0,
        pending: 0,
        failed: 0,
        uncertain: 0,
        skipped: 0,
      },
      0,
    ),
    { total: 0, accepted: 0, pending: 0, failed: 0, uncertain: 0, skipped: 0 },
  )
})

test('history owns scroll and reissue opens the exact returned record without clearing filters', () => {
  const dialog = readFileSync(
    new URL(
      '../src/features/mail-delivery/mail-delivery-dialog.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const page = readFileSync(
    new URL(
      '../src/features/mail-delivery/mail-delivery-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    dialog,
    /tabIndex=\{0\}[\s\S]*data-slot="mail-history-scroll"[\s\S]*overflow-y-auto/,
  )
  assert.match(dialog, /const nextDeliveryId = await reissueMail/)
  assert.match(dialog, /onChanged\(nextDeliveryId\)/)
  assert.match(
    dialog,
    /const generation = privacyGeneration.current\s+const nextDeliveryId = await reissueMail[\s\S]*?!mounted.current[\s\S]*?generation !== privacyGeneration.current[\s\S]*?document.hidden[\s\S]*?return[\s\S]*?onChanged\(nextDeliveryId\)/,
  )
  assert.match(
    page,
    /setSelected\(\{ id: nextDeliveryId, identity, reissued: true \}\)/,
  )
})

test('private mail requests are invalidated at scope commit and local preview reload owns pending state', () => {
  const dialog = readFileSync(
    new URL(
      '../src/features/mail-delivery/mail-delivery-dialog.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    dialog,
    /useLayoutEffect\(\(\) => \{\s+privacyGeneration.current\+\+\s+\}, \[privacyScope\]\)/,
  )
  assert.match(
    dialog,
    /if \(privacyScope !== previousPrivacyScope\) \{[\s\S]*?setRevealed\(null\)[\s\S]*?setBcc\(null\)[\s\S]*?setAction\(null\)/,
  )
  assert.match(dialog, /mounted.current = false\s+invalidate\(\)/)
  assert.match(
    dialog,
    /onClick=\{\(\) => \{\s+setStatus\('pending'\)\s+setLoad/,
  )
  assert.match(
    dialog,
    /if \(document.hidden\) \{\s+active = false\s+setPreview\(null\)/,
  )
})
