import assert from 'node:assert/strict'
import { test } from 'node:test'
import { privateAnnouncementDocument } from '../scripts/private-document-policy.ts'

test('canonical and removed announcement documents are private across portal prefixes', () => {
  for (const path of [
    '/announcements',
    '/announcements/manage?status=published',
    '/announcements/manage/create',
    '/announcements/manage/private-id/edit',
    '/workspace/id/announcements/manage/private-id/edit',
    '/workspace/id/announcements/manage/private-id',
    '/news',
    '/news/manage',
    '/workspace/id/announcements',
    '/workspace/id/news/manage',
    '/settings/modules/announcements',
    '/settings/modules/news',
  ]) {
    assert.equal(privateAnnouncementDocument(path, '/'), true)
    assert.equal(
      privateAnnouncementDocument('/portal' + path, '/portal/'),
      true,
    )
  }
  for (const path of [
    '/api/v1/news',
    '/assets/news-x.js',
    '/newsletter',
    '/workspace/id/chat',
    '/outside/announcements',
  ]) {
    assert.equal(privateAnnouncementDocument(path, '/'), false)
  }
  assert.equal(privateAnnouncementDocument('/announcements', '/portal/'), false)
})
