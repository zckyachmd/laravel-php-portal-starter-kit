import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(
  new URL(
    '../src/features/announcements/components/announcement-review.tsx',
    import.meta.url,
  ),
  'utf8',
)
const review = source.slice(
  source.indexOf('export function AnnouncementMutationReview'),
  source.indexOf('export function AnnouncementPolicyReview'),
)

test('publication review uses one compact summary and retains material details', () => {
  assert.match(review, /size="standard".*showCloseButton=\{false\}/)
  assert.doesNotMatch(
    review,
    /review\.revision|immutable audience|on commit|<Card/,
  )
  for (const field of [
    'title',
    'audienceLabel',
    'eligibleAccounts',
    'expiresAt',
    'pinned',
    'pinnedUntil',
    'notifyRecipients',
    'notificationAccounts',
    'delivery.push',
  ]) {
    assert.ok(review.includes('review.' + field), field)
  }
})

test('publication is still gated by the exact reviewed mutation and identity proof', () => {
  assert.match(review, /open=\{open && !!review && canConfirm\}/)
  assert.match(review, /disabled=\{!review \|\| !canConfirm \|\| busy\}/)
  assert.match(review, /onClick=\{onVerify\}/)
  assert.match(review, /Nothing is published or sent until you verify/)
})
