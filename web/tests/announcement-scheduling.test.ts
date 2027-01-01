import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { announcementScheduleInput } from '../src/features/announcements/announcement-schedule-state.ts'
import {
  decodeAnnouncementScheduleReview,
  decodeAnnouncementManagementRow,
} from '../src/features/announcements/api/announcement-client.ts'
import { announcementEditorActionState } from '../src/features/announcements/announcement-editor-action-state.ts'
import { validateAnnouncementEditorSearch } from '../src/features/announcements/announcement-route-state.ts'

const now = Date.parse('2026-12-31T01:00:00Z')
const id = '0195416a-e718-7000-8000-98b351eac851'
const input = announcementScheduleInput(
  '2027-01-02',
  '08:00',
  'Asia/Jakarta',
  now,
)!
test('schedule preserves exact named zone offset and UTC instant, rejects past or DST ambiguity', () => {
  assert.deepEqual(input, {
    scheduled_at: '2027-01-02T08:00:00+07:00',
    timezone: 'Asia/Jakarta',
    instant: '2027-01-02T01:00:00Z',
  })
  assert.equal(
    announcementScheduleInput('2026-12-31', '07:00', 'Asia/Jakarta', now),
    null,
  )
  assert.equal(
    announcementScheduleInput('2027-03-14', '02:30', 'America/New_York', now),
    null,
  )
  assert.equal(
    announcementScheduleInput('2027-11-07', '01:30', 'America/New_York', now),
    null,
  )
  assert.equal(
    announcementScheduleInput('2027-02-30', '08:00', 'Asia/Jakarta', now),
    null,
  )
  assert.equal(
    announcementScheduleInput('2027-01-02', '08:00', 'Invalid/Zone', now),
    null,
  )
  assert.equal(
    announcementScheduleInput('2027-01-02', '08:00', 'America/New_York', now)
      ?.scheduled_at,
    '2027-01-02T08:00:00-05:00',
  )
})
test('review binds exact id/revision/policy and equivalent schedule instant before proof', () => {
  const row = { id, revision: 2 }
  const response = {
    id,
    revision: 2,
    policy_version: 3,
    token: 'a'.repeat(64),
    scheduled_at: input.instant,
    scheduled_timezone: input.timezone,
    estimated_accounts: 3,
    notify_recipients: true,
    expires_at: null,
  }
  const review = decodeAnnouncementScheduleReview(
    response,
    'schedule',
    row,
    3,
    input,
  )
  assert.equal(review.timezone, input.timezone)
  assert.equal(review.scheduledAt, input.instant)
  assert.deepEqual(review.input, input)
  assert.equal(review.notifyRecipients, true)
  assert.throws(() =>
    decodeAnnouncementScheduleReview(
      { ...response, revision: 3 },
      'schedule',
      row,
      3,
      input,
    ),
  )
  assert.throws(() =>
    decodeAnnouncementScheduleReview(
      { ...response, scheduled_timezone: 'UTC' },
      'schedule',
      row,
      3,
      input,
    ),
  )
  assert.throws(() =>
    decodeAnnouncementScheduleReview(
      { ...response, scheduled_at: '2027-01-02T02:00:00Z' },
      'schedule',
      row,
      3,
      input,
    ),
  )
  assert.throws(() =>
    decodeAnnouncementScheduleReview(response, 'schedule', row, 3),
  )
  const cancel = decodeAnnouncementScheduleReview(
    { ...response, estimated_accounts: null },
    'cancel-schedule',
    row,
    3,
  )
  assert.equal(cancel.input, undefined)
  assert.equal(cancel.action, 'cancel-schedule')
})
test('schedule management states and capabilities are server-authoritative; absent never enables', () => {
  const row = {
    id,
    title: 'Future',
    status: 'scheduled',
    scope_kind: 'teams',
    audienceLabel: 'Operations',
    updated_at: '2026-12-31T01:00:00Z',
    published_at: null,
    archived_at: null,
    expires_at: null,
    revision: 3,
    publish_generation: 0,
    expiry_days: 30,
    updatedAfterPublish: false,
    scheduled_at: input.instant,
    scheduled_timezone: input.timezone,
    schedule_failure: null,
    capabilities: {
      canDetail: true,
      canEdit: true,
      canPublish: false,
      canArchive: false,
      canViewDelivery: false,
      canSchedule: true,
      canCancelSchedule: true,
    },
  }
  assert.equal(decodeAnnouncementManagementRow(row).status, 'scheduled')
  assert.equal(
    decodeAnnouncementManagementRow({
      ...row,
      status: 'schedule_failed',
      schedule_failure: 'review_required',
    }).schedule_failure,
    'review_required',
  )
  assert.throws(() =>
    decodeAnnouncementManagementRow({ ...row, schedule_failure: 'raw error' }),
  )
  assert.throws(() =>
    decodeAnnouncementManagementRow({
      ...row,
      scheduled_timezone: 'Invalid/Zone',
    }),
  )
  assert.equal(
    decodeAnnouncementManagementRow({
      ...row,
      capabilities: { ...row.capabilities, canSchedule: false },
    }).capabilities.canSchedule,
    false,
  )
  assert.deepEqual(
    validateAnnouncementEditorSearch({
      status: 'schedule_failed',
      review: 'schedule',
    }).review,
    'schedule',
  )
})
test('explicit schedule choice needs authority and a valid draft; queued content cannot ordinary-save', () => {
  const ready = {
    status: 'draft' as const,
    valid: true,
    dirty: false,
    pinEdited: false,
    publishPinValid: true,
    canPublish: false,
    canSchedule: true,
    editable: true,
  }
  assert.equal(announcementEditorActionState(ready).chooseSchedule, true)
  assert.equal(
    announcementEditorActionState({ ...ready, canSchedule: false }).saveEnabled,
    false,
  )
  assert.equal(
    announcementEditorActionState({
      ...ready,
      status: 'scheduled',
      editable: false,
    }).saveEnabled,
    false,
  )
  assert.equal(
    announcementEditorActionState({ ...ready, publishPinValid: false })
      .chooseSchedule,
    false,
  )
  const page = readFileSync(
    new URL(
      '../src/features/announcements/pages/announcement-management-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.ok(page.includes('notify_recipients: true'))
  assert.ok(
    page.includes('commitAnnouncementSchedule(team, activeSchedule.review)'),
  )
  assert.ok(page.includes('capabilities.canCancelSchedule === true'))
  assert.ok(page.includes('<AccessProofDialog'))
})
