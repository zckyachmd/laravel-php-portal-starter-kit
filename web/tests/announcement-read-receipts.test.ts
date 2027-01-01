import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  decodeAnnouncementDetail,
  decodeAnnouncementList,
  decodeAnnouncementReaders,
} from '../src/features/announcements/api/announcement-client.ts'
import { eligibleAnnouncementReadReceipt } from '../src/features/announcements/announcement-state.ts'

const id = '0195416a-e718-7000-8000-98b351eac851'
const value = {
  id,
  title: 'Publication',
  excerpt: 'Summary',
  scope: { kind: 'global' },
  pinned: false,
  published_at: '2026-12-30T11:00:00Z',
  updated_at: '2026-12-30T11:00:00Z',
  expires_at: '2026-12-31T11:00:00Z',
  actorLabel: null,
  canDetail: true,
  unread: false,
  body_markdown: 'Actual body',
}
test('nullable reader aggregate is authoritative, zero is valid, absent is not fabricated and generation is exact', () => {
  assert.equal(decodeAnnouncementDetail(value).reader_count, undefined)
  assert.equal(
    decodeAnnouncementDetail({
      ...value,
      reader_count: null,
      publish_generation: 1,
    }).reader_count,
    null,
  )
  const decoded = decodeAnnouncementList({
    data: [{ ...value, reader_count: 0, publish_generation: 1 }],
  })[0]
  assert.equal(decoded.reader_count, 0)
  assert.equal(decoded.publish_generation, 1)
  assert.throws(() => decodeAnnouncementDetail({ ...value, reader_count: -1 }))
  assert.throws(() =>
    decodeAnnouncementDetail({ ...value, publish_generation: 0 }),
  )
  assert.throws(() => decodeAnnouncementDetail({ ...value, reader_count: '8' }))
})
test('receipt readers page projects only name/time and validates exact pagination', () => {
  const data = [
    {
      name: 'Raka Pratama',
      first_read_at: '2026-12-30T12:00:00Z',
      email: 'discard@example.test',
      user_id: 'discard',
    },
  ]
  assert.deepEqual(
    decodeAnnouncementReaders({ data, page: 1, page_size: 20, total: 1 }),
    {
      data: [{ name: 'Raka Pratama', first_read_at: '2026-12-30T12:00:00Z' }],
      page: 1,
      page_size: 20,
      total: 1,
    },
  )
  assert.throws(() =>
    decodeAnnouncementReaders({ data, page: 0, page_size: 20, total: 1 }),
  )
  assert.throws(() =>
    decodeAnnouncementReaders({ data, page: 1, page_size: 51, total: 1 }),
  )
  assert.throws(() =>
    decodeAnnouncementReaders({ data, page: 1, page_size: 20, total: 0 }),
  )
  assert.throws(() =>
    decodeAnnouncementReaders({
      data: [{ name: 'Raka', first_read_at: '2026-12-30T12:00:00' }],
      page: 1,
      page_size: 20,
      total: 1,
    }),
  )
})
test('visible exact publication only: no missing generation, background, expired or mismatched receipt', () => {
  const detail = decodeAnnouncementDetail({
    ...value,
    publish_generation: 1,
    reader_count: 0,
  })
  const now = Date.parse('2026-12-30T12:00:00Z')
  assert.ok(eligibleAnnouncementReadReceipt(detail, id, true, now))
  assert.ok(!eligibleAnnouncementReadReceipt(detail, id, false, now))
  assert.ok(
    !eligibleAnnouncementReadReceipt(
      { ...detail, publish_generation: undefined },
      id,
      true,
      now,
    ),
  )
  assert.ok(
    !eligibleAnnouncementReadReceipt(
      { ...detail, canDetail: false },
      id,
      true,
      now,
    ),
  )
  assert.ok(!eligibleAnnouncementReadReceipt(detail, 'other', true, now))
  assert.ok(
    !eligibleAnnouncementReadReceipt(
      detail,
      id,
      true,
      Date.parse(value.expires_at),
    ),
  )
  assert.ok(
    !eligibleAnnouncementReadReceipt(
      detail,
      id,
      true,
      Date.parse('2026-12-30T10:00:00Z'),
    ),
  )
})
test('receipt mutation belongs to visible body and Reader table fetch is held behind exact detail capability', () => {
  const src = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')
  const content = src(
    '../src/features/announcements/components/announcement-reader-content.tsx',
  )
  const reader = src(
    '../src/features/announcements/pages/announcement-feed-page.tsx',
  )
  const management = src(
    '../src/features/announcements/pages/announcement-management-page.tsx',
  )
  const dashboard = src(
    '../src/features/announcements/components/announcement-dashboard-connected.tsx',
  )
  assert.ok(content.includes('IntersectionObserver'))
  assert.ok(content.includes('document.visibilityState'))
  assert.ok(content.includes('controller.abort()'))
  assert.ok(content.includes('eligibleAnnouncementReadReceipt'))
  assert.ok(reader.includes('recordAnnouncementReadReceipt'))
  assert.ok(
    reader.includes(
      'authBoundaryIdentity(client.getQueryData<Session>(sessionKey))',
    ),
  )
  assert.ok(management.includes('enabled: admittedReaders'))
  assert.ok(
    management.includes('dialogView.data.capabilities.canViewReaders === true'),
  )
  assert.ok(!dashboard.includes('recordAnnouncementReadReceipt'))
})

test('readers export uses exact queued job status, shared feedback and capability gate', async () => {
  const { decodeAnnouncementReadersExport } =
    await import('../src/features/announcements/api/announcement-client.ts')
  const job = {
    id,
    state: 'queued',
    expires_at: '2026-12-31T12:00:00Z',
    format: 'xlsx',
  }
  assert.deepEqual(decodeAnnouncementReadersExport(job), job)
  assert.throws(() =>
    decodeAnnouncementReadersExport({ ...job, format: 'pdf' }),
  )
  assert.throws(() =>
    decodeAnnouncementReadersExport({ ...job, state: 'unknown' }),
  )
  assert.throws(() => decodeAnnouncementReadersExport({ ...job, id: 'wrong' }))
  const src = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')
  assert.ok(
    src(
      '../src/features/announcements/components/announcement-management-detail-dialog.tsx',
    ).includes('detail?.capabilities.canExportReaders === true'),
  )
  const panel = src(
    '../src/features/announcements/components/announcement-readers-panel.tsx',
  )
  assert.ok(panel.includes('maxRows={2000}'))
  assert.ok(panel.includes('feedback.request'))
  const feedback = src('../src/features/account/components/export-feedback.tsx')
  assert.ok(feedback.includes('createAnnouncementReadersExport'))
  assert.ok(feedback.includes('getAnnouncementReadersExport'))
  assert.ok(feedback.includes("'account.export_ready'"))
})
