import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (relative: string) =>
  readFileSync(new URL(relative, import.meta.url), 'utf8')

test('reader uses full-width cards and a contextual detail PageHeader, not a management feed heading', () => {
  const feed = source(
    '../src/features/announcements/components/announcement-feed.tsx',
  )
  assert.ok(!feed.includes('Published feed'))
  assert.ok(!feed.includes('Read-only announcement'))
  assert.ok(feed.includes('title={authorizedDetail?.title ?? title}'))
  assert.ok(feed.includes('data-news-reader'))
  assert.ok(feed.includes('className="w-full min-w-0 gap-0 py-0"'))
  assert.ok(feed.includes('max-w-[78ch] min-w-0 space-y-5'))
  assert.ok(feed.includes('scopeLabel(item)'))
  assert.ok(
    feed.includes(
      'authorizedAnnouncementDetail(selected, detail, context, now)',
    ),
  )
})

test('management view exposes delivery only with fresh exact detail permission', () => {
  const dialog = source(
    '../src/features/announcements/components/announcement-management-detail-dialog.tsx',
  )
  const page = source(
    '../src/features/announcements/pages/announcement-management-page.tsx',
  )
  assert.ok(dialog.includes("size={mobile ? 'full' : 'wide'}"))
  assert.ok(dialog.includes('detail?.title'))
  assert.ok(dialog.includes('detail?.capabilities.canViewDelivery'))
  assert.ok(
    dialog.includes('AnnouncementDeliverySummaryCard view={deliveryView}'),
  )
  assert.ok(!dialog.includes('DialogFooter'))
  assert.ok(page.includes("'view-dialog-delivery', selectedId"))
  assert.ok(page.includes('enabled: admittedDelivery'))
  assert.ok(page.includes("dialogView.kind === 'ready'"))
  assert.ok(page.includes('dialogView.data.capabilities.canViewDelivery'))
})

test('management index has no back action while editor keeps contextual navigation', () => {
  const list = source(
    '../src/features/announcements/components/announcement-management.tsx',
  )
  const page = source(
    '../src/features/announcements/pages/announcement-management-page.tsx',
  )
  assert.ok(list.includes("title={t('Announcements', 'Pengumuman')}"))
  assert.ok(!list.includes('Back to announcements'))
  assert.ok(!list.includes('onBack'))
  assert.ok(!page.includes('onBack={back}'))
  assert.ok(page.includes('backToManagement'))
})
