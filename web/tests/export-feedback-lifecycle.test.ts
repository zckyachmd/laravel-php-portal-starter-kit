import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  exportFeedbackBoundaryChanged,
  resolveExportFeedbackCompletion,
} from '../src/features/account/api/export-feedback-lifecycle.ts'

const admitted = { identity: 'owner:revision1', available: true }
const blocked = { ...admitted, available: false }
const revised = { ...admitted, identity: 'owner:revision2' }

test('export feedback boundary changes on availability and authority, not mere rerender', () => {
  assert.equal(exportFeedbackBoundaryChanged(admitted, { ...admitted }), false)
  assert.equal(exportFeedbackBoundaryChanged(admitted, blocked), true)
  assert.equal(exportFeedbackBoundaryChanged(blocked, admitted), true)
  assert.equal(exportFeedbackBoundaryChanged(admitted, revised), true)
})

test('only a current admitted tracked export resolves terminal feedback', () => {
  assert.equal(
    resolveExportFeedbackCompletion(admitted, undefined, 'ready', false),
    null,
  )
  assert.equal(
    resolveExportFeedbackCompletion(revised, admitted.identity, 'ready', false),
    null,
  )
  assert.equal(
    resolveExportFeedbackCompletion(blocked, admitted.identity, 'failed', true),
    null,
  )
  assert.equal(
    resolveExportFeedbackCompletion(
      admitted,
      admitted.identity,
      'queued',
      false,
    ),
    null,
  )
  assert.deepEqual(
    resolveExportFeedbackCompletion(admitted, admitted.identity, 'ready', true),
    { identity: admitted.identity, outcome: 'ready' },
  )
  assert.deepEqual(
    resolveExportFeedbackCompletion(
      admitted,
      admitted.identity,
      'failed',
      false,
    ),
    { identity: admitted.identity, outcome: 'failed' },
  )
  assert.deepEqual(
    resolveExportFeedbackCompletion(
      admitted,
      admitted.identity,
      undefined,
      true,
    ),
    { identity: admitted.identity, outcome: 'error' },
  )
})

test('notification menu retains null when push is ineligible, preserving shell focus and sizing', () => {
  const source = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')
  const hook = source(
    '../src/features/account/components/use-portal-push-menu-control.tsx',
  )
  assert.match(hook, /if \(!push\?\.menuEligible\) return null/)
  for (const shell of [
    '../src/features/account/components/authenticated-portal-shell.tsx',
    '../src/features/team-workspace/team-context-shell.tsx',
  ]) {
    assert.match(
      source(shell),
      /const notificationControls = usePortalPushMenuControl\(\)/,
    )
  }
})
