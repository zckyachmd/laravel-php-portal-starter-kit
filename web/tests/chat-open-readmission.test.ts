import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  shouldRefreshDirectOnOpen,
  isRefreshedDirectWindow,
} from '../src/features/chat/chat-open-readmission.ts'

const stale = {
  kind: 'direct',
  id: 'room',
  participantId: 'own',
  epoch: 4,
  requiresReadmission: true,
  refreshOnOpen: true,
}
test('only open revision-only direct windows qualify, and failed automatic attempts require manual action', () => {
  assert.equal(shouldRefreshDirectOnOpen(stale, null), true)
  assert.equal(shouldRefreshDirectOnOpen(stale, 'room:4'), false)
  assert.equal(
    shouldRefreshDirectOnOpen({ ...stale, kind: 'channel' }, null),
    false,
  )
  assert.equal(
    shouldRefreshDirectOnOpen({ ...stale, refreshOnOpen: false }, null),
    false,
  )
  assert.equal(
    shouldRefreshDirectOnOpen({ ...stale, requiresReadmission: false }, null),
    false,
  )
})
test('fresh exact prospective epoch alone is accepted after user initiated readmission', () => {
  const current = { ...stale, epoch: 5, requiresReadmission: false }
  assert.equal(isRefreshedDirectWindow(stale, current), true)
  for (const invalid of [
    { ...current, id: 'other' },
    { ...current, participantId: 'peer' },
    { ...current, kind: 'channel' },
    { ...current, epoch: 4 },
    { ...current, epoch: 6 },
    { ...current, requiresReadmission: true },
  ])
    assert.equal(isRefreshedDirectWindow(stale, invalid), false)
})
test('readmission is invoked only by explicit directory selection; first DM creation has no readmission action', () => {
  const runtime = readFileSync(
    new URL(
      '../src/features/chat/components/chat-direct-runtime.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.equal(
    (runtime.match(/void refreshOnExplicitOpen\(row\)/g) ?? []).length,
    1,
  )
  assert.match(
    runtime,
    /function choose\(id: string\)[\s\S]*?shouldRefreshDirectOnOpen\(row, failedOpenReadmission.current\)[\s\S]*?void refreshOnExplicitOpen\(row\)/,
  )
  assert.doesNotMatch(
    runtime.slice(
      runtime.indexOf('async function start('),
      runtime.indexOf('async function confirmReadmit('),
    ),
    /readmitChat|setReadmission/,
  )
})
