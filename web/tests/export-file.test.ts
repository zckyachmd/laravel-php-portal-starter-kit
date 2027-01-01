import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advertisedExportFormats,
  exportAttachment,
} from '../src/services/api/export-file.ts'

test('XLSX requires exact server format capability and preserves CSV fallback', () => {
  for (const value of [
    undefined,
    null,
    [],
    ['xlsx'],
    ['csv', 'xlsx', 'pdf'],
    ['csv', 'csv'],
    'xlsx',
  ])
    assert.deepEqual(advertisedExportFormats(value), ['csv'])
  assert.deepEqual(advertisedExportFormats(['xlsx', 'csv']), ['csv', 'xlsx'])
})
const response = (
  name: string,
  type = 'text/csv',
  cache = 'no-store, private',
) =>
  new Response('body', {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': cache,
    },
  })
const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
test('export filename matches exact known feature, timestamp, format and response MIME', () => {
  assert.deepEqual(
    exportAttachment(
      response('users-directory-20261230-184700+0700.xlsx', xlsx),
      ['users-directory'],
      'xlsx',
    ),
    { filename: 'users-directory-20261230-184700+0700.xlsx', format: 'xlsx' },
  )
  assert.equal(
    exportAttachment(
      response('logs-audit-20261230-184701-0500.csv'),
      ['logs-audit'],
      'csv',
    ).format,
    'csv',
  )
  assert.equal(
    exportAttachment(response('operations-export.csv'), ['teams-activity'])
      .filename,
    'operations-export.csv',
  )
  for (const name of [
    '../users.csv',
    'users-directory-20261230-184700+0700.xlsx',
    'users-directory-20261230-184700+0700.csv.exe',
    'users-invitations-20261230-184700+0700.csv',
    'users-directory-user@example.test.csv',
    'users-directory-20261230-184700.csv',
  ])
    assert.throws(() =>
      exportAttachment(response(name), ['users-directory'], 'csv'),
    )
  assert.throws(() =>
    exportAttachment(response('users.csv', 'text/csv', 'public'), [
      'users-directory',
    ]),
  )
  assert.throws(() =>
    exportAttachment(
      response('users-directory-20261230-184700+0700.xlsx', xlsx),
      ['users-directory'],
      'csv',
    ),
  )
})

test('announcement readers export filenames identify one exact publication and maintain strict format/MIME', () => {
  const id = '0195416a-e718-7000-8000-98b351eac851'
  const name =
    'announcements-readers-handover-' + id + '-20261231-124001+0700.xlsx'
  assert.deepEqual(
    exportAttachment(response(name, xlsx), ['announcements-readers'], 'xlsx'),
    { filename: name, format: 'xlsx' },
  )
  for (const invalid of [
    'announcements-readers-20261231-124001+0700.csv',
    'announcements-readers-handover-not-a-uuid-20261231-124001+0700.csv',
    'announcements-readers-title-too-long-' + id + '-20261231-124001+0700.csv',
    'announcements-readers-../' + id + '-20261231-124001+0700.csv',
  ])
    assert.throws(() =>
      exportAttachment(response(invalid), ['announcements-readers'], 'csv'),
    )
  assert.throws(() =>
    exportAttachment(response(name, xlsx), ['logs-audit'], 'xlsx'),
  )
})
