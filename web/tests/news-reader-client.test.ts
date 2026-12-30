import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeNewsDetail,
  decodeNewsList,
} from '../src/features/news/api/news-client.ts'
import { validateNewsSearch } from '../src/features/news/news-route-state.ts'
const id = '0195416a-e718-7000-8000-98b351eac851'
const value = {
  id,
  title: 'Synthetic title',
  excerpt: 'Synthetic excerpt',
  scope: { kind: 'global' },
  pinned: false,
  published_at: '2026-12-30T11:00:00Z',
  updated_at: '2026-12-30T11:00:00Z',
  expires_at: '2026-12-31T11:00:00Z',
  actorLabel: null,
  canDetail: true,
  unread: false,
}
test('reader decoder returns exact minimal fields and validates unique current response shape', () => {
  assert.deepEqual(decodeNewsList({ data: [{ ...value, raw: 'ignored' }] }), [
    value,
  ])
  assert.deepEqual(
    decodeNewsDetail({
      ...value,
      body_markdown: 'Synthetic body',
      raw: 'ignored',
    }),
    { ...value, body_markdown: 'Synthetic body' },
  )
  assert.throws(() => decodeNewsList({ data: [value, value] }))
  assert.throws(() =>
    decodeNewsDetail({ ...value, body_markdown: '', scope: { kind: 'team' } }),
  )
  assert.throws(() => decodeNewsList({ data: [{ ...value, unread: 'false' }] }))
})
test('shareable News URL accepts only bounded feed state and one exact identifier', () => {
  assert.deepEqual(
    validateNewsSearch({
      search: 'x'.repeat(130),
      audience: 'team',
      unread: true,
      id,
      foreign: 'ignore',
    }),
    { search: 'x'.repeat(120), audience: 'team', unread: true, id },
  )
  assert.deepEqual(
    validateNewsSearch({
      id: '../private',
      audience: 'unknown',
      unread: 'unknown',
    }),
    {
      search: undefined,
      id: undefined,
      audience: undefined,
      unread: undefined,
    },
  )
})
